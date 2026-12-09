//! Albion Online Data Project adapter (community market data, read-only public API).
//! See docs/DATA_SOURCES.md for the verified behaviour and limits.

use std::{collections::HashMap, time::Duration};

use chrono::{Datelike, NaiveDateTime, SecondsFormat};
use reqwest::Client;
use serde::Deserialize;

use super::http::{self, Throttle};
use crate::{
    application::ports::MarketSource,
    domain::{
        item::ItemId,
        market::{
            AODP_SOURCE_ID, HistoryPoint, HistorySeries, MarketLocation, PriceObservation,
            QUALITIES, TimeScale,
        },
        profile::Region,
    },
    error::{AppError, AppResult},
};

/// Below 100 requests per minute, the provider's documented limit.
const MIN_INTERVAL: Duration = Duration::from_millis(700);
const TIMEOUT: Duration = Duration::from_secs(20);
const MAX_BODY: usize = 4 * 1024 * 1024;
/// Days of history requested for the daily scale.
pub const HISTORY_DAYS: i64 = 30;

pub struct AodpClient {
    client: Client,
    hosts: [(Region, String, Throttle); 3],
}

pub fn host_for(region: Region) -> &'static str {
    match region {
        Region::Europe => "https://europe.albion-online-data.com",
        Region::Americas => "https://west.albion-online-data.com",
        Region::Asia => "https://east.albion-online-data.com",
    }
}

impl AodpClient {
    pub fn new(user_agent: &str) -> AppResult<Self> {
        Self::with_hosts(user_agent, host_for)
    }

    fn with_hosts(user_agent: &str, host: impl Fn(Region) -> &'static str) -> AppResult<Self> {
        let client = http::build_client(user_agent, TIMEOUT)?;
        let entry = |region| (region, host(region).to_owned(), Throttle::new(MIN_INTERVAL));
        Ok(Self {
            client,
            hosts: [entry(Region::Europe), entry(Region::Americas), entry(Region::Asia)],
        })
    }

    #[cfg(test)]
    fn for_test(base_url: &str) -> Self {
        let client = http::build_client("Basile-test", Duration::from_secs(5)).unwrap();
        let entry = |region| (region, base_url.to_owned(), Throttle::new(Duration::from_millis(1)));
        Self {
            client,
            hosts: [entry(Region::Europe), entry(Region::Americas), entry(Region::Asia)],
        }
    }

    fn host(&self, region: Region) -> (&str, &Throttle) {
        let (_, base, throttle) =
            self.hosts.iter().find(|(r, _, _)| *r == region).expect("every region has a host");
        (base, throttle)
    }

    fn locations_param() -> String {
        MarketLocation::ALL.iter().map(|l| l.aodp_name()).collect::<Vec<_>>().join(",")
    }

    async fn get_text(
        &self,
        region: Region,
        path: &str,
        query: &[(&str, String)],
    ) -> AppResult<Vec<u8>> {
        let (base, throttle) = self.host(region);
        let response = http::get(&self.client, throttle, &format!("{base}{path}"), query).await?;
        http::read_bytes(response, MAX_BODY).await
    }
}

impl MarketSource for AodpClient {
    fn source_id(&self) -> &'static str {
        AODP_SOURCE_ID
    }

    async fn prices(&self, region: Region, item: &ItemId) -> AppResult<Vec<PriceObservation>> {
        // `item.full` is validated as [A-Z0-9_@], so it is safe in the URL path.
        let qualities = QUALITIES.iter().map(u8::to_string).collect::<Vec<_>>().join(",");
        let body = self
            .get_text(
                region,
                &format!("/api/v2/stats/prices/{}.json", item.full),
                &[("locations", Self::locations_param()), ("qualities", qualities)],
            )
            .await?;
        parse_prices(&item.full, &body)
    }

    async fn prices_many(
        &self,
        region: Region,
        items: &[ItemId],
    ) -> AppResult<HashMap<String, Vec<PriceObservation>>> {
        if items.is_empty() {
            return Ok(HashMap::new());
        }
        let ids = items.iter().map(|i| i.full.as_str()).collect::<Vec<_>>().join(",");
        let qualities = QUALITIES.iter().map(u8::to_string).collect::<Vec<_>>().join(",");
        let body = self
            .get_text(
                region,
                &format!("/api/v2/stats/prices/{ids}.json"),
                &[("locations", Self::locations_param()), ("qualities", qualities)],
            )
            .await?;
        let mut out: HashMap<String, Vec<PriceObservation>> = HashMap::new();
        for (item_id, observation) in parse_price_rows(&body)? {
            if items.iter().any(|i| i.full == item_id) {
                out.entry(item_id).or_default().push(observation);
            }
        }
        Ok(out)
    }

    async fn history(
        &self,
        region: Region,
        item: &ItemId,
        quality: u8,
        time_scale: TimeScale,
    ) -> AppResult<Vec<HistorySeries>> {
        let days = match time_scale {
            TimeScale::Daily => HISTORY_DAYS,
            TimeScale::SixHours => 14,
            TimeScale::Hourly => 3,
        };
        let from = (chrono::Utc::now() - chrono::Duration::days(days)).format("%Y-%m-%d");
        let body = self
            .get_text(
                region,
                &format!("/api/v2/stats/history/{}.json", item.full),
                &[
                    ("locations", Self::locations_param()),
                    ("qualities", quality.to_string()),
                    ("date", from.to_string()),
                    ("time-scale", time_scale.hours().to_string()),
                ],
            )
            .await?;
        parse_history(&item.full, &body)
    }
}

/// AODP dates have no time-zone suffix; they are treated as UTC (see DATA_SOURCES.md).
/// The placeholder `0001-01-01T00:00:00` and anything unparsable mean "unknown".
pub fn source_time(raw: &str) -> Option<String> {
    let raw = raw.trim().trim_end_matches('Z');
    let parsed = NaiveDateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S%.f")
        .or_else(|_| NaiveDateTime::parse_from_str(raw, "%Y-%m-%dT%H:%M:%S"))
        .ok()?;
    if parsed.year() < 2000 {
        return None;
    }
    Some(parsed.and_utc().to_rfc3339_opts(SecondsFormat::Millis, true))
}

/// A zero (or negative) price means "no data": both value and date become `None`.
fn price(value: i64, date: &str) -> (Option<i64>, Option<String>) {
    if value <= 0 { (None, None) } else { (Some(value), source_time(date)) }
}

#[derive(Deserialize)]
struct RawPrice {
    item_id: String,
    city: String,
    quality: u8,
    sell_price_min: i64,
    sell_price_min_date: String,
    sell_price_max: i64,
    sell_price_max_date: String,
    buy_price_min: i64,
    buy_price_min_date: String,
    buy_price_max: i64,
    buy_price_max_date: String,
}

pub fn parse_prices(item_id: &str, body: &[u8]) -> AppResult<Vec<PriceObservation>> {
    Ok(parse_price_rows(body)?
        .into_iter()
        .filter(|(id, _)| id == item_id)
        .map(|(_, o)| o)
        .collect())
}

/// Every usable line of a prices answer, with the item it belongs to.
pub fn parse_price_rows(body: &[u8]) -> AppResult<Vec<(String, PriceObservation)>> {
    let raw: Vec<RawPrice> = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected prices payload: {e}")))?;
    Ok(raw
        .into_iter()
        .filter(|r| QUALITIES.contains(&r.quality))
        .filter_map(|r| {
            let location = MarketLocation::from_aodp_name(&r.city)?;
            let (sell_price_min, sell_price_min_at) =
                price(r.sell_price_min, &r.sell_price_min_date);
            let (sell_price_max, sell_price_max_at) =
                price(r.sell_price_max, &r.sell_price_max_date);
            let (buy_price_min, buy_price_min_at) = price(r.buy_price_min, &r.buy_price_min_date);
            let (buy_price_max, buy_price_max_at) = price(r.buy_price_max, &r.buy_price_max_date);
            let observation = PriceObservation {
                location,
                quality: r.quality,
                sell_price_min,
                sell_price_min_at,
                sell_price_max,
                sell_price_max_at,
                buy_price_min,
                buy_price_min_at,
                buy_price_max,
                buy_price_max_at,
            };
            Some((r.item_id, observation))
        })
        .collect())
}

#[derive(Deserialize)]
struct RawHistory {
    location: String,
    item_id: String,
    quality: u8,
    data: Vec<RawHistoryPoint>,
}

#[derive(Deserialize)]
struct RawHistoryPoint {
    item_count: i64,
    avg_price: i64,
    timestamp: String,
}

pub fn parse_history(item_id: &str, body: &[u8]) -> AppResult<Vec<HistorySeries>> {
    let raw: Vec<RawHistory> = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected history payload: {e}")))?;
    Ok(raw
        .into_iter()
        .filter(|r| r.item_id == item_id && QUALITIES.contains(&r.quality))
        .filter_map(|r| {
            let location = MarketLocation::from_aodp_name(&r.location)?;
            let points = r
                .data
                .into_iter()
                .filter(|p| p.avg_price > 0 && p.item_count >= 0)
                .filter_map(|p| {
                    Some(HistoryPoint {
                        observed_at: source_time(&p.timestamp)?,
                        avg_price: p.avg_price,
                        item_count: p.item_count,
                    })
                })
                .collect();
            Some(HistorySeries { location, quality: r.quality, points })
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::integrations::http::test_server;

    const PRICES: &[u8] = include_bytes!("../../../fixtures/aodp_prices.json");
    const HISTORY: &[u8] = include_bytes!("../../../fixtures/aodp_history.json");

    #[test]
    fn source_time_handles_placeholder_and_utc() {
        assert_eq!(source_time("0001-01-01T00:00:00"), None);
        assert_eq!(source_time(""), None);
        assert_eq!(source_time("2026-12-08T20:20:00").as_deref(), Some("2026-12-08T20:20:00.000Z"));
        assert_eq!(
            source_time("2026-12-08T20:20:00.5").as_deref(),
            Some("2026-12-08T20:20:00.500Z")
        );
    }

    #[test]
    fn parses_real_price_fixture_without_inventing_zeros() {
        let prices = parse_prices("T4_BAG", PRICES).unwrap();
        // Fixture: 2 items × 8 cities × 2 qualities; only T4_BAG lines are kept.
        assert_eq!(prices.len(), 16);
        assert!(prices.iter().all(|p| [1, 2].contains(&p.quality)));
        for p in &prices {
            for (value, date) in [
                (p.sell_price_min, &p.sell_price_min_at),
                (p.sell_price_max, &p.sell_price_max_at),
                (p.buy_price_min, &p.buy_price_min_at),
                (p.buy_price_max, &p.buy_price_max_at),
            ] {
                assert_ne!(value, Some(0));
                if value.is_none() {
                    assert!(date.is_none());
                }
            }
        }
        let bm = prices
            .iter()
            .find(|p| p.location == MarketLocation::BlackMarket && p.quality == 1)
            .unwrap();
        assert_eq!(bm.buy_price_max, Some(4898));
        assert_eq!(bm.buy_price_max_at.as_deref(), Some("2026-12-08T20:20:00.000Z"));
    }

    #[test]
    fn zero_prices_become_unknown() {
        let body = br#"[{"item_id":"T4_BAG","city":"Caerleon","quality":1,
            "sell_price_min":0,"sell_price_min_date":"0001-01-01T00:00:00",
            "sell_price_max":0,"sell_price_max_date":"0001-01-01T00:00:00",
            "buy_price_min":0,"buy_price_min_date":"0001-01-01T00:00:00",
            "buy_price_max":0,"buy_price_max_date":"0001-01-01T00:00:00"},
            {"item_id":"T4_BAG","city":"Somewhere Else","quality":1,
            "sell_price_min":5,"sell_price_min_date":"2026-12-08T00:00:00",
            "sell_price_max":5,"sell_price_max_date":"2026-12-08T00:00:00",
            "buy_price_min":5,"buy_price_min_date":"2026-12-08T00:00:00",
            "buy_price_max":5,"buy_price_max_date":"2026-12-08T00:00:00"}]"#;
        let prices = parse_prices("T4_BAG", body).unwrap();
        assert_eq!(prices.len(), 1, "unknown cities are ignored");
        let p = &prices[0];
        assert_eq!((p.sell_price_min, p.buy_price_max), (None, None));
    }

    #[test]
    fn parses_history_fixture() {
        let series = parse_history("T4_BAG", HISTORY).unwrap();
        assert!(!series.is_empty());
        let caerleon = series.iter().find(|s| s.location == MarketLocation::Caerleon).unwrap();
        assert_eq!(caerleon.points[0].avg_price, 4788);
        assert_eq!(caerleon.points[0].observed_at, "2026-11-30T00:00:00.000Z");
    }

    #[test]
    fn malformed_payload_is_a_provider_error() {
        assert!(matches!(parse_prices("T4_BAG", b"<html>"), Err(AppError::Provider(_))));
    }

    #[tokio::test]
    async fn requests_all_locations_and_qualities_in_one_call() {
        let (base, server) =
            test_server::serve(vec![test_server::response("200 OK", &[], PRICES)]).await;
        let client = AodpClient::for_test(&base);
        let item = ItemId::parse("T4_BAG").unwrap();
        let prices = client.prices(Region::Europe, &item).await.unwrap();
        assert_eq!(prices.len(), 16);

        let requests = server.await.unwrap();
        let line = requests[0].lines().next().unwrap().to_owned();
        assert!(line.starts_with("GET /api/v2/stats/prices/T4_BAG.json?"), "{line}");
        assert!(line.contains("Black+Market") || line.contains("Black%20Market"), "{line}");
        assert!(line.contains("qualities=1%2C2%2C3%2C4%2C5"), "{line}");
    }

    #[test]
    fn every_region_has_an_https_host() {
        for region in [Region::Europe, Region::Americas, Region::Asia] {
            assert!(host_for(region).starts_with("https://"));
        }
    }

    /// Manual check against the real API (one request): `cargo test live_ -- --ignored`.
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_aodp_prices() {
        let client = AodpClient::new("Basile-dev-check").unwrap();
        let item = ItemId::parse("T4_BAG").unwrap();
        let prices = client.prices(Region::Europe, &item).await.unwrap();
        println!("{} lines, first: {:?}", prices.len(), prices.first());
        assert!(!prices.is_empty());
    }
}
