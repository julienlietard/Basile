//! Stores what the capture learnt for the matching profile (by character name) and keeps an
//! automatic net worth entry per day: silver in the purse plus the known value of the banks.
//! A manual entry for the same day always wins: Basile never overrides what the user typed.

use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use crate::{
    domain::{
        game::{
            BankItemView, BankTabView, BankView, CaptureUpdate, CharacterGameState, EquipmentView,
            EquippedItemView, GAME_EQUIPMENT_ORDER, GameOverview, items_value,
        },
        net_worth::{NetWorthEntry, NetWorthInput, NetWorthSource},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{
        catalog_repo,
        game_repo::{self, BankTabRow},
        net_worth_repo, profile_repo,
    },
};

/// Today's date on this computer (the player's day, not UTC).
fn today() -> String {
    chrono::Local::now().date_naive().format("%Y-%m-%d").to_string()
}

async fn profile_for(conn: &mut SqliteConnection, character: &str) -> AppResult<Option<String>> {
    Ok(profile_repo::list(conn)
        .await?
        .into_iter()
        .find(|p| p.character_name.trim().eq_ignore_ascii_case(character))
        .map(|p| p.id))
}

/// Stores one update. Characters without a profile are ignored (the detection banner offers to
/// create one).
pub async fn apply(pool: &SqlitePool, update: CaptureUpdate) -> AppResult<()> {
    apply_on(pool, update, &today()).await
}

async fn apply_on(pool: &SqlitePool, update: CaptureUpdate, day: &str) -> AppResult<()> {
    let now = now_utc();
    let mut tx = pool.begin().await?;
    let character = match &update {
        CaptureUpdate::Character { name, .. } => name,
        CaptureUpdate::Equipment { character, .. } | CaptureUpdate::BankTab { character, .. } => {
            character
        }
    };
    let Some(profile_id) = profile_for(&mut tx, character).await? else { return Ok(()) };
    match update {
        CaptureUpdate::Character { silver, gold, fame, vitals, .. } => {
            let state = CharacterGameState { silver, gold, fame, vitals, observed_at: now.clone() };
            game_repo::upsert_character(&mut tx, &profile_id, &state).await?;
        }
        CaptureUpdate::Equipment { items, .. } => {
            // Worn items are not counted in the net worth: nothing else to refresh.
            game_repo::set_equipment(&mut tx, &profile_id, &items, &now).await?;
            tx.commit().await?;
            return Ok(());
        }
        CaptureUpdate::BankTab { zone_id, tab_index, tab_name, items, .. } => {
            let tab = BankTabRow { zone_id, tab_index, tab_name, items, observed_at: now.clone() };
            game_repo::upsert_bank_tab(&mut tx, &profile_id, &tab).await?;
        }
    }
    refresh_net_worth(&mut tx, &profile_id, day, &now).await?;
    tx.commit().await?;
    Ok(())
}

/// The automatic entry of the day: purse silver + known bank value.
async fn refresh_net_worth(
    conn: &mut SqliteConnection,
    profile_id: &str,
    day: &str,
    now: &str,
) -> AppResult<()> {
    let Some(state) = game_repo::character(conn, profile_id).await? else { return Ok(()) };
    let manual_today = net_worth_repo::list_for_profile(conn, profile_id)
        .await?
        .iter()
        .any(|e| e.recorded_on == day && e.source == NetWorthSource::Manual);
    if manual_today {
        // Never two entries for one day: the typed one stands alone.
        net_worth_repo::delete_capture(conn, profile_id, day).await?;
        return Ok(());
    }
    let tabs = game_repo::bank_tabs(conn, profile_id).await?;
    let bank_value: i64 = tabs.iter().map(|t| items_value(&t.items).0).sum();
    let input = NetWorthInput {
        recorded_on: day.to_owned(),
        liquid_silver: state.silver,
        assets_estimate: (!tabs.is_empty()).then_some(bank_value),
        note: None,
    }
    .validated()?;
    match net_worth_repo::find_capture(conn, profile_id, day).await? {
        Some(existing) => {
            net_worth_repo::update_capture(conn, &existing.id, &input, now).await?;
        }
        None => {
            net_worth_repo::insert(
                conn,
                &NetWorthEntry {
                    id: Uuid::new_v4().to_string(),
                    profile_id: profile_id.to_owned(),
                    recorded_on: input.recorded_on,
                    liquid_silver: input.liquid_silver,
                    assets_estimate: input.assets_estimate,
                    note: None,
                    source: NetWorthSource::Capture,
                    created_at: now.to_owned(),
                    updated_at: now.to_owned(),
                },
            )
            .await?;
        }
    }
    Ok(())
}

/// What Basile knows from the game for a profile: purse and banks, with item names and values.
pub async fn overview(pool: &SqlitePool, profile_id: &str) -> AppResult<GameOverview> {
    let mut conn = pool.acquire().await?;
    if profile_repo::find(&mut conn, profile_id).await?.is_none() {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let character = game_repo::character(&mut conn, profile_id).await?;
    let equipment = match game_repo::equipment(&mut conn, profile_id).await? {
        Some((worn, observed_at)) => {
            let mut items = Vec::new();
            for (slot, game_index) in GAME_EQUIPMENT_ORDER.iter().zip(worn) {
                let Some(game_index) = game_index else { continue };
                let item = catalog_repo::find_by_game_index(&mut conn, game_index).await?;
                items.push(EquippedItemView { slot: *slot, game_index, item });
            }
            Some(EquipmentView { observed_at, items })
        }
        None => None,
    };
    let mut banks: Vec<BankView> = Vec::new();
    for tab in game_repo::bank_tabs(&mut conn, profile_id).await? {
        let (known_value, unknown_items) = items_value(&tab.items);
        let mut items = Vec::with_capacity(tab.items.len());
        for stack in tab.items {
            let item = match stack.game_index {
                Some(i) => catalog_repo::find_by_game_index(&mut conn, i).await?,
                None => None,
            };
            items.push(BankItemView { total_value: stack.total_value(), stack, item });
        }
        // Most valuable stacks first.
        items.sort_by_key(|i| std::cmp::Reverse(i.total_value.unwrap_or(-1)));
        let view = BankTabView {
            tab_index: tab.tab_index,
            tab_name: tab.tab_name,
            observed_at: tab.observed_at,
            items,
            known_value,
            unknown_items,
        };
        match banks.iter_mut().find(|b| b.zone_id == tab.zone_id) {
            Some(bank) => {
                bank.known_value += known_value;
                bank.unknown_items += unknown_items;
                bank.tabs.push(view);
            }
            None => banks.push(BankView {
                zone_name: catalog_repo::zone_name(&mut conn, &tab.zone_id).await?,
                zone_id: tab.zone_id,
                tabs: vec![view],
                known_value,
                unknown_items,
            }),
        }
    }
    Ok(GameOverview {
        profile_id: profile_id.to_owned(),
        character,
        equipment,
        bank_value: banks.iter().map(|b| b.known_value).sum(),
        bank_unknown_items: banks.iter().map(|b| b.unknown_items).sum(),
        banks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{
            catalog_service::{self, fakes::FixtureCatalog},
            net_worth_service, test_support,
        },
        domain::{
            game::{BankItem, Vitals},
            item::EquipmentSlot,
        },
    };

    fn purse(name: &str, silver: i64) -> CaptureUpdate {
        CaptureUpdate::Character {
            name: name.into(),
            silver,
            gold: Some(50),
            fame: Some(1000),
            vitals: None,
        }
    }

    fn tab(name: &str, index: u32, items: Vec<BankItem>) -> CaptureUpdate {
        CaptureUpdate::BankTab {
            character: name.into(),
            zone_id: "3007".into(),
            tab_index: index,
            tab_name: Some(format!("Tab {index}")),
            items,
        }
    }

    fn stack(game_index: Option<i64>, quantity: i64, value: Option<i64>) -> BankItem {
        BankItem { game_index, quantity, quality: None, unit_value: value }
    }

    #[tokio::test]
    async fn purse_and_banks_become_a_daily_net_worth_entry() {
        let pool = test_support::pool().await;
        catalog_service::import(&pool, &FixtureCatalog { fail: false }).await.unwrap();
        let profile = test_support::profile(&pool, "Basilus").await;

        apply_on(&pool, purse("basilus", 8_508_264), "2026-12-09").await.unwrap();
        let entries = net_worth_service::list_for_profile(&pool, &profile.id).await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!((entries[0].liquid_silver, entries[0].assets_estimate), (8_508_264, None));
        assert_eq!(entries[0].source, NetWorthSource::Capture);

        // The bag of the fixture catalogue has an in-game number: it gets named.
        let bag_index = catalog_repo::find(&mut pool.acquire().await.unwrap(), "T4_BAG")
            .await
            .unwrap()
            .unwrap()
            .game_index;
        apply_on(
            &pool,
            tab("Basilus", 0, vec![stack(bag_index, 2, Some(1000)), stack(None, 1, None)]),
            "2026-12-09",
        )
        .await
        .unwrap();
        apply_on(&pool, tab("Basilus", 1, vec![stack(Some(999_999), 1, Some(500))]), "2026-12-09")
            .await
            .unwrap();
        apply_on(&pool, purse("Basilus", 8_600_000), "2026-12-09").await.unwrap();

        let entries = net_worth_service::list_for_profile(&pool, &profile.id).await.unwrap();
        assert_eq!(entries.len(), 1, "one automatic entry per day, kept up to date");
        assert_eq!(
            (entries[0].liquid_silver, entries[0].assets_estimate),
            (8_600_000, Some(2_500))
        );

        let o = overview(&pool, &profile.id).await.unwrap();
        assert_eq!(o.character.unwrap().silver, 8_600_000);
        assert_eq!(o.banks.len(), 1);
        assert_eq!(o.banks[0].zone_name.as_deref(), Some("Bank of Martlock"));
        assert_eq!(o.banks[0].tabs.len(), 2);
        assert_eq!((o.bank_value, o.bank_unknown_items), (2_500, 1));
        let first = &o.banks[0].tabs[0].items[0];
        assert_eq!(first.item.as_ref().map(|i| i.item_id.as_str()), Some("T4_BAG"));
        assert_eq!(first.total_value, Some(2_000));
        assert_eq!(o.equipment, None, "nothing worn seen yet");

        // Health and energy kept when a money update does not carry them; equipment named.
        let vitals = Vitals { health: 1200, health_max: 1200, energy: 90, energy_max: 120 };
        let joined = CaptureUpdate::Character {
            name: "Basilus".into(),
            silver: 8_600_000,
            gold: None,
            fame: None,
            vitals: Some(vitals),
        };
        apply_on(&pool, joined, "2026-12-09").await.unwrap();
        apply_on(&pool, purse("Basilus", 8_700_000), "2026-12-09").await.unwrap();
        let mut worn = vec![None; 10];
        worn[5] = bag_index;
        worn[7] = Some(999_999);
        let equipment = CaptureUpdate::Equipment { character: "Basilus".into(), items: worn };
        apply_on(&pool, equipment, "2026-12-09").await.unwrap();
        let o = overview(&pool, &profile.id).await.unwrap();
        assert_eq!(o.character.unwrap().vitals, Some(vitals));
        let e = o.equipment.unwrap();
        assert_eq!(e.items.len(), 2, "empty slots left out");
        assert_eq!(e.items[0].slot, EquipmentSlot::Bag);
        assert_eq!(e.items[0].item.as_ref().map(|i| i.item_id.as_str()), Some("T4_BAG"));
        assert_eq!((e.items[1].slot, e.items[1].item.is_none()), (EquipmentSlot::Mount, true));
    }

    #[tokio::test]
    async fn manual_entries_win_and_unknown_characters_are_ignored() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "Basilus").await;
        // Seen in game first: an automatic entry for the day…
        apply_on(&pool, purse("Basilus", 8_508_264), "2026-12-09").await.unwrap();
        // …then typed by hand the same day: only the typed one remains.
        net_worth_service::create(
            &pool,
            &profile.id,
            NetWorthInput {
                recorded_on: "2026-12-09".into(),
                liquid_silver: 1,
                assets_estimate: None,
                note: None,
            },
        )
        .await
        .unwrap();
        apply_on(&pool, purse("Basilus", 8_508_264), "2026-12-09").await.unwrap();
        let entries = net_worth_service::list_for_profile(&pool, &profile.id).await.unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].liquid_silver, 1, "the typed entry is untouched");

        apply_on(&pool, purse("Stranger", 5), "2026-12-09").await.unwrap();
        assert!(overview(&pool, &profile.id).await.unwrap().character.is_some());
    }
}
