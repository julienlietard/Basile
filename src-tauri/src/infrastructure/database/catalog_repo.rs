use std::collections::HashMap;

use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::item::{CatalogItem, EquipmentSlot, ItemSearch, WorldZone, fold_for_search},
    error::AppResult,
};

#[derive(FromRow)]
pub(super) struct ItemRow {
    item_id: String,
    base_id: String,
    tier: Option<i64>,
    enchantment: i64,
    name_en: Option<String>,
    name_fr: Option<String>,
    slot: Option<String>,
    two_handed: i64,
    item_power: Option<i64>,
    game_index: Option<i64>,
}

/// Columns of `catalog_items` matching `ItemRow`, for queries elsewhere.
macro_rules! item_columns {
    () => {
        "item_id, base_id, tier, enchantment, name_en, name_fr, slot, two_handed, item_power, \
         game_index"
    };
}
pub(super) use item_columns;

impl From<ItemRow> for CatalogItem {
    fn from(row: ItemRow) -> Self {
        CatalogItem {
            item_id: row.item_id,
            base_id: row.base_id,
            tier: row.tier.and_then(|t| u8::try_from(t).ok()),
            enchantment: u8::try_from(row.enchantment).unwrap_or(0),
            name_en: row.name_en,
            name_fr: row.name_fr,
            slot: row.slot.as_deref().and_then(EquipmentSlot::from_key),
            two_handed: row.two_handed != 0,
            item_power: row.item_power,
            game_index: row.game_index,
        }
    }
}

/// Replaces the whole catalogue (reference data only, no user data).
pub async fn replace_all(conn: &mut SqliteConnection, items: &[CatalogItem]) -> AppResult<()> {
    sqlx::query("DELETE FROM catalog_items").execute(&mut *conn).await?;
    for item in items {
        sqlx::query(
            "INSERT INTO catalog_items (item_id, base_id, tier, enchantment, name_en, name_fr, \
               search_text, slot, two_handed, item_power, game_index) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&item.item_id)
        .bind(&item.base_id)
        .bind(item.tier.map(i64::from))
        .bind(i64::from(item.enchantment))
        .bind(&item.name_en)
        .bind(&item.name_fr)
        .bind(item.search_text())
        .bind(item.slot.map(EquipmentSlot::key))
        .bind(i64::from(item.two_handed))
        .bind(item.item_power)
        .bind(item.game_index)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

pub async fn count(conn: &mut SqliteConnection) -> AppResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM catalog_items").fetch_one(conn).await?)
}

pub async fn count_equipment(conn: &mut SqliteConnection) -> AppResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM catalog_items WHERE slot IS NOT NULL")
        .fetch_one(conn)
        .await?)
}

pub async fn count_indexed(conn: &mut SqliteConnection) -> AppResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM catalog_items WHERE game_index IS NOT NULL")
        .fetch_one(conn)
        .await?)
}

/// Items by their in-game number. The dump lists each number once; if not, the first wins.
pub async fn find_by_game_index(
    conn: &mut SqliteConnection,
    game_index: i64,
) -> AppResult<Option<CatalogItem>> {
    let row: Option<ItemRow> = sqlx::query_as(concat!(
        "SELECT ",
        item_columns!(),
        " FROM catalog_items WHERE game_index = ? ORDER BY rowid LIMIT 1"
    ))
    .bind(game_index)
    .fetch_optional(conn)
    .await?;
    Ok(row.map(Into::into))
}

/// Replaces the area names (reference data only).
pub async fn replace_zones(conn: &mut SqliteConnection, zones: &[WorldZone]) -> AppResult<()> {
    sqlx::query("DELETE FROM world_zones").execute(&mut *conn).await?;
    for z in zones {
        sqlx::query("INSERT OR IGNORE INTO world_zones (zone_id, name) VALUES (?, ?)")
            .bind(&z.zone_id)
            .bind(&z.name)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

pub async fn zone_name(conn: &mut SqliteConnection, zone_id: &str) -> AppResult<Option<String>> {
    Ok(sqlx::query_scalar("SELECT name FROM world_zones WHERE zone_id = ?")
        .bind(zone_id)
        .fetch_optional(conn)
        .await?)
}

pub async fn find(conn: &mut SqliteConnection, item_id: &str) -> AppResult<Option<CatalogItem>> {
    let row: Option<ItemRow> = sqlx::query_as(concat!(
        "SELECT ",
        item_columns!(),
        " FROM catalog_items WHERE item_id = ?"
    ))
    .bind(item_id)
    .fetch_optional(conn)
    .await?;
    Ok(row.map(Into::into))
}

/// Looks up several items at once; absent ids are simply missing from the map.
pub async fn find_many(
    conn: &mut SqliteConnection,
    item_ids: &[&str],
) -> AppResult<HashMap<String, CatalogItem>> {
    let mut out = HashMap::with_capacity(item_ids.len());
    for id in item_ids {
        if let Some(item) = find(&mut *conn, id).await? {
            out.insert(item.item_id.clone(), item);
        }
    }
    Ok(out)
}

/// Every enchantment level of one base item, lowest first.
pub async fn variants(conn: &mut SqliteConnection, base_id: &str) -> AppResult<Vec<CatalogItem>> {
    let rows: Vec<ItemRow> = sqlx::query_as(concat!(
        "SELECT ",
        item_columns!(),
        " FROM catalog_items WHERE base_id = ? ORDER BY enchantment"
    ))
    .bind(base_id)
    .fetch_all(conn)
    .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

/// Escapes LIKE wildcards: item ids contain `_`, which must match literally.
fn like_pattern(word: &str) -> String {
    let mut out = String::from("%");
    for c in word.chars() {
        if matches!(c, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('%');
    out
}

const MAX_WORDS: usize = 4;

/// Every word must appear in the folded FR/EN names or the id. One result per base item
/// (its lowest enchantment) unless an enchantment filter is given.
pub async fn search(
    conn: &mut SqliteConnection,
    query: &ItemSearch,
) -> AppResult<Vec<CatalogItem>> {
    let folded = fold_for_search(&query.text);
    let mut patterns: Vec<String> =
        folded.split_whitespace().take(MAX_WORDS).map(like_pattern).collect();
    patterns.resize(MAX_WORDS, "%".into());

    // Bare columns with MIN(): SQLite takes them from the row holding the minimum.
    let rows: Vec<ItemRow> = sqlx::query_as(
        "SELECT item_id, base_id, tier, MIN(enchantment) AS enchantment, name_en, name_fr, \
           slot, two_handed, item_power, game_index \
         FROM catalog_items \
         WHERE search_text LIKE ? ESCAPE '\\' AND search_text LIKE ? ESCAPE '\\' \
           AND search_text LIKE ? ESCAPE '\\' AND search_text LIKE ? ESCAPE '\\' \
           AND (? IS NULL OR tier = ?) AND (? IS NULL OR enchantment = ?) \
           AND (? IS NULL OR slot = ?) \
         GROUP BY base_id \
         ORDER BY tier IS NULL, tier, COALESCE(name_fr, name_en, item_id), base_id \
         LIMIT ?",
    )
    .bind(&patterns[0])
    .bind(&patterns[1])
    .bind(&patterns[2])
    .bind(&patterns[3])
    .bind(query.tier.map(i64::from))
    .bind(query.tier.map(i64::from))
    .bind(query.enchantment.map(i64::from))
    .bind(query.enchantment.map(i64::from))
    .bind(query.slot.map(EquipmentSlot::key))
    .bind(query.slot.map(EquipmentSlot::key))
    .bind(i64::from(query.limit.unwrap_or(crate::domain::item::SEARCH_DEFAULT_LIMIT)))
    .fetch_all(conn)
    .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

/// Equipment and consumables by lower-case English name (the names guides use), lowest
/// enchantment first.
pub async fn by_english_name(
    conn: &mut SqliteConnection,
) -> AppResult<HashMap<String, CatalogItem>> {
    let rows: Vec<ItemRow> = sqlx::query_as(concat!(
        "SELECT ",
        item_columns!(),
        " FROM catalog_items WHERE name_en IS NOT NULL ORDER BY enchantment DESC"
    ))
    .fetch_all(conn)
    .await?;
    let mut out = HashMap::with_capacity(rows.len());
    for row in rows {
        let item: CatalogItem = row.into();
        if let Some(name) = item.name_en.as_deref() {
            out.insert(name.trim().to_lowercase(), item);
        }
    }
    Ok(out)
}

/// Base ids (`T4_MAIN_SWORD`) of the items whose folded names or id contain one word.
pub async fn base_ids_matching(conn: &mut SqliteConnection, word: &str) -> AppResult<Vec<String>> {
    Ok(sqlx::query_scalar(
        "SELECT DISTINCT base_id FROM catalog_items WHERE search_text LIKE ? ESCAPE '\\'",
    )
    .bind(like_pattern(&fold_for_search(word)))
    .fetch_all(conn)
    .await?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::{
        database::connect_in_memory,
        integrations::catalog::{apply_equipment, parse_catalog, parse_equipment},
    };

    async fn seeded() -> sqlx::SqlitePool {
        let pool = connect_in_memory().await.unwrap();
        let mut items =
            parse_catalog(include_bytes!("../../../fixtures/catalog_items.json")).unwrap();
        let equipment =
            parse_equipment(include_bytes!("../../../fixtures/catalog_equipment.json")).unwrap();
        apply_equipment(&mut items, &equipment);
        let mut conn = pool.acquire().await.unwrap();
        replace_all(&mut conn, &items).await.unwrap();
        drop(conn);
        pool
    }

    fn q(text: &str) -> ItemSearch {
        ItemSearch { text: text.into(), ..Default::default() }.validated().unwrap()
    }

    #[tokio::test]
    async fn search_by_french_or_english_name_without_accents() {
        let pool = seeded().await;
        let mut conn = pool.acquire().await.unwrap();
        let fr = search(&mut conn, &q("sac adepte")).await.unwrap();
        assert_eq!(fr.len(), 1, "variants are grouped by base item");
        assert_eq!(fr[0].item_id, "T4_BAG");

        let en = search(&mut conn, &q("ELDER bow")).await.unwrap();
        assert_eq!(en[0].item_id, "T8_2H_BOW@3");

        // Accents typed by the user are folded like the stored names.
        let accented = search(&mut conn, &q("MINÉRAI fer")).await.unwrap();
        assert_eq!(accented[0].item_id, "T4_ORE_LEVEL1@1");
        assert!(search(&mut conn, &q("minerai cuivre")).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn underscores_match_literally_and_filters_apply() {
        let pool = seeded().await;
        let mut conn = pool.acquire().await.unwrap();
        assert_eq!(search(&mut conn, &q("t4_bag")).await.unwrap().len(), 1);
        assert!(search(&mut conn, &q("t4xbag")).await.unwrap().is_empty());

        let enchanted = ItemSearch { enchantment: Some(1), ..q("sac") };
        let found = search(&mut conn, &enchanted).await.unwrap();
        assert_eq!(found[0].item_id, "T4_BAG@1");

        let tier8 = ItemSearch { tier: Some(8), ..q("") };
        assert!(search(&mut conn, &tier8).await.unwrap().iter().all(|i| i.tier == Some(8)));

        let heads = ItemSearch { slot: Some(EquipmentSlot::Head), ..q("") };
        let found = search(&mut conn, &heads).await.unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].item_id, "T4_HEAD_PLATE_SET1");
        assert_eq!(found[0].item_power, Some(700));

        let weapons = ItemSearch { slot: Some(EquipmentSlot::MainHand), ..q("arc") };
        let found = search(&mut conn, &weapons).await.unwrap();
        assert!(found.iter().all(|i| i.slot == Some(EquipmentSlot::MainHand) && i.two_handed));
        assert_eq!(count_equipment(&mut conn).await.unwrap(), 14);
    }

    #[tokio::test]
    async fn variants_and_replace() {
        let pool = seeded().await;
        let mut conn = pool.acquire().await.unwrap();
        let v = variants(&mut conn, "T4_BAG").await.unwrap();
        assert_eq!(v.iter().map(|i| i.enchantment).collect::<Vec<_>>(), vec![0, 1]);
        replace_all(&mut conn, &v[..1]).await.unwrap();
        assert_eq!(count(&mut conn).await.unwrap(), 1);
        assert!(find(&mut conn, "T4_BAG@1").await.unwrap().is_none());
    }
}
