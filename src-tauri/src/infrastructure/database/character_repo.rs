use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::character::{CharacterSnapshot, CharacterStats},
    error::AppResult,
};

#[derive(FromRow)]
struct SnapshotRow {
    id: String,
    profile_id: String,
    game_id: String,
    provider: String,
    guild_name: Option<String>,
    alliance_name: Option<String>,
    stats: String,
    source_time: Option<String>,
    retrieved_at: String,
}

impl SnapshotRow {
    fn into_snapshot(self) -> AppResult<CharacterSnapshot> {
        Ok(CharacterSnapshot {
            stats: serde_json::from_str::<CharacterStats>(&self.stats)?,
            id: self.id,
            profile_id: self.profile_id,
            game_id: self.game_id,
            provider: self.provider,
            guild_name: self.guild_name,
            alliance_name: self.alliance_name,
            source_time: self.source_time,
            retrieved_at: self.retrieved_at,
        })
    }
}

/// Oldest first.
pub async fn list_for_profile(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Vec<CharacterSnapshot>> {
    let rows: Vec<SnapshotRow> = sqlx::query_as(
        "SELECT id, profile_id, game_id, provider, guild_name, alliance_name, stats, source_time, \
           retrieved_at FROM character_snapshots WHERE profile_id = ? ORDER BY retrieved_at, rowid",
    )
    .bind(profile_id)
    .fetch_all(conn)
    .await?;
    rows.into_iter().map(SnapshotRow::into_snapshot).collect()
}

pub async fn insert(conn: &mut SqliteConnection, s: &CharacterSnapshot) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO character_snapshots (id, profile_id, game_id, provider, guild_name, \
           alliance_name, stats, source_time, retrieved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&s.id)
    .bind(&s.profile_id)
    .bind(&s.game_id)
    .bind(&s.provider)
    .bind(&s.guild_name)
    .bind(&s.alliance_name)
    .bind(serde_json::to_string(&s.stats)?)
    .bind(&s.source_time)
    .bind(&s.retrieved_at)
    .execute(conn)
    .await?;
    Ok(())
}

/// Same data seen again: only the retrieval time moves.
pub async fn touch(conn: &mut SqliteConnection, id: &str, retrieved_at: &str) -> AppResult<()> {
    sqlx::query("UPDATE character_snapshots SET retrieved_at = ? WHERE id = ?")
        .bind(retrieved_at)
        .bind(id)
        .execute(conn)
        .await?;
    Ok(())
}
