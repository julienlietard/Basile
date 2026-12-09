//! Interfaces the application layer needs from external providers.
//! Production adapters live in `infrastructure::integrations`; tests use in-memory fakes.

use std::collections::HashMap;

use crate::{
    domain::{
        item::{CatalogItem, ItemId},
        market::{HistorySeries, PriceObservation, TimeScale},
        profile::Region,
    },
    error::AppResult,
};

pub trait MarketSource {
    /// `data_sources.id` of the provider, stored with every cached value.
    fn source_id(&self) -> &'static str;

    /// Current prices for every supported location and quality of one item.
    async fn prices(&self, region: Region, item: &ItemId) -> AppResult<Vec<PriceObservation>>;

    /// Current prices of several items in one request (a build: at most ten items).
    /// Items without any data are absent from the map.
    async fn prices_many(
        &self,
        region: Region,
        items: &[ItemId],
    ) -> AppResult<HashMap<String, Vec<PriceObservation>>>;

    /// History of one item and quality, for every supported location.
    async fn history(
        &self,
        region: Region,
        item: &ItemId,
        quality: u8,
        time_scale: TimeScale,
    ) -> AppResult<Vec<HistorySeries>>;
}

pub trait CatalogSource {
    fn source_id(&self) -> &'static str;
    fn source_url(&self) -> &str;

    /// Downloads and parses the full catalogue.
    async fn fetch(&self) -> AppResult<Vec<CatalogItem>>;
}
