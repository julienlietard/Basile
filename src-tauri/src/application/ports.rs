//! Interfaces the application layer needs from external providers.
//! Production adapters live in `infrastructure::integrations`; tests use in-memory fakes.

use std::collections::HashMap;

use crate::{
    domain::{
        character::{GameCharacter, GameCharacterHit},
        item::{CatalogData, ItemId},
        market::{HistorySeries, PriceObservation, TimeScale},
        meta::{KillEvent, MetaGuide},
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

pub trait CharacterSource {
    fn source_id(&self) -> &'static str;

    /// Characters whose name contains the query, on one server.
    async fn search(&self, region: Region, name: &str) -> AppResult<Vec<GameCharacterHit>>;

    /// Full public record of one character; `None` when it does not exist.
    async fn character(&self, region: Region, game_id: &str) -> AppResult<Option<GameCharacter>>;
}

pub trait IconSource {
    fn source_id(&self) -> &'static str;

    /// PNG icon of an item at a quality; `None` when the provider has no icon for it.
    async fn item_icon(&self, item: &ItemId, quality: u8) -> AppResult<Option<Vec<u8>>>;
}

pub trait CatalogSource {
    fn source_id(&self) -> &'static str;
    fn source_url(&self) -> &str;

    /// Downloads and parses the full catalogue.
    async fn fetch(&self) -> AppResult<CatalogData>;
}

pub trait KillboardSource {
    fn source_id(&self) -> &'static str;

    /// One page of the most recent kills of a server (newest first), from `offset`.
    async fn recent_kills(&self, region: Region, offset: i64) -> AppResult<Vec<KillEvent>>;
}

pub trait GuideSource {
    fn source_id(&self) -> &'static str;

    /// Every build guide, equipment by English item name.
    async fn guides(&self) -> AppResult<Vec<MetaGuide>>;
}

pub trait WorldSource {
    fn source_id(&self) -> &'static str;

    /// Every zone of the world map and how they connect.
    async fn fetch(&self) -> AppResult<crate::domain::world::WorldData>;
}
