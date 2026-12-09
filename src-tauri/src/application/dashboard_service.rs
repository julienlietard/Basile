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
            WidgetLayoutEntry { key: "session".into(), enabled: true },
        ];
        save_layout(&pool, layout).await.unwrap();
        let w = widgets(&pool).await.unwrap();
        let keys: Vec<_> = w.iter().map(|w| w.key.as_str()).collect();
        assert_eq!(keys, ["goals", "profile", "data_sources", "shortcuts", "session"]);
        assert!(!w[1].enabled);
    }

    #[tokio::test]
    async fn community_sources_are_enabled_and_never_official() {
        let pool = test_support::pool().await;
        let sources = data_sources(&pool).await.unwrap();
        for id in ["albion_data_project", "ao_bin_dumps"] {
            let source = sources.iter().find(|s| s.id == id).unwrap();
            assert_eq!(source.status, DataSourceStatus::Enabled);
            assert!(!source.is_official);
            assert!(source.last_sync.is_none());
        }
    }
}
