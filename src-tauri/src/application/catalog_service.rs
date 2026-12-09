//! Item catalogue: on-demand import from the community source, local search.

use serde::Serialize;
use sqlx::SqlitePool;
use uuid::Uuid;

use super::ports::CatalogSource;
use crate::{
    domain::{
        item::{CatalogData, CatalogItem, CatalogStatus, ItemId, ItemSearch},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{catalog_repo, data_source_repo, recipe_repo},
};

pub async fn status(
    pool: &SqlitePool,
    source_id: &str,
    source_url: &str,
) -> AppResult<CatalogStatus> {
    let mut conn = pool.acquire().await?;
    let item_count = catalog_repo::count(&mut conn).await?;
    Ok(CatalogStatus {
        item_count,
        equipment_count: catalog_repo::count_equipment(&mut conn).await?,
        indexed_count: catalog_repo::count_indexed(&mut conn).await?,
        recipe_count: recipe_repo::count(&mut conn).await?,
        imported_at: if item_count > 0 {
            data_source_repo::last_success_at(&mut conn, source_id).await?
        } else {
            None
        },
        source_url: source_url.to_owned(),
    })
}

/// Downloads the catalogue and replaces the local copy in one transaction.
/// On failure the previous catalogue is kept and the error is recorded.
pub async fn import<S: CatalogSource>(pool: &SqlitePool, source: &S) -> AppResult<CatalogStatus> {
    let run_id = Uuid::new_v4().to_string();
    {
        let mut conn = pool.acquire().await?;
        data_source_repo::start_sync_run(&mut conn, &run_id, source.source_id(), &now_utc())
            .await?;
    }

    let CatalogData { items, zones, recipes } = match source.fetch().await {
        Ok(data) => data,
        Err(err) => {
            log::warn!("catalogue import failed: {err}");
            let now = now_utc();
            let mut conn = pool.acquire().await?;
            let message = err.to_string();
            data_source_repo::finish_sync_run(&mut conn, &run_id, &now, Err(&message)).await?;
            data_source_repo::record_failure(&mut conn, source.source_id(), &message, &now).await?;
            return Err(err);
        }
    };

    let now = now_utc();
    let mut tx = pool.begin().await?;
    catalog_repo::replace_all(&mut tx, &items).await?;
    catalog_repo::replace_zones(&mut tx, &zones).await?;
    recipe_repo::replace_all(&mut tx, &recipes).await?;
    data_source_repo::record_success(&mut tx, source.source_id(), &now).await?;
    data_source_repo::finish_sync_run(&mut tx, &run_id, &now, Ok(items.len() as i64)).await?;
    tx.commit().await?;
    log::info!("catalogue imported: {} items", items.len());

    status(pool, source.source_id(), source.source_url()).await
}

pub async fn search(pool: &SqlitePool, query: ItemSearch) -> AppResult<Vec<CatalogItem>> {
    let query = query.validated()?;
    let mut conn = pool.acquire().await?;
    catalog_repo::search(&mut conn, &query).await
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemDetail {
    pub item: CatalogItem,
    /// Every enchantment level available for the same base item.
    pub variants: Vec<CatalogItem>,
}

pub async fn detail(pool: &SqlitePool, item_id: &str) -> AppResult<ItemDetail> {
    let id = ItemId::parse(item_id)?;
    let mut conn = pool.acquire().await?;
    let item = catalog_repo::find(&mut conn, &id.full)
        .await?
        .ok_or(AppError::NotFound { entity: "item" })?;
    let variants = catalog_repo::variants(&mut conn, &item.base_id).await?;
    Ok(ItemDetail { item, variants })
}

#[cfg(test)]
pub(crate) mod fakes {
    use super::*;
    use crate::infrastructure::integrations::catalog::{
        apply_equipment, parse_catalog, parse_equipment, parse_recipes, parse_zones,
    };

    pub struct FixtureCatalog {
        pub fail: bool,
    }

    impl CatalogSource for FixtureCatalog {
        fn source_id(&self) -> &'static str {
            "ao_bin_dumps"
        }
        fn source_url(&self) -> &str {
            "fixture://catalog"
        }
        async fn fetch(&self) -> AppResult<CatalogData> {
            if self.fail {
                return Err(AppError::Network("offline".into()));
            }
            let mut items = parse_catalog(include_bytes!("../../fixtures/catalog_items.json"))?;
            let equipment =
                parse_equipment(include_bytes!("../../fixtures/catalog_equipment.json"))?;
            apply_equipment(&mut items, &equipment);
            let zones = parse_zones(
                br#"[{"Index":"3004","UniqueName":"Martlock"},{"Index":"3007","UniqueName":"Bank of Martlock"}]"#,
            )?;
            let recipes = parse_recipes(include_bytes!("../../fixtures/catalog_recipes.json"))?;
            Ok(CatalogData { items, zones, recipes })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{fakes::FixtureCatalog, *};
    use crate::{application::test_support, infrastructure::database::data_source_repo};

    #[tokio::test]
    async fn import_then_search_and_detail() {
        let pool = test_support::pool().await;
        let before = status(&pool, "ao_bin_dumps", "x").await.unwrap();
        assert_eq!((before.item_count, before.imported_at), (0, None));

        let after = import(&pool, &FixtureCatalog { fail: false }).await.unwrap();
        assert!(after.item_count > 0);
        assert!(after.equipment_count > 0 && after.equipment_count < after.item_count);
        assert!(after.imported_at.is_some());

        let found =
            search(&pool, ItemSearch { text: "sac".into(), ..Default::default() }).await.unwrap();
        assert_eq!(found[0].base_id, "T4_BAG");

        let d = detail(&pool, "T4_BAG@1").await.unwrap();
        assert_eq!(d.variants.len(), 2);
        assert!(matches!(detail(&pool, "T4_NOPE").await, Err(AppError::NotFound { .. })));
        assert!(matches!(detail(&pool, "bad id").await, Err(AppError::Validation { .. })));
    }

    #[tokio::test]
    async fn failed_import_keeps_previous_catalogue_and_records_error() {
        let pool = test_support::pool().await;
        import(&pool, &FixtureCatalog { fail: false }).await.unwrap();
        let count = status(&pool, "ao_bin_dumps", "x").await.unwrap().item_count;

        assert!(import(&pool, &FixtureCatalog { fail: true }).await.is_err());
        assert_eq!(status(&pool, "ao_bin_dumps", "x").await.unwrap().item_count, count);

        let mut conn = pool.acquire().await.unwrap();
        let sources = data_source_repo::list(&mut conn).await.unwrap();
        let catalog = sources.iter().find(|s| s.id == "ao_bin_dumps").unwrap();
        assert!(catalog.last_error.as_deref().unwrap().contains("offline"));
        assert_eq!(catalog.last_sync.as_ref().unwrap().status, "failed");
        assert!(!catalog.is_official);
    }
}
