//! Builds library: CRUD, duplication, favourites and cost estimate from cached market prices.

use std::collections::HashMap;

use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use super::{market_service, ports::MarketSource};
use crate::{
    domain::{
        build::{Build, BuildCost, BuildInput, BuildSlotInput, estimate_cost},
        item::ItemId,
        market::MarketPrice,
        profile::Region,
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{
        build_repo::{self, NewBuild},
        catalog_repo, market_repo,
    },
};

const NOT_FOUND: AppError = AppError::NotFound { entity: "build" };

pub async fn list(pool: &SqlitePool) -> AppResult<Vec<Build>> {
    let mut conn = pool.acquire().await?;
    build_repo::list(&mut conn).await
}

pub async fn get(pool: &SqlitePool, id: &str) -> AppResult<Build> {
    let mut conn = pool.acquire().await?;
    build_repo::find(&mut conn, id).await?.ok_or(NOT_FOUND)
}

/// Validation that needs the local catalogue (slot of each item, two-handed weapons).
async fn validated(conn: &mut SqliteConnection, input: BuildInput) -> AppResult<BuildInput> {
    let input = input.validated()?;
    let ids: Vec<&str> = input.slots.iter().map(|s| s.item_id.as_str()).collect();
    let known = catalog_repo::find_many(conn, &ids).await?;
    input.check_against(&known)?;
    Ok(input)
}

async fn insert_new(
    conn: &mut SqliteConnection,
    input: &BuildInput,
    favorite: bool,
) -> AppResult<String> {
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    build_repo::insert(
        conn,
        NewBuild { id: &id, input, favorite, created_at: &now, updated_at: &now },
    )
    .await?;
    Ok(id)
}

pub async fn create(pool: &SqlitePool, input: BuildInput) -> AppResult<Build> {
    let mut tx = pool.begin().await?;
    let input = validated(&mut tx, input).await?;
    let id = insert_new(&mut tx, &input, false).await?;
    let build = build_repo::find(&mut tx, &id).await?.ok_or(NOT_FOUND)?;
    tx.commit().await?;
    Ok(build)
}

pub async fn update(pool: &SqlitePool, id: &str, input: BuildInput) -> AppResult<Build> {
    let mut tx = pool.begin().await?;
    let input = validated(&mut tx, input).await?;
    if !build_repo::update(&mut tx, id, &input, &now_utc()).await? {
        return Err(NOT_FOUND);
    }
    let build = build_repo::find(&mut tx, id).await?.ok_or(NOT_FOUND)?;
    tx.commit().await?;
    Ok(build)
}

/// Copies a build under a new name (chosen by the UI, which owns the wording).
pub async fn duplicate(pool: &SqlitePool, id: &str, name: String) -> AppResult<Build> {
    let mut tx = pool.begin().await?;
    let source = build_repo::find(&mut tx, id).await?.ok_or(NOT_FOUND)?;
    let input = BuildInput {
        name,
        content: source.content,
        group_size: source.group_size,
        notes: source.notes,
        tags: source.tags,
        slots: source
            .slots
            .into_iter()
            .map(|s| BuildSlotInput { slot: s.slot, item_id: s.item_id, quality: s.quality })
            .collect(),
    }
    // The copy keeps the original's items even if the catalogue changed since.
    .validated()?;
    let new_id = insert_new(&mut tx, &input, false).await?;
    let build = build_repo::find(&mut tx, &new_id).await?.ok_or(NOT_FOUND)?;
    tx.commit().await?;
    Ok(build)
}

pub async fn set_favorite(pool: &SqlitePool, id: &str, favorite: bool) -> AppResult<Build> {
    let mut tx = pool.begin().await?;
    if !build_repo::set_favorite(&mut tx, id, favorite).await? {
        return Err(NOT_FOUND);
    }
    let build = build_repo::find(&mut tx, id).await?.ok_or(NOT_FOUND)?;
    tx.commit().await?;
    Ok(build)
}

pub async fn delete(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if build_repo::delete(&mut conn, id).await? { Ok(()) } else { Err(NOT_FOUND) }
}

/// Estimate from the local price cache only (no network).
pub async fn cost(pool: &SqlitePool, id: &str, region: Region) -> AppResult<BuildCost> {
    let mut conn = pool.acquire().await?;
    let build = build_repo::find(&mut conn, id).await?.ok_or(NOT_FOUND)?;
    let mut prices: HashMap<String, Vec<MarketPrice>> = HashMap::new();
    for slot in &build.slots {
        if !prices.contains_key(&slot.item_id) {
            let cached = market_repo::list_prices(&mut conn, region, &slot.item_id).await?;
            prices.insert(slot.item_id.clone(), cached);
        }
    }
    Ok(estimate_cost(&build, region, &prices))
}

/// Refreshes the prices of every item of the build with one request, then estimates.
/// On failure the cache is untouched and the error is returned.
pub async fn refresh_cost<S: MarketSource>(
    pool: &SqlitePool,
    source: &S,
    id: &str,
    region: Region,
) -> AppResult<BuildCost> {
    let build = get(pool, id).await?;
    let mut ids: Vec<ItemId> = Vec::new();
    for slot in &build.slots {
        let item = ItemId::parse(&slot.item_id)?;
        if !ids.contains(&item) {
            ids.push(item);
        }
    }
    if !ids.is_empty() {
        market_service::refresh_prices_many(pool, source, region, &ids).await?;
    }
    cost(pool, id, region).await
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::*;
    use crate::{
        application::{
            catalog_service::{self, fakes::FixtureCatalog},
            market_service::fakes::FixtureMarket,
            test_support,
        },
        domain::{
            build::{BuildContent, GroupSize},
            item::EquipmentSlot,
        },
    };

    fn slot(slot: EquipmentSlot, item_id: &str, quality: u8) -> BuildSlotInput {
        BuildSlotInput { slot, item_id: item_id.into(), quality }
    }

    fn input(name: &str) -> BuildInput {
        BuildInput {
            name: name.into(),
            content: BuildContent::Pvp,
            group_size: Some(GroupSize::Group),
            notes: Some("Kite puis burst.".into()),
            tags: vec!["Corrompu".into()],
            slots: vec![
                slot(EquipmentSlot::Bag, "T4_BAG", 1),
                slot(EquipmentSlot::MainHand, "T4_2H_BOW", 2),
                slot(EquipmentSlot::Head, "T4_HEAD_PLATE_SET1", 1),
            ],
        }
    }

    async fn pool_with_catalog() -> SqlitePool {
        let pool = test_support::pool().await;
        catalog_service::import(&pool, &FixtureCatalog { fail: false }).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn create_update_duplicate_favorite_delete() {
        let pool = pool_with_catalog().await;
        let build = create(&pool, input("Arc corrompu")).await.unwrap();
        assert_eq!(build.slots.len(), 3);
        assert_eq!(build.slots[0].slot, EquipmentSlot::MainHand, "slots sorted");
        let bow = build.slots[0].item.as_ref().expect("catalogue entry joined");
        assert!(bow.two_handed);
        assert_eq!(build.tags, vec!["Corrompu"]);

        let mut changed = input("Arc corrompu v2");
        changed.slots.pop();
        changed.tags = vec!["Solo".into(), "Débutant".into()];
        let updated = update(&pool, &build.id, changed).await.unwrap();
        assert_eq!(updated.name, "Arc corrompu v2");
        assert_eq!(updated.slots.len(), 2);
        assert_eq!(updated.tags, vec!["Solo", "Débutant"]);

        let starred = set_favorite(&pool, &build.id, true).await.unwrap();
        assert!(starred.favorite);
        assert_eq!(starred.updated_at, updated.updated_at, "favourite is not an edit");

        let copy = duplicate(&pool, &build.id, "Arc corrompu (copie)".into()).await.unwrap();
        assert_ne!(copy.id, build.id);
        assert!(!copy.favorite);
        assert_eq!(copy.slots.len(), 2);
        assert_eq!(copy.tags, updated.tags);

        let all = list(&pool).await.unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].id, build.id, "favourites first");

        delete(&pool, &build.id).await.unwrap();
        assert!(matches!(get(&pool, &build.id).await, Err(AppError::NotFound { .. })));
        assert!(matches!(delete(&pool, &build.id).await, Err(AppError::NotFound { .. })));
        let mut conn = pool.acquire().await.unwrap();
        let orphans: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM build_slots WHERE build_id = ?")
                .bind(&build.id)
                .fetch_one(&mut *conn)
                .await
                .unwrap();
        assert_eq!(orphans, 0, "slots cascade");
    }

    #[tokio::test]
    async fn catalogue_rules_are_enforced() {
        let pool = pool_with_catalog().await;
        let mut with_shield = input("x");
        with_shield.slots.push(slot(EquipmentSlot::OffHand, "T4_OFF_SHIELD", 1));
        assert!(matches!(create(&pool, with_shield).await, Err(AppError::Validation { .. })));

        let mut wrong = input("x");
        wrong.slots[0] = slot(EquipmentSlot::Shoes, "T4_BAG", 1);
        assert!(matches!(create(&pool, wrong).await, Err(AppError::Validation { .. })));

        let mut sword_and_shield = input("Épée bouclier");
        sword_and_shield.slots[1] = slot(EquipmentSlot::MainHand, "T4_MAIN_SWORD", 1);
        sword_and_shield.slots.push(slot(EquipmentSlot::OffHand, "T4_OFF_SHIELD", 1));
        assert!(create(&pool, sword_and_shield).await.is_ok());
    }

    #[tokio::test]
    async fn cost_is_partial_until_every_item_has_a_price() {
        let pool = pool_with_catalog().await;
        let build = create(&pool, input("Arc")).await.unwrap();
        let source = FixtureMarket::new();

        let before = cost(&pool, &build.id, Region::Europe).await.unwrap();
        assert_eq!((before.known_total, before.missing), (0, 3));
        assert_eq!(before.retrieved_at, None);

        // The recorded answer only knows T4_BAG: the other two stay unknown.
        let after = refresh_cost(&pool, &source, &build.id, Region::Europe).await.unwrap();
        assert_eq!(source.requests.load(Ordering::SeqCst), 1, "one request for the whole build");
        assert_eq!(after.missing, 2);
        let bag = after.lines.iter().find(|l| l.slot == EquipmentSlot::Bag).unwrap();
        assert!(bag.unit_price.is_some() && bag.location.is_some());
        assert_eq!(after.known_total, bag.unit_price.unwrap());
        assert!(after.retrieved_at.is_some());

        source.fail.store(true, Ordering::SeqCst);
        assert!(refresh_cost(&pool, &source, &build.id, Region::Europe).await.is_err());
        assert_eq!(cost(&pool, &build.id, Region::Europe).await.unwrap(), after, "cache kept");
    }
}
