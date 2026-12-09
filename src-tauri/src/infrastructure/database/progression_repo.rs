use std::collections::HashMap;

use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::progression::{ProgressEntry, ProgressionTrack, TrackInput, TrackKind},
    error::AppResult,
};

#[derive(FromRow)]
struct TrackRow {
    id: String,
    profile_id: String,
    name: String,
    kind: String,
    target_level: Option<i64>,
    notes: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(FromRow)]
struct EntryRow {
    id: String,
    track_id: String,
    recorded_on: String,
    level: i64,
    note: Option<String>,
    created_at: String,
}

impl From<EntryRow> for ProgressEntry {
    fn from(r: EntryRow) -> Self {
        ProgressEntry {
            id: r.id,
            track_id: r.track_id,
            recorded_on: r.recorded_on,
            level: u8::try_from(r.level).unwrap_or(0),
            note: r.note,
            created_at: r.created_at,
        }
    }
}

macro_rules! select_tracks {
    ($clause:literal) => {
        concat!(
            "SELECT id, profile_id, name, kind, target_level, notes, created_at, updated_at ",
            "FROM progression_tracks ",
            $clause
        )
    };
}

macro_rules! select_entries {
    ($clause:literal) => {
        concat!(
            "SELECT e.id, e.track_id, e.recorded_on, e.level, e.note, e.created_at ",
            "FROM progression_entries e ",
            $clause
        )
    };
}

fn assemble(rows: Vec<TrackRow>, entries: Vec<EntryRow>) -> Vec<ProgressionTrack> {
    let mut by_track: HashMap<String, Vec<ProgressEntry>> = HashMap::new();
    for e in entries {
        by_track.entry(e.track_id.clone()).or_default().push(e.into());
    }
    rows.into_iter()
        .map(|r| ProgressionTrack {
            entries: by_track.remove(&r.id).unwrap_or_default(),
            kind: TrackKind::from_key(&r.kind).unwrap_or(TrackKind::Other),
            target_level: r.target_level.and_then(|t| u8::try_from(t).ok()),
            id: r.id,
            profile_id: r.profile_id,
            name: r.name,
            notes: r.notes,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
        .collect()
}

/// Tracks of one profile in creation order, entries chronological.
pub async fn list_for_profile(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Vec<ProgressionTrack>> {
    let rows: Vec<TrackRow> =
        sqlx::query_as(select_tracks!("WHERE profile_id = ? ORDER BY created_at"))
            .bind(profile_id)
            .fetch_all(&mut *conn)
            .await?;
    let entries: Vec<EntryRow> = sqlx::query_as(select_entries!(
        "JOIN progression_tracks t ON t.id = e.track_id WHERE t.profile_id = ? \
         ORDER BY e.recorded_on, e.created_at"
    ))
    .bind(profile_id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(assemble(rows, entries))
}

pub async fn list_all(conn: &mut SqliteConnection) -> AppResult<Vec<ProgressionTrack>> {
    let rows: Vec<TrackRow> = sqlx::query_as(select_tracks!("ORDER BY profile_id, created_at"))
        .fetch_all(&mut *conn)
        .await?;
    let entries: Vec<EntryRow> =
        sqlx::query_as(select_entries!("ORDER BY e.recorded_on, e.created_at"))
            .fetch_all(&mut *conn)
            .await?;
    Ok(assemble(rows, entries))
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<ProgressionTrack>> {
    let rows: Vec<TrackRow> =
        sqlx::query_as(select_tracks!("WHERE id = ?")).bind(id).fetch_all(&mut *conn).await?;
    let entries: Vec<EntryRow> = sqlx::query_as(select_entries!(
        "WHERE e.track_id = ? ORDER BY e.recorded_on, e.created_at"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(assemble(rows, entries).pop())
}

pub async fn insert_track(conn: &mut SqliteConnection, t: &ProgressionTrack) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO progression_tracks (id, profile_id, name, kind, target_level, notes, \
           created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&t.id)
    .bind(&t.profile_id)
    .bind(&t.name)
    .bind(t.kind.key())
    .bind(t.target_level.map(i64::from))
    .bind(&t.notes)
    .bind(&t.created_at)
    .bind(&t.updated_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update_track(
    conn: &mut SqliteConnection,
    id: &str,
    input: &TrackInput,
    updated_at: &str,
) -> AppResult<bool> {
    let result = sqlx::query(
        "UPDATE progression_tracks SET name = ?, kind = ?, target_level = ?, notes = ?, \
           updated_at = ? WHERE id = ?",
    )
    .bind(&input.name)
    .bind(input.kind.key())
    .bind(input.target_level.map(i64::from))
    .bind(&input.notes)
    .bind(updated_at)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(result.rows_affected() == 1)
}

pub async fn touch_track(conn: &mut SqliteConnection, id: &str, updated_at: &str) -> AppResult<()> {
    sqlx::query("UPDATE progression_tracks SET updated_at = ? WHERE id = ?")
        .bind(updated_at)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}

pub async fn delete_track(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let result =
        sqlx::query("DELETE FROM progression_tracks WHERE id = ?").bind(id).execute(conn).await?;
    Ok(result.rows_affected() == 1)
}

pub async fn insert_entry(conn: &mut SqliteConnection, e: &ProgressEntry) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO progression_entries (id, track_id, recorded_on, level, note, created_at) \
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(&e.id)
    .bind(&e.track_id)
    .bind(&e.recorded_on)
    .bind(i64::from(e.level))
    .bind(&e.note)
    .bind(&e.created_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn find_entry(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<ProgressEntry>> {
    let row: Option<EntryRow> =
        sqlx::query_as(select_entries!("WHERE e.id = ?")).bind(id).fetch_optional(conn).await?;
    Ok(row.map(Into::into))
}

pub async fn delete_entry(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let result =
        sqlx::query("DELETE FROM progression_entries WHERE id = ?").bind(id).execute(conn).await?;
    Ok(result.rows_affected() == 1)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM progression_tracks").execute(conn).await?;
    Ok(())
}
