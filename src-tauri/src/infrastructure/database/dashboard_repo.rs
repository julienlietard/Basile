use sqlx::{FromRow, SqliteConnection};

use crate::{domain::dashboard::DashboardWidget, error::AppResult};

#[derive(FromRow)]
struct WidgetRow {
    widget_key: String,
    position: i64,
    enabled: bool,
}

pub async fn list(conn: &mut SqliteConnection) -> AppResult<Vec<DashboardWidget>> {
    let rows: Vec<WidgetRow> = sqlx::query_as(
        "SELECT widget_key, position, enabled FROM dashboard_widgets ORDER BY position, widget_key",
    )
    .fetch_all(conn)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| DashboardWidget { key: r.widget_key, position: r.position, enabled: r.enabled })
        .collect())
}

pub async fn upsert(
    conn: &mut SqliteConnection,
    key: &str,
    position: i64,
    enabled: bool,
    updated_at: &str,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO dashboard_widgets (widget_key, position, enabled, updated_at) VALUES (?, ?, ?, ?) \
         ON CONFLICT (widget_key) DO UPDATE SET position = excluded.position, \
         enabled = excluded.enabled, updated_at = excluded.updated_at",
    )
    .bind(key)
    .bind(position)
    .bind(enabled)
    .bind(updated_at)
    .execute(conn)
    .await?;
    Ok(())
}
