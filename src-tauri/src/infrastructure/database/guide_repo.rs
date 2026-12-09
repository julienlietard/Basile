//! Personal activity guides (lists kept inline as JSON arrays).

use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::guide::{Activity, Guide},
    error::AppResult,
};

#[derive(FromRow)]
struct GuideRow {
    id: String,
    title: String,
    activity: String,
    summary: Option<String>,
    body: Option<String>,
    checklist: String,
    tags: String,
    build_ids: String,
    zone_ids: String,
    source: Option<String>,
    verified_on: Option<String>,
    favorite: i64,
    created_at: String,
    updated_at: String,
}

impl TryFrom<GuideRow> for Guide {
    type Error = crate::error::AppError;

    fn try_from(r: GuideRow) -> AppResult<Self> {
        Ok(Self {
            activity: Activity::from_key(&r.activity),
            checklist: serde_json::from_str(&r.checklist)?,
            tags: serde_json::from_str(&r.tags)?,
            build_ids: serde_json::from_str(&r.build_ids)?,
            zone_ids: serde_json::from_str(&r.zone_ids)?,
            favorite: r.favorite != 0,
            id: r.id,
            title: r.title,
            summary: r.summary,
            body: r.body,
            source: r.source,
            verified_on: r.verified_on,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
    }
}

macro_rules! guide_columns {
    () => {
        "id, title, activity, summary, body, checklist, tags, build_ids, zone_ids, source, \
         verified_on, favorite, created_at, updated_at"
    };
}

/// Favourites first, then most recently updated.
pub async fn list(conn: &mut SqliteConnection) -> AppResult<Vec<Guide>> {
    let rows: Vec<GuideRow> = sqlx::query_as(concat!(
        "SELECT ",
        guide_columns!(),
        " FROM activity_guides ORDER BY favorite DESC, updated_at DESC, title"
    ))
    .fetch_all(conn)
    .await?;
    rows.into_iter().map(Guide::try_from).collect()
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<Guide>> {
    let row: Option<GuideRow> =
        sqlx::query_as(concat!("SELECT ", guide_columns!(), " FROM activity_guides WHERE id = ?"))
            .bind(id)
            .fetch_optional(conn)
            .await?;
    row.map(Guide::try_from).transpose()
}

/// Inserts or replaces a guide as a whole.
pub async fn save(conn: &mut SqliteConnection, g: &Guide) -> AppResult<()> {
    sqlx::query(concat!(
        "INSERT INTO activity_guides (",
        guide_columns!(),
        ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET ",
        "title = excluded.title, activity = excluded.activity, summary = excluded.summary, ",
        "body = excluded.body, checklist = excluded.checklist, tags = excluded.tags, ",
        "build_ids = excluded.build_ids, zone_ids = excluded.zone_ids, source = excluded.source, ",
        "verified_on = excluded.verified_on, favorite = excluded.favorite, ",
        "updated_at = excluded.updated_at"
    ))
    .bind(&g.id)
    .bind(&g.title)
    .bind(g.activity.key())
    .bind(&g.summary)
    .bind(&g.body)
    .bind(serde_json::to_string(&g.checklist)?)
    .bind(serde_json::to_string(&g.tags)?)
    .bind(serde_json::to_string(&g.build_ids)?)
    .bind(serde_json::to_string(&g.zone_ids)?)
    .bind(&g.source)
    .bind(&g.verified_on)
    .bind(i64::from(g.favorite))
    .bind(&g.created_at)
    .bind(&g.updated_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn delete(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let r = sqlx::query("DELETE FROM activity_guides WHERE id = ?").bind(id).execute(conn).await?;
    Ok(r.rows_affected() == 1)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM activity_guides").execute(conn).await?;
    Ok(())
}
