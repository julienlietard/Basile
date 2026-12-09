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
    detail: &[Option<BankItem>],
    observed_at: &str,
) -> AppResult<()> {
    sqlx::query(
        "UPDATE game_character_state SET equipment = ?, equipment_detail = ?, \
         equipment_observed_at = ? WHERE profile_id = ?",
    )
    .bind(serde_json::to_string(items)?)
    .bind(serde_json::to_string(detail)?)
    .bind(observed_at)
    .bind(profile_id)
    .execute(conn)
    .await?;
    Ok(())
}

/// Last equipment seen (game order), what is known of each worn object, and when.
pub struct WornRow {
    pub items: Vec<Option<i64>>,
    /// Same length as `items` when known; empty for equipment stored before values were read.
    pub detail: Vec<Option<BankItem>>,
    pub observed_at: String,
}

pub async fn equipment(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Option<WornRow>> {
    let row: Option<(Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT equipment, equipment_detail, equipment_observed_at FROM game_character_state \
         WHERE profile_id = ?",
    )
    .bind(profile_id)
    .fetch_optional(conn)
    .await?;
    match row {
        Some((Some(items), detail, Some(observed_at))) => Ok(Some(WornRow {
            items: serde_json::from_str(&items)?,
            detail: detail.as_deref().map(serde_json::from_str).transpose()?.unwrap_or_default(),
            observed_at,
        })),
        _ => Ok(None),
    }
}

/// Where a bank tab is kept: the character's own banks or guild banks (never mixed).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vault {
    Personal,
    Guild,
}

macro_rules! upsert_tab {
    ($table:literal) => {
        concat!(
            "INSERT INTO ",
            $table,
            " (profile_id, zone_id, tab_index, tab_name, items, observed_at) ",
            "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (profile_id, zone_id, tab_index) DO UPDATE SET ",
            "tab_name = excluded.tab_name, items = excluded.items, observed_at = excluded.observed_at"
        )
    };
}

macro_rules! select_tabs {
    ($table:literal) => {
        concat!(
            "SELECT zone_id, tab_index, tab_name, items, observed_at FROM ",
            $table,
            " WHERE profile_id = ? ORDER BY zone_id, tab_index"
        )
    };
}

impl Vault {
    // Fixed table names, composed at compile time: nothing reaches the SQL from outside.
    const fn upsert_sql(self) -> &'static str {
        match self {
            Self::Personal => upsert_tab!("bank_tabs"),
            Self::Guild => upsert_tab!("guild_bank_tabs"),
        }
    }

    const fn select_sql(self) -> &'static str {
        match self {
            Self::Personal => select_tabs!("bank_tabs"),
            Self::Guild => select_tabs!("guild_bank_tabs"),
        }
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
    vault: Vault,
    tab: &BankTabRow,
) -> AppResult<()> {
    sqlx::query(vault.upsert_sql())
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

/// Every bank tab of a profile (own or guild), by zone then tab order.
pub async fn bank_tabs(
    conn: &mut SqliteConnection,
    profile_id: &str,
    vault: Vault,
) -> AppResult<Vec<BankTabRow>> {
    let rows: Vec<TabRow> =
        sqlx::query_as(vault.select_sql()).bind(profile_id).fetch_all(conn).await?;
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
