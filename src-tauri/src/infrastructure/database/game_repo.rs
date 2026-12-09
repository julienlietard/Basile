use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::game::{BankItem, CharacterGameState},
    error::AppResult,
};

pub async fn upsert_character(
    conn: &mut SqliteConnection,
    profile_id: &str,
    state: &CharacterGameState,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO game_character_state (profile_id, silver, gold, fame, vitals, observed_at) \
         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (profile_id) DO UPDATE SET silver = excluded.silver, \
           gold = COALESCE(excluded.gold, gold), fame = COALESCE(excluded.fame, fame), \
           vitals = COALESCE(excluded.vitals, vitals), observed_at = excluded.observed_at",
    )
    .bind(profile_id)
    .bind(state.silver)
    .bind(state.gold)
    .bind(state.fame)
    .bind(state.vitals.map(|v| serde_json::to_string(&v)).transpose()?)
    .bind(&state.observed_at)
    .execute(conn)
    .await?;
    Ok(())
}

#[derive(FromRow)]
struct CharacterRow {
    silver: i64,
    gold: Option<i64>,
    fame: Option<i64>,
    vitals: Option<String>,
    observed_at: String,
}

pub async fn character(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Option<CharacterGameState>> {
    let row: Option<CharacterRow> = sqlx::query_as(
        "SELECT silver, gold, fame, vitals, observed_at FROM game_character_state \
         WHERE profile_id = ?",
    )
    .bind(profile_id)
    .fetch_optional(conn)
    .await?;
    let Some(r) = row else { return Ok(None) };
    Ok(Some(CharacterGameState {
        silver: r.silver,
        gold: r.gold,
        fame: r.fame,
        vitals: r.vitals.as_deref().map(serde_json::from_str).transpose()?,
        observed_at: r.observed_at,
    }))
}

/// Stores what the character wears; the character's row exists (written at the same join).
pub async fn set_equipment(
    conn: &mut SqliteConnection,
    profile_id: &str,
    items: &[Option<i64>],
    observed_at: &str,
) -> AppResult<()> {
    sqlx::query(
        "UPDATE game_character_state SET equipment = ?, equipment_observed_at = ? \
         WHERE profile_id = ?",
    )
    .bind(serde_json::to_string(items)?)
    .bind(observed_at)
    .bind(profile_id)
    .execute(conn)
    .await?;
    Ok(())
}

/// Last equipment seen (game order) and when.
pub async fn equipment(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Option<(Vec<Option<i64>>, String)>> {
    let row: Option<(Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT equipment, equipment_observed_at FROM game_character_state WHERE profile_id = ?",
    )
    .bind(profile_id)
    .fetch_optional(conn)
    .await?;
    match row {
        Some((Some(items), Some(at))) => Ok(Some((serde_json::from_str(&items)?, at))),
        _ => Ok(None),
    }
}

pub struct BankTabRow {
    pub zone_id: String,
    pub tab_index: u32,
    pub tab_name: Option<String>,
    pub items: Vec<BankItem>,
    pub observed_at: String,
}

pub async fn upsert_bank_tab(
    conn: &mut SqliteConnection,
    profile_id: &str,
    tab: &BankTabRow,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO bank_tabs (profile_id, zone_id, tab_index, tab_name, items, observed_at) \
         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (profile_id, zone_id, tab_index) DO UPDATE SET \
           tab_name = excluded.tab_name, items = excluded.items, observed_at = excluded.observed_at",
    )
    .bind(profile_id)
    .bind(&tab.zone_id)
    .bind(i64::from(tab.tab_index))
    .bind(&tab.tab_name)
    .bind(serde_json::to_string(&tab.items)?)
    .bind(&tab.observed_at)
    .execute(conn)
    .await?;
    Ok(())
}

#[derive(FromRow)]
struct TabRow {
    zone_id: String,
    tab_index: i64,
    tab_name: Option<String>,
    items: String,
    observed_at: String,
}

/// Every bank tab of a profile, by zone then tab order.
pub async fn bank_tabs(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Vec<BankTabRow>> {
    let rows: Vec<TabRow> = sqlx::query_as(
        "SELECT zone_id, tab_index, tab_name, items, observed_at FROM bank_tabs \
         WHERE profile_id = ? ORDER BY zone_id, tab_index",
    )
    .bind(profile_id)
    .fetch_all(conn)
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(BankTabRow {
                items: serde_json::from_str(&r.items)?,
                zone_id: r.zone_id,
                tab_index: u32::try_from(r.tab_index).unwrap_or(0),
                tab_name: r.tab_name,
                observed_at: r.observed_at,
            })
        })
        .collect()
}
