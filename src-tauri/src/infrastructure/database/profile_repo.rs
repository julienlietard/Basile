use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::profile::{Profile, ProfileInput, Region},
    error::AppResult,
};

#[derive(FromRow)]
struct ProfileRow {
    id: String,
    character_name: String,
    region: String,
    external_character_id: Option<String>,
    guild_name: Option<String>,
    notes: Option<String>,
    data_origin: String,
    created_at: String,
    updated_at: String,
}

impl TryFrom<ProfileRow> for Profile {
    type Error = crate::error::AppError;

    fn try_from(row: ProfileRow) -> AppResult<Self> {
        Ok(Profile {
            id: row.id,
            character_name: row.character_name,
            region: Region::parse(&row.region)?,
            external_character_id: row.external_character_id,
            guild_name: row.guild_name,
            notes: row.notes,
            data_origin: row.data_origin,
            created_at: row.created_at,
            updated_at: row.updated_at,
        })
    }
}

/// Builds a static `SELECT` over profiles followed by the given clause.
macro_rules! select_profiles {
    ($clause:literal) => {
        concat!(
            "SELECT id, character_name, region, external_character_id, guild_name, notes, ",
            "data_origin, created_at, updated_at FROM player_profiles ",
            $clause
        )
    };
}

pub async fn list(conn: &mut SqliteConnection) -> AppResult<Vec<Profile>> {
    let rows: Vec<ProfileRow> =
        sqlx::query_as(select_profiles!("ORDER BY character_name COLLATE NOCASE, created_at"))
            .fetch_all(conn)
            .await?;
    rows.into_iter().map(Profile::try_from).collect()
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<Profile>> {
    let row: Option<ProfileRow> =
        sqlx::query_as(select_profiles!("WHERE id = ?")).bind(id).fetch_optional(conn).await?;
    row.map(Profile::try_from).transpose()
}

pub async fn first_id(conn: &mut SqliteConnection) -> AppResult<Option<String>> {
    Ok(sqlx::query_scalar(
        "SELECT id FROM player_profiles ORDER BY character_name COLLATE NOCASE, created_at LIMIT 1",
    )
    .fetch_optional(conn)
    .await?)
}

pub async fn insert(conn: &mut SqliteConnection, profile: &Profile) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO player_profiles (id, character_name, region, external_character_id, \
         guild_name, notes, data_origin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&profile.id)
    .bind(&profile.character_name)
    .bind(profile.region.as_str())
    .bind(&profile.external_character_id)
    .bind(&profile.guild_name)
    .bind(&profile.notes)
    .bind(&profile.data_origin)
    .bind(&profile.created_at)
    .bind(&profile.updated_at)
    .execute(conn)
    .await?;
    Ok(())
}

/// Returns `false` when no row matched.
pub async fn update(
    conn: &mut SqliteConnection,
    id: &str,
    input: &ProfileInput,
    updated_at: &str,
) -> AppResult<bool> {
    let result = sqlx::query(
        "UPDATE player_profiles SET character_name = ?, region = ?, external_character_id = ?, \
         guild_name = ?, notes = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&input.character_name)
    .bind(input.region.as_str())
    .bind(&input.external_character_id)
    .bind(&input.guild_name)
    .bind(&input.notes)
    .bind(updated_at)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(result.rows_affected() > 0)
}

pub async fn delete(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let result =
        sqlx::query("DELETE FROM player_profiles WHERE id = ?").bind(id).execute(conn).await?;
    Ok(result.rows_affected() > 0)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM player_profiles").execute(conn).await?;
    Ok(())
}

/// Records the official character behind a profile (id and guild from the publisher).
pub async fn link_game_character(
    conn: &mut SqliteConnection,
    id: &str,
    game_id: &str,
    guild_name: Option<&str>,
    provider: &str,
    updated_at: &str,
) -> AppResult<bool> {
    let result = sqlx::query(
        "UPDATE player_profiles SET external_character_id = ?, guild_name = ?, data_origin = ?, \
         updated_at = ? WHERE id = ?",
    )
    .bind(game_id)
    .bind(guild_name)
    .bind(provider)
    .bind(updated_at)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(result.rows_affected() > 0)
}
