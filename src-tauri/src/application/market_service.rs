//! Market prices and history: local cache first, refresh on demand from a provider.
//! A failed refresh never touches the cache; the error is recorded on the data source.

use sqlx::SqlitePool;

use super::ports::MarketSource;
use crate::{
    domain::{
        item::ItemId,
        market::{ItemHistory, ItemPrices, TimeScale, check_quality},
        profile::Region,
        time::now_utc,
    },
    error::AppResult,
    infrastructure::database::{
        data_source_repo,
        market_repo::{self, HistoryKey},
    },
};

pub async fn cached_prices(
    pool: &SqlitePool,
    region: Region,
    item_id: &str,
) -> AppResult<ItemPrices> {
    let id = ItemId::parse(item_id)?;
    let mut conn = pool.acquire().await?;
    let prices = market_repo::list_prices(&mut conn, region, &id.full).await?;
    Ok(ItemPrices { item_id: id.full, region, prices })
}

async fn record_failure(pool: &SqlitePool, source_id: &str, err: &crate::error::AppError) {
    // Best effort: failing to record the failure must not hide the original error.
    if let Ok(mut conn) = pool.acquire().await {
        let _ =
            data_source_repo::record_failure(&mut conn, source_id, &err.to_string(), &now_utc())
                .await;
    }
}

pub async fn refresh_prices<S: MarketSource>(
    pool: &SqlitePool,
    source: &S,
    region: Region,
    item_id: &str,
) -> AppResult<ItemPrices> {
    let id = ItemId::parse(item_id)?;
    let observations = match source.prices(region, &id).await {
        Ok(o) => o,
        Err(err) => {
            log::warn!("price refresh failed for {}: {err}", id.full);
            record_failure(pool, source.source_id(), &err).await;
            return Err(err);
        }
    };
    let now = now_utc();
    let mut tx = pool.begin().await?;
    market_repo::upsert_prices(&mut tx, region, &id.full, &observations, source.source_id(), &now)
        .await?;
    data_source_repo::record_success(&mut tx, source.source_id(), &now).await?;
    tx.commit().await?;
    cached_prices(pool, region, &id.full).await
}

/// Refreshes several items with one provider request, in one transaction.
/// Items the provider knows nothing about keep whatever was cached.
pub async fn refresh_prices_many<S: MarketSource>(
    pool: &SqlitePool,
    source: &S,
    region: Region,
    items: &[ItemId],
) -> AppResult<()> {
    let found = match source.prices_many(region, items).await {
        Ok(found) => found,
        Err(err) => {
            log::warn!("price refresh failed for {} items: {err}", items.len());
            record_failure(pool, source.source_id(), &err).await;
            return Err(err);
        }
    };
    let now = now_utc();
    let mut tx = pool.begin().await?;
    for (item_id, observations) in &found {
        market_repo::upsert_prices(
            &mut tx,
            region,
            item_id,
            observations,
            source.source_id(),
            &now,
        )
        .await?;
    }
    data_source_repo::record_success(&mut tx, source.source_id(), &now).await?;
    tx.commit().await?;
    Ok(())
}

/// Most items one call may ask for (a recipe has a handful; the provider takes them in one go).
pub const MAX_ITEMS_PER_CALL: usize = 40;

/// Distinct, valid item ids from the interface, within the per-call limit.
fn item_ids(raw: &[String]) -> AppResult<Vec<ItemId>> {
    if raw.len() > MAX_ITEMS_PER_CALL {
        return Err(crate::error::AppError::validation("itemIds", "too_many"));
    }
    let mut ids: Vec<ItemId> = Vec::new();
    for value in raw {
        let id = ItemId::parse(value)?;
        if !ids.iter().any(|i| i.full == id.full) {
            ids.push(id);
        }
    }
    Ok(ids)
}

/// Cached prices of several items (same order, duplicates once).
pub async fn cached_prices_many(
    pool: &SqlitePool,
    region: Region,
    raw: &[String],
) -> AppResult<Vec<ItemPrices>> {
    let mut out = Vec::new();
    for id in item_ids(raw)? {
        out.push(cached_prices(pool, region, &id.full).await?);
    }
    Ok(out)
}

/// Refreshes several items with one provider request, then returns what is cached.
pub async fn refresh_prices_for<S: MarketSource>(
    pool: &SqlitePool,
    source: &S,
    region: Region,
    raw: &[String],
) -> AppResult<Vec<ItemPrices>> {
    let ids = item_ids(raw)?;
    if !ids.is_empty() {
        refresh_prices_many(pool, source, region, &ids).await?;
    }
    cached_prices_many(pool, region, raw).await
}

fn window_start(time_scale: TimeScale) -> String {
    let days = match time_scale {
        TimeScale::Daily => 30,
        TimeScale::SixHours => 14,
        TimeScale::Hourly => 3,
    };
    (chrono::Utc::now() - chrono::Duration::days(days))
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub async fn cached_history(
    pool: &SqlitePool,
    region: Region,
    item_id: &str,
    quality: u8,
    time_scale: TimeScale,
) -> AppResult<ItemHistory> {
    let id = ItemId::parse(item_id)?;
    let quality = check_quality(quality)?;
    let key = HistoryKey { region, item_id: &id.full, quality, time_scale };
    let mut conn = pool.acquire().await?;
    let (series, retrieved_at) =
        market_repo::list_history(&mut conn, &key, &window_start(time_scale)).await?;
    Ok(ItemHistory { item_id: id.full.clone(), region, quality, time_scale, series, retrieved_at })
}

pub async fn refresh_history<S: MarketSource>(
    pool: &SqlitePool,
    source: &S,
    region: Region,
    item_id: &str,
    quality: u8,
    time_scale: TimeScale,
) -> AppResult<ItemHistory> {
    let id = ItemId::parse(item_id)?;
    let quality = check_quality(quality)?;
    let series = match source.history(region, &id, quality, time_scale).await {
        Ok(s) => s,
        Err(err) => {
            log::warn!("history refresh failed for {}: {err}", id.full);
            record_failure(pool, source.source_id(), &err).await;
            return Err(err);
        }
    };
    let now = now_utc();
    let key = HistoryKey { region, item_id: &id.full, quality, time_scale };
    let mut tx = pool.begin().await?;
    market_repo::upsert_history(&mut tx, &key, &series, source.source_id(), &now).await?;
    data_source_repo::record_success(&mut tx, source.source_id(), &now).await?;
    tx.commit().await?;
    cached_history(pool, region, &id.full, quality, time_scale).await
}

#[cfg(test)]
pub(crate) mod fakes {
    use std::{
        collections::HashMap,
        sync::atomic::{AtomicBool, AtomicUsize, Ordering},
    };

    use super::*;
    use crate::{
        domain::market::{HistorySeries, PriceObservation},
        error::AppError,
        infrastructure::integrations::aodp::{parse_history, parse_price_rows, parse_prices},
    };

    /// Serves the recorded AODP answers (T4_BAG and T4_BAG@1) and counts requests.
    pub struct FixtureMarket {
        pub fail: AtomicBool,
        pub requests: AtomicUsize,
    }

    impl FixtureMarket {
        pub fn new() -> Self {
            Self { fail: AtomicBool::new(false), requests: AtomicUsize::new(0) }
        }
    }

    impl MarketSource for FixtureMarket {
        fn source_id(&self) -> &'static str {
            "albion_data_project"
        }

        async fn prices(&self, _region: Region, item: &ItemId) -> AppResult<Vec<PriceObservation>> {
            self.requests.fetch_add(1, Ordering::SeqCst);
            if self.fail.load(Ordering::SeqCst) {
                return Err(AppError::RateLimited { retry_after_secs: 30 });
            }
            parse_prices(&item.full, include_bytes!("../../fixtures/aodp_prices.json"))
        }

        async fn prices_many(
            &self,
            _region: Region,
            items: &[ItemId],
        ) -> AppResult<HashMap<String, Vec<PriceObservation>>> {
            self.requests.fetch_add(1, Ordering::SeqCst);
            if self.fail.load(Ordering::SeqCst) {
                return Err(AppError::Network("offline".into()));
            }
            let mut out: HashMap<String, Vec<PriceObservation>> = HashMap::new();
            for (id, o) in parse_price_rows(include_bytes!("../../fixtures/aodp_prices.json"))? {
                if items.iter().any(|i| i.full == id) {
                    out.entry(id).or_default().push(o);
                }
            }
            Ok(out)
        }

        async fn history(
            &self,
            _region: Region,
            item: &ItemId,
            _quality: u8,
            _time_scale: TimeScale,
        ) -> AppResult<Vec<HistorySeries>> {
            if self.fail.load(Ordering::SeqCst) {
                return Err(AppError::Network("offline".into()));
            }
            // Re-date the fixture to "now" so it falls inside the cache window.
            let mut series =
                parse_history(&item.full, include_bytes!("../../fixtures/aodp_history.json"))?;
            let today = chrono::Utc::now().format("%Y-%m-%dT00:00:00.000Z").to_string();
            for s in &mut series {
                if let Some(last) = s.points.last_mut() {
                    last.observed_at = today.clone();
                }
            }
            Ok(series)
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::{fakes::FixtureMarket, *};
    use crate::{application::test_support, domain::market::MarketLocation, error::AppError};

    #[tokio::test]
    async fn many_items_are_refreshed_with_one_request() {
        let pool = test_support::pool().await;
        let source = FixtureMarket::new();
        let ids = [
            ItemId::parse("T4_BAG").unwrap(),
            ItemId::parse("T4_BAG@1").unwrap(),
            ItemId::parse("T4_CAPE").unwrap(),
        ];
        refresh_prices_many(&pool, &source, Region::Europe, &ids).await.unwrap();
        assert_eq!(source.requests.load(Ordering::SeqCst), 1);
        assert_eq!(cached_prices(&pool, Region::Europe, "T4_BAG").await.unwrap().prices.len(), 16);
        assert_eq!(
            cached_prices(&pool, Region::Europe, "T4_BAG@1").await.unwrap().prices.len(),
            16
        );
        assert!(cached_prices(&pool, Region::Europe, "T4_CAPE").await.unwrap().prices.is_empty());

        source.fail.store(true, Ordering::SeqCst);
        assert!(refresh_prices_many(&pool, &source, Region::Europe, &ids).await.is_err());
        assert_eq!(cached_prices(&pool, Region::Europe, "T4_BAG").await.unwrap().prices.len(), 16);
    }

    #[tokio::test]
    async fn refresh_fills_cache_and_failure_keeps_it() {
        let pool = test_support::pool().await;
        let source = FixtureMarket::new();

        assert!(cached_prices(&pool, Region::Europe, "T4_BAG").await.unwrap().prices.is_empty());

        let fresh = refresh_prices(&pool, &source, Region::Europe, "T4_BAG").await.unwrap();
        assert_eq!(fresh.prices.len(), 16);
        let bm = fresh
            .prices
            .iter()
            .find(|p| {
                p.observation.location == MarketLocation::BlackMarket && p.observation.quality == 1
            })
            .unwrap();
        assert_eq!(bm.provider, "albion_data_project");
        assert_eq!(bm.observation.buy_price_max, Some(4898));

        source.fail.store(true, Ordering::SeqCst);
        let err = refresh_prices(&pool, &source, Region::Europe, "T4_BAG").await.unwrap_err();
        assert!(matches!(err, AppError::RateLimited { retry_after_secs: 30 }));
        let cached = cached_prices(&pool, Region::Europe, "T4_BAG").await.unwrap();
        assert_eq!(cached.prices, fresh.prices, "cache untouched by the failure");

        // Regions are isolated.
        assert!(cached_prices(&pool, Region::Asia, "T4_BAG").await.unwrap().prices.is_empty());
    }

    #[tokio::test]
    async fn history_refresh_and_validation() {
        let pool = test_support::pool().await;
        let source = FixtureMarket::new();
        let h = refresh_history(&pool, &source, Region::Europe, "T4_BAG", 1, TimeScale::Daily)
            .await
            .unwrap();
        assert!(h.retrieved_at.is_some());
        assert!(h.series.iter().all(|s| !s.points.is_empty()));

        assert!(matches!(
            cached_history(&pool, Region::Europe, "T4_BAG", 9, TimeScale::Daily).await,
            Err(AppError::Validation { .. })
        ));
        assert!(matches!(
            refresh_prices(&pool, &source, Region::Europe, "../etc").await,
            Err(AppError::Validation { .. })
        ));
    }
}
