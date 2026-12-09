//! Play sessions read from the game (see `game_capture_service`).

use sqlx::{FromRow, SqliteConnection};

use crate::{domain::game::BankItem, error::AppResult};

#[derive(Debug, Clone, PartialEq)]
pub struct SessionRow {
    pub id: String,
    pub started_at: String,
    pub last_activity_at: String,
    pub fame_start: Option<i64>,
    pub fame_end: Option<i64>,
    pub silver_start: i64,
    pub silver_end: i64,
    pub silver_looted: i64,
    pub loot: Vec<BankItem>,
}

#[derive(FromRow)]
struct Row {
    id: String,
    started_at: String,
    last_activity_at: String,
    fame_start: Option<i64>,
    fame_end: Option<i64>,
    silver_start: i64,
    silver_end: i64,
    silver_looted: i64,
    loot: String,
}

impl TryFrom<Row> for SessionRow {
    type Error = crate::error::AppError;

    fn try_from(r: Row) -> AppResult<Self> {
        Ok(Self {
            loot: serde_json::from_str(&r.loot)?,
            id: r.id,
            started_at: r.started_at,
            last_activity_at: r.last_activity_at,
            fame_start: r.fame_start,
            fame_end: r.fame_end,
            silver_start: r.silver_start,
            silver_end: r.silver_end,
            silver_looted: r.silver_looted,
        })
    }
}

macro_rules! columns {
    () => {
        "id, started_at, last_activity_at, fame_start, fame_end, silver_start, silver_end, \
         silver_looted, loot"
    };
}

/// The most recent session of a profile, if any.
pub async fn latest(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Option<SessionRow>> {
    let row: Option<Row> = sqlx::query_as(concat!(
        "SELECT ",
        columns!(),
        " FROM game_sessions WHERE profile_id = ? ORDER BY started_at DESC LIMIT 1"
    ))
    .bind(profile_id)
    .fetch_optional(conn)
    .await?;
    row.map(SessionRow::try_from).transpose()
}

/// Sessions of a profile, most recent first.
pub async fn list(
    conn: &mut SqliteConnection,
    profile_id: &str,
    limit: i64,
) -> AppResult<Vec<SessionRow>> {
    let rows: Vec<Row> = sqlx::query_as(concat!(
        "SELECT ",
        columns!(),
        " FROM game_sessions WHERE profile_id = ? ORDER BY started_at DESC LIMIT ?"
    ))
    .bind(profile_id)
    .bind(limit)
    .fetch_all(conn)
    .await?;
    rows.into_iter().map(SessionRow::try_from).collect()
}

pub async fn insert(
    conn: &mut SqliteConnection,
    profile_id: &str,
    s: &SessionRow,
) -> AppResult<()> {
    sqlx::query(concat!(
        "INSERT INTO game_sessions (profile_id, ",
        columns!(),
        ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ))
    .bind(profile_id)
    .bind(&s.id)
    .bind(&s.started_at)
    .bind(&s.last_activity_at)
    .bind(s.fame_start)
    .bind(s.fame_end)
    .bind(s.silver_start)
    .bind(s.silver_end)
    .bind(s.silver_looted)
    .bind(serde_json::to_string(&s.loot)?)
    .execute(conn)
    .await?;
    Ok(())
}

/// Writes back everything that moves during a session.
pub async fn update(conn: &mut SqliteConnection, s: &SessionRow) -> AppResult<()> {
    sqlx::query(
        "UPDATE game_sessions SET last_activity_at = ?, fame_start = ?, fame_end = ?, \
         silver_end = ?, silver_looted = ?, loot = ? WHERE id = ?",
    )
    .bind(&s.last_activity_at)
    .bind(s.fame_start)
    .bind(s.fame_end)
    .bind(s.silver_end)
    .bind(s.silver_looted)
    .bind(serde_json::to_string(&s.loot)?)
    .bind(&s.id)
    .execute(conn)
    .await?;
    Ok(())
}
