use sqlx::SqlitePool;

use crate::{
    domain::{
        dashboard::{DashboardWidget, WidgetLayoutEntry, validate_layout},
        data_source::DataSource,
        time::now_utc,
    },
    error::AppResult,
    infrastructure::database::{dashboard_repo, data_source_repo},
};

pub async fn widgets(pool: &SqlitePool) -> AppResult<Vec<DashboardWidget>> {
    let mut conn = pool.acquire().await?;
    dashboard_repo::list(&mut conn).await
}

/// Persists the order (list order) and visibility of every widget atomically.
pub async fn save_layout(
    pool: &SqlitePool,
    layout: Vec<WidgetLayoutEntry>,
) -> AppResult<Vec<DashboardWidget>> {
    validate_layout(&layout)?;
    let now = now_utc();
    let mut tx = pool.begin().await?;
    for (position, entry) in layout.iter().enumerate() {
        dashboard_repo::upsert(&mut tx, &entry.key, position as i64, entry.enabled, &now).await?;
    }
    let widgets = dashboard_repo::list(&mut tx).await?;
    tx.commit().await?;
    Ok(widgets)
}

pub async fn data_sources(pool: &SqlitePool) -> AppResult<Vec<DataSource>> {
    let mut conn = pool.acquire().await?;
    data_source_repo::list(&mut conn).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{application::test_support, domain::data_source::DataSourceStatus};

    #[tokio::test]
    async fn layout_is_reordered_and_persisted() {
        let pool = test_support::pool().await;
        let layout = vec![
            WidgetLayoutEntry { key: "goals".into(), enabled: true },
            WidgetLayoutEntry { key: "profile".into(), enabled: false },
            WidgetLayoutEntry { key: "data_sources".into(), enabled: true },
            WidgetLayoutEntry { key: "shortcuts".into(), enabled: true },
        ];
        save_layout(&pool, layout).await.unwrap();
        let w = widgets(&pool).await.unwrap();
        let keys: Vec<_> = w.iter().map(|w| w.key.as_str()).collect();
        assert_eq!(keys, ["goals", "profile", "data_sources", "shortcuts"]);
        assert!(!w[1].enabled);
    }

    #[tokio::test]
    async fn market_source_is_listed_as_not_configured() {
        let pool = test_support::pool().await;
        let sources = data_sources(&pool).await.unwrap();
        let aodp = sources.iter().find(|s| s.id == "albion_data_project").unwrap();
        assert_eq!(aodp.status, DataSourceStatus::NotConfigured);
        assert!(!aodp.is_official);
        assert!(aodp.last_sync.is_none());
    }
}
