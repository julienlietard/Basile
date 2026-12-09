//! World reference (replaced on import) and favourite zones (user data).

use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::world::{LinkKind, MapLink, MapZone, WorldData, ZoneFavorite, ZonePvp, ZoneRegion},
    error::AppResult,
};

pub async fn replace(conn: &mut SqliteConnection, data: &WorldData) -> AppResult<()> {
    sqlx::query("DELETE FROM world_map_links").execute(&mut *conn).await?;
    sqlx::query("DELETE FROM world_map_zones").execute(&mut *conn).await?;
    for z in &data.zones {
        sqlx::query(
            "INSERT INTO world_map_zones (zone_id, name, pvp, region, tier, biome, x, y, dungeons) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&z.zone_id)
        .bind(&z.name)
        .bind(z.pvp.key())
        .bind(z.region.key())
        .bind(z.tier.map(i64::from))
        .bind(&z.biome)
        .bind(z.x)
        .bind(z.y)
        .bind(z.dungeons)
        .execute(&mut *conn)
        .await?;
    }
    for l in &data.links {
        sqlx::query("INSERT OR IGNORE INTO world_map_links (a, b, kind) VALUES (?, ?, ?)")
            .bind(&l.a)
            .bind(&l.b)
            .bind(l.kind.key())
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

#[derive(FromRow)]
struct ZoneRow {
    zone_id: String,
    name: String,
    pvp: String,
    region: String,
    tier: Option<i64>,
    biome: Option<String>,
    x: f64,
    y: f64,
    dungeons: i64,
}

#[derive(FromRow)]
struct LinkRow {
    a: String,
    b: String,
    kind: String,
}

pub async fn load(conn: &mut SqliteConnection) -> AppResult<WorldData> {
    let zones: Vec<ZoneRow> = sqlx::query_as(
        "SELECT zone_id, name, pvp, region, tier, biome, x, y, dungeons FROM world_map_zones \
         ORDER BY name, zone_id",
    )
    .fetch_all(&mut *conn)
    .await?;
    let links: Vec<LinkRow> =
        sqlx::query_as("SELECT a, b, kind FROM world_map_links ORDER BY a, b")
            .fetch_all(conn)
            .await?;
    Ok(WorldData {
        zones: zones
            .into_iter()
            .filter_map(|r| {
                Some(MapZone {
                    pvp: ZonePvp::parse(&r.pvp)?,
                    region: ZoneRegion::parse(&r.region)?,
                    tier: r.tier.and_then(|t| u8::try_from(t).ok()),
                    zone_id: r.zone_id,
                    name: r.name,
                    biome: r.biome,
                    x: r.x,
                    y: r.y,
                    dungeons: r.dungeons,
                })
            })
            .collect(),
        links: links
            .into_iter()
            .filter_map(|r| Some(MapLink { kind: LinkKind::parse(&r.kind)?, a: r.a, b: r.b }))
            .collect(),
    })
}

#[derive(FromRow)]
struct FavoriteRow {
    zone_id: String,
    note: String,
    created_at: String,
}

pub async fn favorites(conn: &mut SqliteConnection) -> AppResult<Vec<ZoneFavorite>> {
    let rows: Vec<FavoriteRow> = sqlx::query_as(
        "SELECT zone_id, note, created_at FROM world_favorites ORDER BY created_at, zone_id",
    )
    .fetch_all(conn)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| ZoneFavorite { zone_id: r.zone_id, note: r.note, created_at: r.created_at })
        .collect())
}

/// Adds a favourite or changes its note (the creation date is kept).
pub async fn upsert_favorite(conn: &mut SqliteConnection, fav: &ZoneFavorite) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO world_favorites (zone_id, note, created_at) VALUES (?, ?, ?) \
         ON CONFLICT (zone_id) DO UPDATE SET note = excluded.note",
    )
    .bind(&fav.zone_id)
    .bind(&fav.note)
    .bind(&fav.created_at)
    .execute(conn)
    .await?;
    Ok(())
}

/// `true` when something was removed.
pub async fn delete_favorite(conn: &mut SqliteConnection, zone_id: &str) -> AppResult<bool> {
    Ok(sqlx::query("DELETE FROM world_favorites WHERE zone_id = ?")
        .bind(zone_id)
        .execute(conn)
        .await?
        .rows_affected()
        > 0)
}

pub async fn clear_favorites(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM world_favorites").execute(conn).await?;
    Ok(())
}
