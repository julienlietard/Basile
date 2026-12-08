use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::data_source::{DataSource, DataSourceStatus, SyncRun},
    error::AppResult,
};

#[derive(FromRow)]
struct DataSourceRow {
    id: String,
    kind: String,
    homepage_url: String,
    status: String,
    is_official: bool,
    last_success_at: Option<String>,
    last_error: Option<String>,
}

#[derive(FromRow)]
struct SyncRunRow {
    id: String,
    started_at: String,
    finished_at: Option<String>,
    status: String,
    items_count: Option<i64>,
    error_message: Option<String>,
}

pub async fn list(conn: &mut SqliteConnection) -> AppResult<Vec<DataSource>> {
    let rows: Vec<DataSourceRow> = sqlx::query_as(
        "SELECT id, kind, homepage_url, status, is_official, last_success_at, last_error \
         FROM data_sources ORDER BY id",
    )
    .fetch_all(&mut *conn)
    .await?;

    let mut sources = Vec::with_capacity(rows.len());
    for row in rows {
        let last_sync: Option<SyncRunRow> = sqlx::query_as(
            "SELECT id, started_at, finished_at, status, items_count, error_message \
             FROM sync_runs WHERE source_id = ? ORDER BY started_at DESC LIMIT 1",
        )
        .bind(&row.id)
        .fetch_optional(&mut *conn)
        .await?;

        sources.push(DataSource {
            id: row.id,
            kind: row.kind,
            homepage_url: row.homepage_url,
            status: DataSourceStatus::parse(&row.status),
            is_official: row.is_official,
            last_success_at: row.last_success_at,
            last_error: row.last_error,
            last_sync: last_sync.map(|s| SyncRun {
                id: s.id,
                started_at: s.started_at,
                finished_at: s.finished_at,
                status: s.status,
                items_count: s.items_count,
                error_message: s.error_message,
            }),
        });
    }
    Ok(sources)
}
