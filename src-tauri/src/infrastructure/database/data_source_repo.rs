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
             FROM sync_runs WHERE source_id = ? ORDER BY started_at DESC, rowid DESC LIMIT 1",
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

pub async fn last_success_at(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<String>> {
    let value: Option<Option<String>> =
        sqlx::query_scalar("SELECT last_success_at FROM data_sources WHERE id = ?")
            .bind(id)
            .fetch_optional(conn)
            .await?;
    Ok(value.flatten())
}

pub async fn is_enabled(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM data_sources WHERE id = ?")
        .bind(id)
        .fetch_optional(conn)
        .await?;
    Ok(status.as_deref() == Some("enabled"))
}

/// Whether a source is in use (e.g. the capture, which follows its option).
pub async fn set_enabled(
    conn: &mut SqliteConnection,
    id: &str,
    enabled: bool,
    at: &str,
) -> AppResult<()> {
    sqlx::query("UPDATE data_sources SET status = ?, updated_at = ? WHERE id = ?")
        .bind(if enabled { "enabled" } else { "disabled" })
        .bind(at)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn record_success(conn: &mut SqliteConnection, id: &str, at: &str) -> AppResult<()> {
    sqlx::query(
        "UPDATE data_sources SET last_success_at = ?, last_error = NULL, updated_at = ? WHERE id = ?",
    )
    .bind(at)
    .bind(at)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn record_failure(
    conn: &mut SqliteConnection,
    id: &str,
    error: &str,
    at: &str,
) -> AppResult<()> {
    sqlx::query("UPDATE data_sources SET last_error = ?, updated_at = ? WHERE id = ?")
        .bind(error)
        .bind(at)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn start_sync_run(
    conn: &mut SqliteConnection,
    run_id: &str,
    source_id: &str,
    started_at: &str,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO sync_runs (id, source_id, started_at, status) VALUES (?, ?, ?, 'running')",
    )
    .bind(run_id)
    .bind(source_id)
    .bind(started_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn finish_sync_run(
    conn: &mut SqliteConnection,
    run_id: &str,
    finished_at: &str,
    outcome: Result<i64, &str>,
) -> AppResult<()> {
    let (status, count, error) = match outcome {
        Ok(count) => ("succeeded", Some(count), None),
        Err(error) => ("failed", None, Some(error)),
    };
    sqlx::query(
        "UPDATE sync_runs SET finished_at = ?, status = ?, items_count = ?, error_message = ? \
         WHERE id = ?",
    )
    .bind(finished_at)
    .bind(status)
    .bind(count)
    .bind(error)
    .bind(run_id)
    .execute(conn)
    .await?;
    Ok(())
}
