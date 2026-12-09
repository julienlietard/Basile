//! Builds: a named set of equipment (one item per slot) with tags, notes and a favourite flag.
//! Spells are not modelled yet: their names are only in a very large localisation file.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use super::{
    item::{CatalogItem, EquipmentSlot, ItemId, fold_for_search},
    market::{MarketLocation, MarketPrice, check_quality},
    profile::Region,
    text,
};
use crate::error::{AppError, AppResult};

pub const NAME_MAX: usize = 80;
pub const NOTES_MAX: usize = 2000;
pub const TAG_MAX: usize = 24;
pub const TAGS_MAX: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BuildContent {
    Pve,
    Pvp,
    Gathering,
    Other,
}

impl BuildContent {
    pub const ALL: [Self; 4] = [Self::Pve, Self::Pvp, Self::Gathering, Self::Other];

    pub fn key(self) -> &'static str {
        match self {
            Self::Pve => "pve",
            Self::Pvp => "pvp",
            Self::Gathering => "gathering",
            Self::Other => "other",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|c| c.key() == key)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GroupSize {
    Solo,
    Group,
    Zvz,
}

impl GroupSize {
    pub const ALL: [Self; 3] = [Self::Solo, Self::Group, Self::Zvz];

    pub fn key(self) -> &'static str {
        match self {
            Self::Solo => "solo",
            Self::Group => "group",
            Self::Zvz => "zvz",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|g| g.key() == key)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildSlot {
    pub slot: EquipmentSlot,
    pub item_id: String,
    pub quality: u8,
    /// Catalogue entry, `None` when the item is not in the local catalogue (never exported).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item: Option<CatalogItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Build {
    pub id: String,
    pub name: String,
    pub content: BuildContent,
    pub group_size: Option<GroupSize>,
    pub notes: Option<String>,
    pub favorite: bool,
    pub tags: Vec<String>,
    /// Sorted in `EquipmentSlot::ALL` order; empty slots are absent.
    pub slots: Vec<BuildSlot>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildSlotInput {
    pub slot: EquipmentSlot,
    pub item_id: String,
    pub quality: u8,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildInput {
    pub name: String,
    pub content: BuildContent,
    pub group_size: Option<GroupSize>,
    pub notes: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub slots: Vec<BuildSlotInput>,
}

impl BuildInput {
    pub fn validated(self) -> AppResult<Self> {
        let name = text::required("name", &self.name, NAME_MAX)?;
        let notes = text::optional("notes", self.notes, NOTES_MAX)?;

        let mut seen = HashSet::new();
        let mut tags = Vec::new();
        for raw in self.tags {
            let tag = text::required("tags", &raw, TAG_MAX)?;
            // Duplicates are dropped case- and accent-insensitively; the first spelling wins.
            if seen.insert(fold_for_search(&tag)) {
                tags.push(tag);
            }
        }
        if tags.len() > TAGS_MAX {
            return Err(AppError::validation("tags", format!("too_many:{TAGS_MAX}")));
        }

        let mut slots = Vec::with_capacity(self.slots.len());
        let mut used = HashSet::new();
        for s in self.slots {
            if !used.insert(s.slot) {
                return Err(AppError::validation("slots", "duplicate_slot"));
            }
            let id = ItemId::parse(&s.item_id)?;
            slots.push(BuildSlotInput {
                slot: s.slot,
                item_id: id.full,
                quality: check_quality(s.quality)?,
            });
        }
        slots.sort_by_key(|s| s.slot);
        Ok(Self { name, content: self.content, group_size: self.group_size, notes, tags, slots })
    }

    /// Rules that need the catalogue. Items unknown to the catalogue are accepted as they are.
    pub fn check_against(&self, known: &HashMap<String, CatalogItem>) -> AppResult<()> {
        for s in &self.slots {
            if let Some(item) = known.get(&s.item_id)
                && item.slot != Some(s.slot)
            {
                return Err(AppError::validation("slots", "slot_mismatch"));
            }
        }
        let two_handed = self
            .slots
            .iter()
            .find(|s| s.slot == EquipmentSlot::MainHand)
            .and_then(|s| known.get(&s.item_id))
            .is_some_and(|i| i.two_handed);
        if two_handed && self.slots.iter().any(|s| s.slot == EquipmentSlot::OffHand) {
            return Err(AppError::validation("slots", "two_handed_off_hand"));
        }
        Ok(())
    }
}

/// Estimated purchase cost of one slot.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CostLine {
    pub slot: EquipmentSlot,
    pub item_id: String,
    pub quality: u8,
    /// Lowest known sell order for this quality or better, `None` when no price is cached.
    pub unit_price: Option<i64>,
    pub location: Option<MarketLocation>,
    /// Quality of the offer used (it can be better than the one requested).
    pub offer_quality: Option<u8>,
    pub observed_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildCost {
    pub build_id: String,
    pub region: Region,
    pub lines: Vec<CostLine>,
    /// Sum of the known prices only. Never presented as complete when `missing > 0`.
    pub known_total: i64,
    pub missing: usize,
    /// Oldest observation used, to show how fresh the estimate is.
    pub oldest_observed_at: Option<String>,
    /// Last time any of these items was refreshed from the provider.
    pub retrieved_at: Option<String>,
}

/// Picks, for each slot, the cheapest sell order of at least the requested quality,
/// in any city except the Black Market (where players cannot buy).
pub fn estimate_cost(
    build: &Build,
    region: Region,
    prices: &HashMap<String, Vec<MarketPrice>>,
) -> BuildCost {
    let mut lines = Vec::with_capacity(build.slots.len());
    let mut retrieved_at: Option<String> = None;
    for slot in &build.slots {
        let offers = prices.get(&slot.item_id).map(Vec::as_slice).unwrap_or_default();
        for p in offers {
            if retrieved_at.as_deref().is_none_or(|r| p.retrieved_at.as_str() > r) {
                retrieved_at = Some(p.retrieved_at.clone());
            }
        }
        let best = offers
            .iter()
            .map(|p| &p.observation)
            .filter(|o| o.location != MarketLocation::BlackMarket && o.quality >= slot.quality)
            .filter_map(|o| o.sell_price_min.map(|price| (price, o)))
            .min_by(|(a, oa), (b, ob)| {
                a.cmp(b).then_with(|| ob.sell_price_min_at.cmp(&oa.sell_price_min_at))
            });
        lines.push(CostLine {
            slot: slot.slot,
            item_id: slot.item_id.clone(),
            quality: slot.quality,
            unit_price: best.map(|(price, _)| price),
            location: best.map(|(_, o)| o.location),
            offer_quality: best.map(|(_, o)| o.quality),
            observed_at: best.and_then(|(_, o)| o.sell_price_min_at.clone()),
        });
    }
    let known_total = lines.iter().filter_map(|l| l.unit_price).sum();
    let missing = lines.iter().filter(|l| l.unit_price.is_none()).count();
    let oldest_observed_at = lines.iter().filter_map(|l| l.observed_at.clone()).min();
    BuildCost {
        build_id: build.id.clone(),
        region,
        lines,
        known_total,
        missing,
        oldest_observed_at,
        retrieved_at,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::market::PriceObservation;

    fn slot(slot: EquipmentSlot, item_id: &str) -> BuildSlotInput {
        BuildSlotInput { slot, item_id: item_id.into(), quality: 1 }
    }

    fn input() -> BuildInput {
        BuildInput {
            name: "  Arc solo  ".into(),
            content: BuildContent::Pve,
            group_size: Some(GroupSize::Solo),
            notes: Some(" ".into()),
            tags: vec!["Débutant".into(), "debutant".into(), " Corrompu ".into()],
            slots: vec![
                slot(EquipmentSlot::Head, "T4_HEAD_PLATE_SET1"),
                slot(EquipmentSlot::MainHand, "T4_2H_BOW"),
            ],
        }
    }

    fn catalog_item(id: &str, slot: EquipmentSlot, two_handed: bool) -> CatalogItem {
        CatalogItem {
            item_id: id.into(),
            base_id: id.into(),
            tier: Some(4),
            enchantment: 0,
            name_en: None,
            name_fr: None,
            slot: Some(slot),
            two_handed,
            item_power: Some(700),
            game_index: None,
        }
    }

    #[test]
    fn input_is_normalised_and_sorted() {
        let v = input().validated().unwrap();
        assert_eq!(v.name, "Arc solo");
        assert_eq!(v.notes, None);
        assert_eq!(v.tags, vec!["Débutant", "Corrompu"]);
        assert_eq!(v.slots[0].slot, EquipmentSlot::MainHand);
    }

    #[test]
    fn rejects_bad_slots_and_tags() {
        let mut dup = input();
        dup.slots.push(slot(EquipmentSlot::Head, "T4_CAPE"));
        assert!(dup.validated().is_err());

        let mut bad_id = input();
        bad_id.slots[0].item_id = "../x".into();
        assert!(bad_id.validated().is_err());

        let mut bad_quality = input();
        bad_quality.slots[0].quality = 6;
        assert!(bad_quality.validated().is_err());

        let mut many = input();
        many.tags = (0..9).map(|i| format!("tag{i}")).collect();
        assert!(many.validated().is_err());

        let mut long = input();
        long.tags = vec!["x".repeat(TAG_MAX + 1)];
        assert!(long.validated().is_err());
    }

    #[test]
    fn catalogue_rules_check_slots_and_two_handed_weapons() {
        let known: HashMap<String, CatalogItem> = [
            catalog_item("T4_2H_BOW", EquipmentSlot::MainHand, true),
            catalog_item("T4_OFF_SHIELD", EquipmentSlot::OffHand, false),
            catalog_item("T4_HEAD_PLATE_SET1", EquipmentSlot::Head, false),
        ]
        .into_iter()
        .map(|i| (i.item_id.clone(), i))
        .collect();

        assert!(input().validated().unwrap().check_against(&known).is_ok());

        let mut with_shield = input();
        with_shield.slots.push(slot(EquipmentSlot::OffHand, "T4_OFF_SHIELD"));
        let err = with_shield.validated().unwrap().check_against(&known).unwrap_err();
        assert!(err.to_string().contains("two_handed_off_hand"));

        let mut wrong_slot = input();
        wrong_slot.slots[0] = slot(EquipmentSlot::Shoes, "T4_HEAD_PLATE_SET1");
        let err = wrong_slot.validated().unwrap().check_against(&known).unwrap_err();
        assert!(err.to_string().contains("slot_mismatch"));

        // Unknown to the catalogue: accepted, shown as unknown in the UI.
        let mut unknown = input();
        unknown.slots.push(slot(EquipmentSlot::Cape, "T4_CAPEITEM_FW_MARTLOCK"));
        assert!(unknown.validated().unwrap().check_against(&known).is_ok());
    }

    fn price(
        item_id: &str,
        location: MarketLocation,
        quality: u8,
        sell: Option<i64>,
    ) -> (String, MarketPrice) {
        (
            item_id.into(),
            MarketPrice {
                observation: PriceObservation {
                    location,
                    quality,
                    sell_price_min: sell,
                    sell_price_min_at: sell.map(|_| format!("2026-12-0{quality}T10:00:00.000Z")),
                    sell_price_max: None,
                    sell_price_max_at: None,
                    buy_price_min: None,
                    buy_price_min_at: None,
                    buy_price_max: None,
                    buy_price_max_at: None,
                },
                provider: "albion_data_project".into(),
                retrieved_at: "2026-12-09T10:00:00.000Z".into(),
            },
        )
    }

    #[test]
    fn cost_uses_cheapest_eligible_offer_and_counts_missing() {
        let build = Build {
            id: "b".into(),
            name: "x".into(),
            content: BuildContent::Pve,
            group_size: None,
            notes: None,
            favorite: false,
            tags: vec![],
            slots: vec![
                BuildSlot {
                    slot: EquipmentSlot::MainHand,
                    item_id: "T4_2H_BOW".into(),
                    quality: 2,
                    item: None,
                },
                BuildSlot {
                    slot: EquipmentSlot::Head,
                    item_id: "T4_HEAD_PLATE_SET1".into(),
                    quality: 1,
                    item: None,
                },
            ],
            created_at: String::new(),
            updated_at: String::new(),
        };
        let mut prices: HashMap<String, Vec<MarketPrice>> = HashMap::new();
        for (id, p) in [
            price("T4_2H_BOW", MarketLocation::BlackMarket, 3, Some(100)), // not buyable
            price("T4_2H_BOW", MarketLocation::Lymhurst, 1, Some(500)),    // quality too low
            price("T4_2H_BOW", MarketLocation::Martlock, 3, Some(9000)),
            price("T4_2H_BOW", MarketLocation::Caerleon, 2, Some(8000)),
            price("T4_HEAD_PLATE_SET1", MarketLocation::Caerleon, 1, None),
        ] {
            prices.entry(id).or_default().push(p);
        }
        let cost = estimate_cost(&build, Region::Europe, &prices);
        assert_eq!(cost.lines[0].unit_price, Some(8000));
        assert_eq!(cost.lines[0].location, Some(MarketLocation::Caerleon));
        assert_eq!(cost.lines[0].offer_quality, Some(2));
        assert_eq!(cost.lines[1].unit_price, None, "unknown stays unknown, never zero");
        assert_eq!((cost.known_total, cost.missing), (8000, 1));
        assert_eq!(cost.retrieved_at.as_deref(), Some("2026-12-09T10:00:00.000Z"));
    }
}
