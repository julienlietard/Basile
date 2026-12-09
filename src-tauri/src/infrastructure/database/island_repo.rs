//! Islands (plots inline as JSON) and their harvest log.

use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::island::{Harvest, Island, IslandKind},
    error::AppResult,
};

#[derive(FromRow)]
struct IslandRow {
    id: String,
    profile_id: String,
    name: String,
    kind: String,
    level: Option<i64>,
    notes: Option<String>,
    plots: String,
    created_at: String,
    updated_at: String,
}

impl TryFrom<IslandRow> for Island {
    type Error = crate::error::AppError;

    fn try_from(r: IslandRow) -> AppResult<Self> {
        Ok(Self {
            plots: serde_json::from_str(&r.plots)?,
            kind: IslandKind::from_key(&r.kind),
            level: r.level.and_then(|l| u8::try_from(l).ok()),
            id: r.id,
            profile_id: r.profile_id,
            name: r.name,
            notes: r.notes,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
    }
}

macro_rules! island_columns {
    () => {
        "id, profile_id, name, kind, level, notes, plots, created_at, updated_at"
    };
}

pub async fn list_for_profile(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Vec<Island>> {
    let rows: Vec<IslandRow> = sqlx::query_as(concat!(
        "SELECT ",
        island_columns!(),
        " FROM islands WHERE profile_id = ? ORDER BY created_at"
    ))
    .bind(profile_id)
    .fetch_all(conn)
    .await?;
    rows.into_iter().map(Island::try_from).collect()
}

pub async fn list_all(conn: &mut SqliteConnection) -> AppResult<Vec<Island>> {
    let rows: Vec<IslandRow> =
        sqlx::query_as(concat!("SELECT ", island_columns!(), " FROM islands ORDER BY created_at"))
            .fetch_all(conn)
            .await?;
    rows.into_iter().map(Island::try_from).collect()
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<Island>> {
    let row: Option<IslandRow> =
        sqlx::query_as(concat!("SELECT ", island_columns!(), " FROM islands WHERE id = ?"))
            .bind(id)
            .fetch_optional(conn)
            .await?;
    row.map(Island::try_from).transpose()
}

/// Inserts or replaces an island as a whole (plots included).
pub async fn save(conn: &mut SqliteConnection, i: &Island) -> AppResult<()> {
    sqlx::query(concat!(
        "INSERT INTO islands (",
        island_columns!(),
        ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, ",
        "kind = excluded.kind, level = excluded.level, notes = excluded.notes, ",
        "plots = excluded.plots, updated_at = excluded.updated_at"
    ))
    .bind(&i.id)
    .bind(&i.profile_id)
    .bind(&i.name)
    .bind(i.kind.key())
    .bind(i.level.map(i64::from))
    .bind(&i.notes)
    .bind(serde_json::to_string(&i.plots)?)
    .bind(&i.created_at)
    .bind(&i.updated_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn delete(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let r = sqlx::query("DELETE FROM islands WHERE id = ?").bind(id).execute(conn).await?;
    Ok(r.rows_affected() == 1)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM islands").execute(conn).await?;
    Ok(())
}

#[derive(FromRow)]
struct HarvestRow {
    id: String,
    island_id: String,
    plot_id: Option<String>,
    harvested_on: String,
    item_id: String,
    quantity: i64,
    created_at: String,
}

impl From<HarvestRow> for Harvest {
    fn from(r: HarvestRow) -> Self {
        Self {
            id: r.id,
            island_id: r.island_id,
            plot_id: r.plot_id,
            harvested_on: r.harvested_on,
            item_id: r.item_id,
            quantity: r.quantity,
            created_at: r.created_at,
        }
    }
}

macro_rules! harvest_columns {
    () => {
        "id, island_id, plot_id, harvested_on, item_id, quantity, created_at"
    };
}

/// Harvests of an island, most recent first.
pub async fn harvests(
    conn: &mut SqliteConnection,
    island_id: &str,
    limit: i64,
) -> AppResult<Vec<Harvest>> {
    let rows: Vec<HarvestRow> = sqlx::query_as(concat!(
        "SELECT ",
        harvest_columns!(),
        " FROM island_harvests WHERE island_id = ? ORDER BY harvested_on DESC, created_at DESC LIMIT ?"
    ))
    .bind(island_id)
    .bind(limit)
    .fetch_all(conn)
    .await?;
    Ok(rows.into_iter().map(Harvest::from).collect())
}

pub async fn all_harvests(conn: &mut SqliteConnection) -> AppResult<Vec<Harvest>> {
    let rows: Vec<HarvestRow> = sqlx::query_as(concat!(
        "SELECT ",
        harvest_columns!(),
        " FROM island_harvests ORDER BY harvested_on, created_at"
    ))
    .fetch_all(conn)
    .await?;
    Ok(rows.into_iter().map(Harvest::from).collect())
}

pub async fn insert_harvest(conn: &mut SqliteConnection, h: &Harvest) -> AppResult<()> {
    sqlx::query(concat!(
        "INSERT INTO island_harvests (",
        harvest_columns!(),
        ") VALUES (?, ?, ?, ?, ?, ?, ?)"
    ))
    .bind(&h.id)
    .bind(&h.island_id)
    .bind(&h.plot_id)
    .bind(&h.harvested_on)
    .bind(&h.item_id)
    .bind(h.quantity)
    .bind(&h.created_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn delete_harvest(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let r = sqlx::query("DELETE FROM island_harvests WHERE id = ?").bind(id).execute(conn).await?;
    Ok(r.rows_affected() == 1)
}

/// Harvests keep their quantities when their plot is removed: they just lose the link.
pub async fn unlink_removed_plots(
    conn: &mut SqliteConnection,
    island_id: &str,
    kept: &[String],
) -> AppResult<()> {
    for h in harvests(conn, island_id, i64::MAX).await? {
        if let Some(plot) = &h.plot_id
            && !kept.contains(plot)
        {
            sqlx::query("UPDATE island_harvests SET plot_id = NULL WHERE id = ?")
                .bind(&h.id)
                .execute(&mut *conn)
                .await?;
        }
    }
    Ok(())
}
