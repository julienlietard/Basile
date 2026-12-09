//! Meta builds: killboard statistics and community guides.

use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::{
        meta::{
            GuideKind, GuideSlot, KillEvent, KillLoadout, MetaGuide, SizeBucket, base_item, tier_of,
        },
        profile::Region,
    },
    error::AppResult,
};

/// Stores a kill and its loadouts; `false` when it was already known (nothing written).
pub async fn insert_kill(
    conn: &mut SqliteConnection,
    region: Region,
    event: &KillEvent,
) -> AppResult<bool> {
    let inserted = sqlx::query(
        "INSERT OR IGNORE INTO meta_kill_events (region, event_id, occurred_at, participants) \
         VALUES (?, ?, ?, ?)",
    )
    .bind(region.as_str())
    .bind(event.event_id)
    .bind(&event.occurred_at)
    .bind(event.participants)
    .execute(&mut *conn)
    .await?
    .rows_affected();
    if inserted == 0 {
        return Ok(false);
    }
    let size = SizeBucket::of(event.participants);
    for winner in &event.winners {
        insert_loadout(&mut *conn, region, event, size, true, winner).await?;
    }
    insert_loadout(&mut *conn, region, event, size, false, &event.victim).await?;
    Ok(true)
}

async fn insert_loadout(
    conn: &mut SqliteConnection,
    region: Region,
    event: &KillEvent,
    size: SizeBucket,
    won: bool,
    loadout: &KillLoadout,
) -> AppResult<()> {
    let (Some(signature), Some(main)) = (loadout.signature(), loadout.main_hand.as_deref()) else {
        return Ok(());
    };
    sqlx::query(
        "INSERT INTO meta_loadouts (region, event_id, occurred_at, size_bucket, won, weapon, \
           signature, tier, item_power, mount, potion, food) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(region.as_str())
    .bind(event.event_id)
    .bind(&event.occurred_at)
    .bind(size.key())
    .bind(won)
    .bind(base_item(main))
    .bind(signature)
    .bind(tier_of(main).map(i64::from))
    .bind(loadout.item_power)
    .bind(&loadout.mount)
    .bind(&loadout.potion)
    .bind(&loadout.food)
    .execute(conn)
    .await?;
    Ok(())
}

/// Forgets kills older than `before` (every server).
pub async fn purge(conn: &mut SqliteConnection, before: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM meta_loadouts WHERE occurred_at < ?")
        .bind(before)
        .execute(&mut *conn)
        .await?;
    sqlx::query("DELETE FROM meta_kill_events WHERE occurred_at < ?")
        .bind(before)
        .execute(conn)
        .await?;
    Ok(())
}

#[derive(Debug, FromRow)]
pub struct KillSpan {
    pub kills: i64,
    pub oldest: Option<String>,
    pub newest: Option<String>,
}

pub async fn span(conn: &mut SqliteConnection, region: Region, since: &str) -> AppResult<KillSpan> {
    Ok(sqlx::query_as(
        "SELECT COUNT(*) AS kills, MIN(occurred_at) AS oldest, MAX(occurred_at) AS newest \
         FROM meta_kill_events WHERE region = ? AND occurred_at >= ?",
    )
    .bind(region.as_str())
    .bind(since)
    .fetch_one(conn)
    .await?)
}

/// Statistics of one worn set over a period.
#[derive(Debug, Clone, FromRow)]
pub struct SignatureStat {
    pub signature: String,
    pub weapon: String,
    pub wins: i64,
    pub games: i64,
    pub item_power: Option<f64>,
    pub tier: Option<f64>,
    pub last_seen: String,
}

pub async fn signature_stats(
    conn: &mut SqliteConnection,
    region: Region,
    since: &str,
    size: Option<SizeBucket>,
) -> AppResult<Vec<SignatureStat>> {
    let size = size.map(SizeBucket::key);
    Ok(sqlx::query_as(
        "SELECT signature, MIN(weapon) AS weapon, SUM(won) AS wins, COUNT(*) AS games, \
           AVG(item_power) AS item_power, AVG(tier) AS tier, MAX(occurred_at) AS last_seen \
         FROM meta_loadouts \
         WHERE region = ? AND occurred_at >= ? AND (? IS NULL OR size_bucket = ?) \
         GROUP BY signature",
    )
    .bind(region.as_str())
    .bind(since)
    .bind(size)
    .bind(size)
    .fetch_all(conn)
    .await?)
}

/// What the detail query looks at: one worn set, or every set of one weapon.
#[derive(Debug, Clone, Copy)]
pub enum Scope<'a> {
    Signature(&'a str),
    Weapon(&'a str),
}

impl Scope<'_> {
    /// `(signature, weapon)` parameters: the unused one matches nothing (never empty in rows).
    fn binds(&self) -> (&str, &str) {
        match *self {
            Scope::Signature(s) => (s, ""),
            Scope::Weapon(w) => ("", w),
        }
    }
}

#[derive(Debug, FromRow)]
pub struct SizeRow {
    pub size_bucket: String,
    pub wins: i64,
    pub games: i64,
}

pub async fn size_stats(
    conn: &mut SqliteConnection,
    region: Region,
    since: &str,
    scope: Scope<'_>,
) -> AppResult<Vec<SizeRow>> {
    let (signature, weapon) = scope.binds();
    Ok(sqlx::query_as(
        "SELECT size_bucket, SUM(won) AS wins, COUNT(*) AS games FROM meta_loadouts \
         WHERE region = ? AND occurred_at >= ? AND (signature = ? OR weapon = ?) \
         GROUP BY size_bucket",
    )
    .bind(region.as_str())
    .bind(since)
    .bind(signature)
    .bind(weapon)
    .fetch_all(conn)
    .await?)
}

/// Most used consumable or mount of a scope: the column is fixed at compile time.
macro_rules! top_sql {
    ($column:literal) => {
        concat!(
            "SELECT ",
            $column,
            " AS item_id, COUNT(*) AS count FROM meta_loadouts \
             WHERE region = ? AND occurred_at >= ? AND (signature = ? OR weapon = ?) \
               AND (? IS NULL OR size_bucket = ?) AND ",
            $column,
            " IS NOT NULL GROUP BY ",
            $column,
            " ORDER BY count DESC, item_id LIMIT 3"
        )
    };
}

#[derive(Debug, Clone, Copy)]
pub enum Consumable {
    Food,
    Potion,
    Mount,
}

pub async fn top_choices(
    conn: &mut SqliteConnection,
    region: Region,
    since: &str,
    size: Option<SizeBucket>,
    scope: Scope<'_>,
    what: Consumable,
) -> AppResult<Vec<(String, i64)>> {
    let sql = match what {
        Consumable::Food => top_sql!("food"),
        Consumable::Potion => top_sql!("potion"),
        Consumable::Mount => top_sql!("mount"),
    };
    let (signature, weapon) = scope.binds();
    let size = size.map(SizeBucket::key);
    Ok(sqlx::query_as(sql)
        .bind(region.as_str())
        .bind(since)
        .bind(signature)
        .bind(weapon)
        .bind(size)
        .bind(size)
        .fetch_all(conn)
        .await?)
}

// ----- Guides -----

pub async fn replace_guides(
    conn: &mut SqliteConnection,
    guides: &[MetaGuide],
    fetched_at: &str,
) -> AppResult<()> {
    sqlx::query("DELETE FROM meta_guides").execute(&mut *conn).await?;
    for g in guides {
        let slots = serde_json::to_string(&g.slots)?;
        sqlx::query(
            "INSERT OR REPLACE INTO meta_guides \
               (page_id, title, url, kind, activities, roles, slots, updated_at, fetched_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(g.page_id)
        .bind(&g.title)
        .bind(&g.url)
        .bind(g.kind.key())
        .bind(g.activities.join(","))
        .bind(g.roles.join(","))
        .bind(slots)
        .bind(&g.updated_at)
        .bind(fetched_at)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

#[derive(FromRow)]
struct GuideRow {
    page_id: i64,
    title: String,
    url: String,
    kind: String,
    activities: String,
    roles: String,
    slots: String,
    updated_at: String,
}

fn split(list: &str) -> Vec<String> {
    list.split(',').filter(|s| !s.is_empty()).map(str::to_owned).collect()
}

/// Every stored guide, most recently edited first.
pub async fn guides(conn: &mut SqliteConnection) -> AppResult<Vec<MetaGuide>> {
    let rows: Vec<GuideRow> = sqlx::query_as(
        "SELECT page_id, title, url, kind, activities, roles, slots, updated_at \
         FROM meta_guides ORDER BY updated_at DESC, title",
    )
    .fetch_all(conn)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|r| {
            let slots: Vec<GuideSlot> = serde_json::from_str(&r.slots).ok()?;
            Some(MetaGuide {
                page_id: r.page_id,
                title: r.title,
                url: r.url,
                kind: GuideKind::parse(&r.kind)?,
                activities: split(&r.activities),
                roles: split(&r.roles),
                slots,
                updated_at: r.updated_at,
            })
        })
        .collect())
}

pub async fn guides_fetched_at(conn: &mut SqliteConnection) -> AppResult<Option<String>> {
    Ok(sqlx::query_scalar("SELECT MAX(fetched_at) FROM meta_guides").fetch_one(conn).await?)
}
