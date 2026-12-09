//! Islands kept by hand: plots and what grows there, and a harvest log. The game publishes no
//! reliable yields, so Basile records what the player harvests instead of inventing them.

use serde::{Deserialize, Serialize};

use super::{
    item::{CatalogItem, ItemId},
    text,
};
use crate::error::{AppError, AppResult};

pub const NAME_MAX: usize = 60;
pub const NOTES_MAX: usize = 1000;
pub const MAX_PLOTS: usize = 32;
pub const MAX_QUANTITY: i64 = 1_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IslandKind {
    Personal,
    Guild,
}

impl IslandKind {
    pub const fn key(self) -> &'static str {
        match self {
            Self::Personal => "personal",
            Self::Guild => "guild",
        }
    }

    pub fn from_key(key: &str) -> Self {
        if key == "guild" { Self::Guild } else { Self::Personal }
    }
}

/// What stands on a plot.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Building {
    Farm,
    HerbGarden,
    Pasture,
    Kennel,
    House,
    Workshop,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plot {
    pub id: String,
    pub building: Building,
    /// Seed, sapling or young animal currently there (catalogue id), if any.
    pub crop_item_id: Option<String>,
    /// Calendar date `YYYY-MM-DD`.
    pub planted_on: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Island {
    pub id: String,
    pub profile_id: String,
    pub name: String,
    pub kind: IslandKind,
    /// Island level 1 to 6, `None` when not entered.
    pub level: Option<u8>,
    pub notes: Option<String>,
    pub plots: Vec<Plot>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlotInput {
    /// Kept when editing an existing plot (harvests point to it); new plots get one.
    pub id: Option<String>,
    pub building: Building,
    pub crop_item_id: Option<String>,
    pub planted_on: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandInput {
    pub name: String,
    pub kind: IslandKind,
    pub level: Option<u8>,
    pub notes: Option<String>,
    pub plots: Vec<PlotInput>,
}

fn valid_date(field: &'static str, value: Option<String>) -> AppResult<Option<String>> {
    let Some(raw) = value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) else {
        return Ok(None);
    };
    chrono::NaiveDate::parse_from_str(&raw, "%Y-%m-%d")
        .map_err(|_| AppError::validation(field, "invalid_date"))?;
    Ok(Some(raw))
}

fn valid_item(field: &'static str, value: Option<String>) -> AppResult<Option<String>> {
    match value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) {
        Some(raw) => {
            Ok(Some(ItemId::parse(&raw).map_err(|_| AppError::validation(field, "invalid"))?.full))
        }
        None => Ok(None),
    }
}

/// A checked island input, plots with their ids.
pub struct ValidIsland {
    pub name: String,
    pub kind: IslandKind,
    pub level: Option<u8>,
    pub notes: Option<String>,
    pub plots: Vec<Plot>,
}

impl IslandInput {
    /// Checked input; new plots get their id from `new_id`.
    pub fn validated(self, mut new_id: impl FnMut() -> String) -> AppResult<ValidIsland> {
        let name = text::required("name", &self.name, NAME_MAX)?;
        if self.level.is_some_and(|l| !(1..=6).contains(&l)) {
            return Err(AppError::validation("level", "out_of_range"));
        }
        let notes = text::optional("notes", self.notes, NOTES_MAX)?;
        if self.plots.len() > MAX_PLOTS {
            return Err(AppError::validation("plots", "too_many"));
        }
        let mut plots = Vec::with_capacity(self.plots.len());
        for p in self.plots {
            plots.push(Plot {
                id: p.id.filter(|id| !id.trim().is_empty()).unwrap_or_else(&mut new_id),
                building: p.building,
                crop_item_id: valid_item("cropItemId", p.crop_item_id)?,
                planted_on: valid_date("plantedOn", p.planted_on)?,
                notes: text::optional("notes", p.notes, NOTES_MAX)?,
            });
        }
        Ok(ValidIsland { name, kind: self.kind, level: self.level, notes, plots })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Harvest {
    pub id: String,
    pub island_id: String,
    /// The plot it came from, when given (`None` once that plot is removed).
    pub plot_id: Option<String>,
    pub harvested_on: String,
    pub item_id: String,
    pub quantity: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HarvestInput {
    pub harvested_on: String,
    pub plot_id: Option<String>,
    pub item_id: String,
    pub quantity: i64,
}

impl HarvestInput {
    pub fn validated(self) -> AppResult<Self> {
        let harvested_on = valid_date("harvestedOn", Some(self.harvested_on))?
            .ok_or_else(|| AppError::validation("harvestedOn", "required"))?;
        let item_id = valid_item("itemId", Some(self.item_id))?
            .ok_or_else(|| AppError::validation("itemId", "required"))?;
        if !(1..=MAX_QUANTITY).contains(&self.quantity) {
            return Err(AppError::validation("quantity", "out_of_range"));
        }
        Ok(Self {
            harvested_on,
            plot_id: self.plot_id.filter(|p| !p.trim().is_empty()),
            item_id,
            quantity: self.quantity,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlotView {
    #[serde(flatten)]
    pub plot: Plot,
    pub crop: Option<CatalogItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HarvestView {
    #[serde(flatten)]
    pub harvest: Harvest,
    pub item: Option<CatalogItem>,
}

/// An island with its plots and its latest harvests (most recent first).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IslandView {
    pub id: String,
    pub profile_id: String,
    pub name: String,
    pub kind: IslandKind,
    pub level: Option<u8>,
    pub notes: Option<String>,
    pub plots: Vec<PlotView>,
    pub harvests: Vec<HarvestView>,
    pub created_at: String,
    pub updated_at: String,
}
