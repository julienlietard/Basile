use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::{
        market::{
            HistoryPoint, HistorySeries, MarketLocation, MarketPrice, PriceObservation, TimeScale,
        },
        profile::Region,
    },
    error::AppResult,
};

#[derive(FromRow)]
struct PriceRow {
    location: String,
    quality: i64,
    sell_price_min: Option<i64>,
    sell_price_min_at: Option<String>,
    sell_price_max: Option<i64>,
    sell_price_max_at: Option<String>,
    buy_price_min: Option<i64>,
    buy_price_min_at: Option<String>,
    buy_price_max: Option<i64>,
    buy_price_max_at: Option<String>,
    provider: String,
    retrieved_at: String,
}

/// Inserts or replaces the given lines. Lines absent from `prices` are left untouched,
/// so a partial answer never erases what was known for other locations.
pub async fn upsert_prices(
    conn: &mut SqliteConnection,
    region: Region,
    item_id: &str,
    prices: &[PriceObservation],
    provider: &str,
    retrieved_at: &str,
) -> AppResult<()> {
    for p in prices {
        sqlx::query(
            "INSERT INTO market_prices (region, item_id, location, quality, \
               sell_price_min, sell_price_min_at, sell_price_max, sell_price_max_at, \
               buy_price_min, buy_price_min_at, buy_price_max, buy_price_max_at, \
               provider, retrieved_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON CONFLICT (region, item_id, location, quality) DO UPDATE SET \
               sell_price_min = excluded.sell_price_min, sell_price_min_at = excluded.sell_price_min_at, \
               sell_price_max = excluded.sell_price_max, sell_price_max_at = excluded.sell_price_max_at, \
               buy_price_min = excluded.buy_price_min, buy_price_min_at = excluded.buy_price_min_at, \
               buy_price_max = excluded.buy_price_max, buy_price_max_at = excluded.buy_price_max_at, \
               provider = excluded.provider, retrieved_at = excluded.retrieved_at",
        )
        .bind(region.as_str())
        .bind(item_id)
        .bind(p.location.key())
        .bind(i64::from(p.quality))
        .bind(p.sell_price_min)
        .bind(&p.sell_price_min_at)
        .bind(p.sell_price_max)
        .bind(&p.sell_price_max_at)
        .bind(p.buy_price_min)
        .bind(&p.buy_price_min_at)
        .bind(p.buy_price_max)
        .bind(&p.buy_price_max_at)
        .bind(provider)
        .bind(retrieved_at)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

pub async fn list_prices(
    conn: &mut SqliteConnection,
    region: Region,
    item_id: &str,
) -> AppResult<Vec<MarketPrice>> {
    let rows: Vec<PriceRow> = sqlx::query_as(
        "SELECT location, quality, sell_price_min, sell_price_min_at, sell_price_max, \
           sell_price_max_at, buy_price_min, buy_price_min_at, buy_price_max, buy_price_max_at, \
           provider, retrieved_at \
         FROM market_prices WHERE region = ? AND item_id = ? ORDER BY location, quality",
    )
    .bind(region.as_str())
    .bind(item_id)
    .fetch_all(conn)
    .await?;
    Ok(rows
        .into_iter()
        .filter_map(|r| {
            Some(MarketPrice {
                observation: PriceObservation {
                    location: MarketLocation::from_key(&r.location)?,
                    quality: u8::try_from(r.quality).ok()?,
                    sell_price_min: r.sell_price_min,
                    sell_price_min_at: r.sell_price_min_at,
                    sell_price_max: r.sell_price_max,
                    sell_price_max_at: r.sell_price_max_at,
                    buy_price_min: r.buy_price_min,
                    buy_price_min_at: r.buy_price_min_at,
                    buy_price_max: r.buy_price_max,
                    buy_price_max_at: r.buy_price_max_at,
                },
                provider: r.provider,
                retrieved_at: r.retrieved_at,
            })
        })
        .collect())
}

pub struct HistoryKey<'a> {
    pub region: Region,
    pub item_id: &'a str,
    pub quality: u8,
    pub time_scale: TimeScale,
}

pub async fn upsert_history(
    conn: &mut SqliteConnection,
    key: &HistoryKey<'_>,
    series: &[HistorySeries],
    provider: &str,
    retrieved_at: &str,
) -> AppResult<()> {
    for s in series.iter().filter(|s| s.quality == key.quality) {
        for p in &s.points {
            sqlx::query(
                "INSERT INTO market_history (region, item_id, location, quality, time_scale, \
                   observed_at, avg_price, item_count, provider, retrieved_at) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
                 ON CONFLICT (region, item_id, location, quality, time_scale, observed_at) \
                 DO UPDATE SET avg_price = excluded.avg_price, item_count = excluded.item_count, \
                   provider = excluded.provider, retrieved_at = excluded.retrieved_at",
            )
            .bind(key.region.as_str())
            .bind(key.item_id)
            .bind(s.location.key())
            .bind(i64::from(key.quality))
            .bind(key.time_scale.hours())
            .bind(&p.observed_at)
            .bind(p.avg_price)
            .bind(p.item_count)
            .bind(provider)
            .bind(retrieved_at)
            .execute(&mut *conn)
            .await?;
        }
    }
    Ok(())
}

#[derive(FromRow)]
struct HistoryRow {
    location: String,
    observed_at: String,
    avg_price: i64,
    item_count: i64,
}

/// Cached points since `since` (RFC 3339), grouped by location, oldest first.
pub async fn list_history(
    conn: &mut SqliteConnection,
    key: &HistoryKey<'_>,
    since: &str,
) -> AppResult<(Vec<HistorySeries>, Option<String>)> {
    let rows: Vec<HistoryRow> = sqlx::query_as(
        "SELECT location, observed_at, avg_price, item_count FROM market_history \
         WHERE region = ? AND item_id = ? AND quality = ? AND time_scale = ? AND observed_at >= ? \
         ORDER BY location, observed_at",
    )
    .bind(key.region.as_str())
    .bind(key.item_id)
    .bind(i64::from(key.quality))
    .bind(key.time_scale.hours())
    .bind(since)
    .fetch_all(&mut *conn)
    .await?;

    let retrieved_at: Option<String> = sqlx::query_scalar(
        "SELECT MAX(retrieved_at) FROM market_history \
         WHERE region = ? AND item_id = ? AND quality = ? AND time_scale = ?",
    )
    .bind(key.region.as_str())
    .bind(key.item_id)
    .bind(i64::from(key.quality))
    .bind(key.time_scale.hours())
    .fetch_one(&mut *conn)
    .await?;

    let mut series: Vec<HistorySeries> = Vec::new();
    for row in rows {
        let Some(location) = MarketLocation::from_key(&row.location) else { continue };
        let point = HistoryPoint {
            observed_at: row.observed_at,
            avg_price: row.avg_price,
            item_count: row.item_count,
        };
        match series.iter_mut().find(|s| s.location == location) {
            Some(s) => s.points.push(point),
            None => {
                series.push(HistorySeries { location, quality: key.quality, points: vec![point] })
            }
        }
    }
    Ok((series, retrieved_at))
}
