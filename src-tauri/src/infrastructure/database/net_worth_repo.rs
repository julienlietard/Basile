use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::net_worth::{NetWorthEntry, NetWorthInput},
    error::AppResult,
};

#[derive(FromRow)]
struct EntryRow {
    id: String,
    profile_id: String,
    recorded_on: String,
    liquid_silver: i64,
    assets_estimate: Option<i64>,
    note: Option<String>,
    created_at: String,
    updated_at: String,
}

impl From<EntryRow> for NetWorthEntry {
    fn from(r: EntryRow) -> Self {
        NetWorthEntry {
            id: r.id,
            profile_id: r.profile_id,
            recorded_on: r.recorded_on,
            liquid_silver: r.liquid_silver,
            assets_estimate: r.assets_estimate,
            note: r.note,
            created_at: r.created_at,
            updated_at: r.updated_at,
        }
    }
}

macro_rules! select_entries {
    ($clause:literal) => {
        concat!(
            "SELECT id, profile_id, recorded_on, liquid_silver, assets_estimate, note, ",
            "created_at, updated_at FROM net_worth_entries ",
            $clause
        )
    };
}

/// Oldest first (chronological), ties broken by creation time.
pub async fn list_for_profile(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Vec<NetWorthEntry>> {
    let rows: Vec<EntryRow> =
        sqlx::query_as(select_entries!("WHERE profile_id = ? ORDER BY recorded_on, created_at"))
            .bind(profile_id)
            .fetch_all(conn)
            .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

pub async fn list_all(conn: &mut SqliteConnection) -> AppResult<Vec<NetWorthEntry>> {
    let rows: Vec<EntryRow> =
        sqlx::query_as(select_entries!("ORDER BY profile_id, recorded_on, created_at"))
            .fetch_all(conn)
            .await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<NetWorthEntry>> {
    let row: Option<EntryRow> =
        sqlx::query_as(select_entries!("WHERE id = ?")).bind(id).fetch_optional(conn).await?;
    Ok(row.map(Into::into))
}

pub async fn insert(conn: &mut SqliteConnection, e: &NetWorthEntry) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO net_worth_entries (id, profile_id, recorded_on, liquid_silver, \
           assets_estimate, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&e.id)
    .bind(&e.profile_id)
    .bind(&e.recorded_on)
    .bind(e.liquid_silver)
    .bind(e.assets_estimate)
    .bind(&e.note)
    .bind(&e.created_at)
    .bind(&e.updated_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update(
    conn: &mut SqliteConnection,
    id: &str,
    input: &NetWorthInput,
    updated_at: &str,
) -> AppResult<bool> {
    let result = sqlx::query(
        "UPDATE net_worth_entries SET recorded_on = ?, liquid_silver = ?, assets_estimate = ?, \
           note = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&input.recorded_on)
    .bind(input.liquid_silver)
    .bind(input.assets_estimate)
    .bind(&input.note)
    .bind(updated_at)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(result.rows_affected() == 1)
}

pub async fn delete(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let result =
        sqlx::query("DELETE FROM net_worth_entries WHERE id = ?").bind(id).execute(conn).await?;
    Ok(result.rows_affected() == 1)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM net_worth_entries").execute(conn).await?;
    Ok(())
}
