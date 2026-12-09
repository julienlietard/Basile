//! Stores what the capture learnt for the matching profile (by character name), keeps the
//! current play session and an automatic net worth entry per day: silver in the purse plus the
//! known value of the banks and of the worn gear. A manual entry for the same day always wins:
//! Basile never overrides what the user typed.

use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use crate::{
    domain::{
        game::{
            BankItem, BankItemView, BankTabView, BankView, CaptureUpdate, CharacterGameState,
            EquipmentView, EquippedItemView, GAME_EQUIPMENT_ORDER, GameOverview, GameSession,
            SESSION_IDLE_MINUTES, items_value,
        },
        net_worth::{NetWorthEntry, NetWorthInput, NetWorthSource},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{
        catalog_repo, character_repo,
        game_repo::{self, BankTabRow, Vault},
        net_worth_repo, profile_repo,
        session_repo::{self, SessionRow},
    },
};

/// Minutes between two RFC 3339 instants (0 when one cannot be read).
fn minutes_between(from: &str, to: &str) -> i64 {
    match (chrono::DateTime::parse_from_rfc3339(from), chrono::DateTime::parse_from_rfc3339(to)) {
        (Ok(a), Ok(b)) => (b - a).num_minutes(),
        _ => 0,
    }
}

/// The session in progress, or a new one when the last activity is too old. Needs the purse:
/// nothing is attributed before the game said who plays and how much silver they hold.
async fn current_session(
    conn: &mut SqliteConnection,
    profile_id: &str,
    now: &str,
) -> AppResult<Option<SessionRow>> {
    let Some(state) = game_repo::character(conn, profile_id).await? else { return Ok(None) };
    if let Some(s) = session_repo::latest(conn, profile_id).await?
        && minutes_between(&s.last_activity_at, now) < SESSION_IDLE_MINUTES
    {
        return Ok(Some(s));
    }
    let session = SessionRow {
        id: Uuid::new_v4().to_string(),
        started_at: now.to_owned(),
        last_activity_at: now.to_owned(),
        fame_start: state.fame,
        fame_end: state.fame,
        silver_start: state.silver,
        silver_end: state.silver,
        silver_looted: 0,
        loot: Vec::new(),
    };
    session_repo::insert(conn, profile_id, &session).await?;
    Ok(Some(session))
}

/// Adds a picked-up stack to the session's loot (same item and quality are merged).
fn add_loot(loot: &mut Vec<BankItem>, item: BankItem) {
    match loot.iter_mut().find(|l| l.game_index == item.game_index && l.quality == item.quality) {
        Some(stack) => {
            stack.quantity += item.quantity;
            stack.unit_value = stack.unit_value.or(item.unit_value);
        }
        None => loot.push(item),
    }
}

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
    apply_at(pool, update, day, now_utc()).await
}

/// Same, at a given instant (tests replay a session over time).
async fn apply_at(
    pool: &SqlitePool,
    update: CaptureUpdate,
    day: &str,
    now: String,
) -> AppResult<()> {
    let mut tx = pool.begin().await?;
    let character = match &update {
        CaptureUpdate::Character { name, .. } => name,
        CaptureUpdate::Equipment { character, .. }
        | CaptureUpdate::BankTab { character, .. }
        | CaptureUpdate::SilverLooted { character, .. }
        | CaptureUpdate::ItemLooted { character, .. } => character,
    };
    let Some(profile_id) = profile_for(&mut tx, character).await? else {
        // Someone plays without a profile here: remembered, so the app can offer one.
        if let CaptureUpdate::Character { name, .. } = &update {
            character_repo::remember_seen(&mut tx, name, &now).await?;
            tx.commit().await?;
        }
        return Ok(());
    };
    match update {
        CaptureUpdate::Character { silver, gold, fame, vitals, .. } => {
            let state = CharacterGameState { silver, gold, fame, vitals, observed_at: now.clone() };
            game_repo::upsert_character(&mut tx, &profile_id, &state).await?;
            if let Some(mut s) = current_session(&mut tx, &profile_id, &now).await? {
                s.silver_end = silver;
                if fame.is_some() {
                    s.fame_start = s.fame_start.or(fame);
                    s.fame_end = fame;
                }
                s.last_activity_at.clone_from(&now);
                session_repo::update(&mut tx, &s).await?;
            }
        }
        CaptureUpdate::Equipment { items, detail, .. } => {
            game_repo::set_equipment(&mut tx, &profile_id, &items, &detail, &now).await?;
        }
        CaptureUpdate::BankTab { zone_id, tab_index, tab_name, items, guild, .. } => {
            let tab = BankTabRow { zone_id, tab_index, tab_name, items, observed_at: now.clone() };
            let vault = if guild { Vault::Guild } else { Vault::Personal };
            game_repo::upsert_bank_tab(&mut tx, &profile_id, vault, &tab).await?;
        }
        CaptureUpdate::SilverLooted { amount, .. } => {
            if let Some(mut s) = current_session(&mut tx, &profile_id, &now).await? {
                s.silver_looted += amount;
                s.last_activity_at.clone_from(&now);
                session_repo::update(&mut tx, &s).await?;
            }
            tx.commit().await?;
            return Ok(());
        }
        CaptureUpdate::ItemLooted { item, .. } => {
            if let Some(mut s) = current_session(&mut tx, &profile_id, &now).await? {
                add_loot(&mut s.loot, item);
                s.last_activity_at.clone_from(&now);
                session_repo::update(&mut tx, &s).await?;
            }
            tx.commit().await?;
            return Ok(());
        }
    }
    refresh_net_worth(&mut tx, &profile_id, day, &now).await?;
    tx.commit().await?;
    Ok(())
}

/// Known value of the worn gear and the number of worn objects without a value.
async fn worn_value(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Option<(i64, usize)>> {
    let Some(worn) = game_repo::equipment(conn, profile_id).await? else { return Ok(None) };
    let stacks: Vec<BankItem> = worn.detail.into_iter().flatten().collect();
    Ok((!stacks.is_empty()).then(|| items_value(&stacks)))
}

/// The automatic entry of the day: purse silver + known value of the banks and worn gear.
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
    let tabs = game_repo::bank_tabs(conn, profile_id, Vault::Personal).await?;
    let bank_value: i64 = tabs.iter().map(|t| items_value(&t.items).0).sum();
    let gear = worn_value(conn, profile_id).await?;
    let assets = match (tabs.is_empty(), gear) {
        (true, None) => None,
        (_, gear) => Some(bank_value + gear.map_or(0, |g| g.0)),
    };
    let input = NetWorthInput {
        recorded_on: day.to_owned(),
        liquid_silver: state.silver,
        assets_estimate: assets,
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
        Some(worn) => {
            let mut items = Vec::new();
            for (i, (slot, game_index)) in GAME_EQUIPMENT_ORDER.iter().zip(worn.items).enumerate() {
                let Some(game_index) = game_index else { continue };
                let item = catalog_repo::find_by_game_index(&mut conn, game_index).await?;
                let known = worn.detail.get(i).cloned().flatten();
                items.push(EquippedItemView {
                    slot: *slot,
                    game_index,
                    item,
                    quality: known.as_ref().and_then(|k| k.quality),
                    value: known.as_ref().and_then(BankItem::total_value),
                });
            }
            Some(EquipmentView {
                known_value: items.iter().filter_map(|i| i.value).sum(),
                unknown_items: items.iter().filter(|i| i.value.is_none()).count(),
                observed_at: worn.observed_at,
                items,
            })
        }
        None => None,
    };
    let banks = bank_views(&mut conn, profile_id, Vault::Personal).await?;
    let guild_banks = bank_views(&mut conn, profile_id, Vault::Guild).await?;
    Ok(GameOverview {
        profile_id: profile_id.to_owned(),
        character,
        equipment,
        bank_value: banks.iter().map(|b| b.known_value).sum(),
        bank_unknown_items: banks.iter().map(|b| b.unknown_items).sum(),
        banks,
        guild_banks,
    })
}

/// Catalogue entries and values for stacks of items, most valuable first.
async fn stack_views(
    conn: &mut SqliteConnection,
    stacks: Vec<BankItem>,
) -> AppResult<Vec<BankItemView>> {
    let mut items = Vec::with_capacity(stacks.len());
    for stack in stacks {
        let item = match stack.game_index {
            Some(i) => catalog_repo::find_by_game_index(conn, i).await?,
            None => None,
        };
        items.push(BankItemView { total_value: stack.total_value(), stack, item });
    }
    items.sort_by_key(|i| std::cmp::Reverse(i.total_value.unwrap_or(-1)));
    Ok(items)
}

/// Bank tabs of one kind grouped by city.
async fn bank_views(
    conn: &mut SqliteConnection,
    profile_id: &str,
    vault: Vault,
) -> AppResult<Vec<BankView>> {
    let mut banks: Vec<BankView> = Vec::new();
    for tab in game_repo::bank_tabs(conn, profile_id, vault).await? {
        let (known_value, unknown_items) = items_value(&tab.items);
        let items = stack_views(conn, tab.items).await?;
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
                zone_name: catalog_repo::zone_name(conn, &tab.zone_id).await?,
                zone_id: tab.zone_id,
                tabs: vec![view],
                known_value,
                unknown_items,
            }),
        }
    }
    Ok(banks)
}

/// Recent play sessions of a profile, most recent first, with their gains.
pub async fn sessions(pool: &SqlitePool, profile_id: &str) -> AppResult<Vec<GameSession>> {
    let mut conn = pool.acquire().await?;
    if profile_repo::find(&mut conn, profile_id).await?.is_none() {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let mut out = Vec::new();
    for s in session_repo::list(&mut conn, profile_id, 60).await? {
        let (loot_value, loot_unknown) = items_value(&s.loot);
        out.push(GameSession {
            fame_gained: match (s.fame_start, s.fame_end) {
                (Some(a), Some(b)) => Some((b - a).max(0)),
                _ => None,
            },
            silver_net: s.silver_end - s.silver_start,
            silver_looted: s.silver_looted,
            loot: stack_views(&mut conn, s.loot).await?,
            loot_value,
            loot_unknown,
            id: s.id,
            started_at: s.started_at,
            last_activity_at: s.last_activity_at,
        });
    }
    Ok(out)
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
            guild: false,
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
        let mut detail = vec![None; 10];
        detail[5] = Some(BankItem {
            game_index: bag_index,
            quantity: 1,
            quality: Some(3),
            unit_value: Some(1_200),
        });
        detail[7] = Some(stack(Some(999_999), 1, None));
        let equipment =
            CaptureUpdate::Equipment { character: "Basilus".into(), items: worn, detail };
        apply_on(&pool, equipment, "2026-12-09").await.unwrap();
        let entries = net_worth_service::list_for_profile(&pool, &profile.id).await.unwrap();
        assert_eq!(entries[0].assets_estimate, Some(2_500 + 1_200), "banks + known worn value");
        let o = overview(&pool, &profile.id).await.unwrap();
        assert_eq!(o.character.unwrap().vitals, Some(vitals));
        let e = o.equipment.unwrap();
        assert_eq!(e.items.len(), 2, "empty slots left out");
        assert_eq!(e.items[0].slot, EquipmentSlot::Bag);
        assert_eq!(e.items[0].item.as_ref().map(|i| i.item_id.as_str()), Some("T4_BAG"));
        assert_eq!((e.items[1].slot, e.items[1].item.is_none()), (EquipmentSlot::Mount, true));
        assert_eq!((e.items[0].value, e.items[0].quality), (Some(1_200), Some(3)));
        assert_eq!((e.known_value, e.unknown_items), (1_200, 1));

        // A guild bank is shown apart and never counted.
        let mut guild = tab("Basilus", 0, vec![stack(bag_index, 1, Some(1_000_000))]);
        if let CaptureUpdate::BankTab { guild: g, .. } = &mut guild {
            *g = true;
        }
        apply_on(&pool, guild, "2026-12-09").await.unwrap();
        let o = overview(&pool, &profile.id).await.unwrap();
        assert_eq!((o.guild_banks.len(), o.bank_value), (1, 2_500));
        let entries = net_worth_service::list_for_profile(&pool, &profile.id).await.unwrap();
        assert_eq!(entries[0].assets_estimate, Some(3_700), "guild bank not counted");
    }

    #[tokio::test]
    async fn a_session_adds_up_fame_silver_and_loot_until_the_player_stops() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "Basilus").await;
        let at = |minute: u32| format!("2026-12-09T17:{minute:02}:00.000Z");
        let fame = |total: i64, silver: i64| CaptureUpdate::Character {
            name: "Basilus".into(),
            silver,
            gold: None,
            fame: Some(total),
            vitals: None,
        };
        let day = "2026-12-09";
        // Loot before anything says who plays and what they hold: not attributed.
        let early = CaptureUpdate::SilverLooted { character: "Basilus".into(), amount: 5 };
        apply_at(&pool, early, day, at(0)).await.unwrap();
        assert!(sessions(&pool, &profile.id).await.unwrap().is_empty());

        apply_at(&pool, fame(41_472_443, 8_508_159), day, at(1)).await.unwrap();
        let silver = CaptureUpdate::SilverLooted { character: "Basilus".into(), amount: 191 };
        apply_at(&pool, silver, day, at(2)).await.unwrap();
        let bag = |q| CaptureUpdate::ItemLooted {
            character: "Basilus".into(),
            item: stack(Some(42), q, Some(5_000)),
        };
        apply_at(&pool, bag(1), day, at(3)).await.unwrap();
        apply_at(&pool, bag(2), day, at(4)).await.unwrap();
        apply_at(&pool, fame(41_479_126, 8_510_000), day, at(20)).await.unwrap();

        let list = sessions(&pool, &profile.id).await.unwrap();
        assert_eq!(list.len(), 1);
        let s = &list[0];
        assert_eq!(s.fame_gained, Some(6_683));
        assert_eq!((s.silver_net, s.silver_looted), (1_841, 191));
        assert_eq!((s.loot.len(), s.loot[0].stack.quantity, s.loot_value), (1, 3, 15_000));

        // 31 minutes without anything: the next activity opens a new session.
        apply_at(&pool, fame(41_480_000, 8_510_000), day, at(51)).await.unwrap();
        let list = sessions(&pool, &profile.id).await.unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].fame_gained, Some(0), "starts from the current total");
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
        // Seen playing without a profile: offered, with when it was seen.
        let detected = crate::application::character_service::detected(&pool, None).await.unwrap();
        let stranger = detected.iter().find(|d| d.name == "Stranger").unwrap();
        assert!(stranger.seen_in_game_at.is_some());
        assert_eq!(stranger.profile_id, None);
    }
}
