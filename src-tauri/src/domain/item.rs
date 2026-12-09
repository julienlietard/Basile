//! Albion item identifiers and catalogue entries.
//!
//! The game's `UniqueName` is the stable, language-independent identifier:
//! `T4_BAG` (tier 4, no enchantment), `T4_BAG@1` (enchantment 1),
//! `T4_ORE_LEVEL1@1` (enchanted resource), `UNIQUE_HIDEOUT` (no tier).
//! Quality is not part of the identifier: it is a market dimension.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

pub const MAX_ITEM_ID_LEN: usize = 96;

/// Decomposed item identifier.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ItemId {
    pub full: String,
    pub base: String,
    pub tier: Option<u8>,
    pub enchantment: u8,
}

impl ItemId {
    /// Parses and validates a `UniqueName`. Only `A-Z`, `0-9`, `_` and one `@n` suffix are allowed,
    /// which also guarantees the value is safe to put in a URL path.
    pub fn parse(raw: &str) -> AppResult<Self> {
        let invalid = || AppError::validation("itemId", "invalid item identifier");
        let full = raw.trim();
        if full.is_empty() || full.len() > MAX_ITEM_ID_LEN {
            return Err(invalid());
        }
        let (base, enchantment) = match full.split_once('@') {
            Some((base, level)) => {
                let level: u8 = level.parse().map_err(|_| invalid())?;
                if level > 4 {
                    return Err(invalid());
                }
                (base, level)
            }
            None => (full, 0),
        };
        if base.is_empty()
            || !base.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
        {
            return Err(invalid());
        }
        Ok(Self { full: full.to_owned(), base: base.to_owned(), tier: tier_of(base), enchantment })
    }
}

/// `T4_BAG` → 4. Items without a `T<n>_` prefix have no tier.
fn tier_of(base: &str) -> Option<u8> {
    let rest = base.strip_prefix('T')?;
    let (digits, _) = rest.split_once('_')?;
    let tier: u8 = digits.parse().ok()?;
    (1..=8).contains(&tier).then_some(tier)
}

/// Lower-case, accent-free form used for search (French and English only need Latin folding).
pub fn fold_for_search(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars().flat_map(char::to_lowercase) {
        match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' => out.push('a'),
            'ç' => out.push('c'),
            'è' | 'é' | 'ê' | 'ë' => out.push('e'),
            'ì' | 'í' | 'î' | 'ï' => out.push('i'),
            'ñ' => out.push('n'),
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' => out.push('o'),
            'ù' | 'ú' | 'û' | 'ü' => out.push('u'),
            'ý' | 'ÿ' => out.push('y'),
            'œ' => out.push_str("oe"),
            'æ' => out.push_str("ae"),
            'ß' => out.push_str("ss"),
            '’' | '\'' => out.push('\''),
            _ => out.push(c),
        }
    }
    out
}

/// Where an item is worn or used in a build. Keys match the game's `@slottype`
/// (except `main_hand` / `off_hand`, spelled out for readability).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EquipmentSlot {
    MainHand,
    OffHand,
    Head,
    Armor,
    Shoes,
    Cape,
    Bag,
    Mount,
    Food,
    Potion,
}

impl EquipmentSlot {
    /// Display and storage order.
    pub const ALL: [Self; 10] = [
        Self::MainHand,
        Self::OffHand,
        Self::Head,
        Self::Armor,
        Self::Shoes,
        Self::Cape,
        Self::Bag,
        Self::Mount,
        Self::Food,
        Self::Potion,
    ];

    pub fn key(self) -> &'static str {
        match self {
            Self::MainHand => "main_hand",
            Self::OffHand => "off_hand",
            Self::Head => "head",
            Self::Armor => "armor",
            Self::Shoes => "shoes",
            Self::Cape => "cape",
            Self::Bag => "bag",
            Self::Mount => "mount",
            Self::Food => "food",
            Self::Potion => "potion",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|s| s.key() == key)
    }

    /// Maps the game's `@slottype` attribute.
    pub fn from_game(slot_type: &str) -> Option<Self> {
        match slot_type {
            "mainhand" => Some(Self::MainHand),
            "offhand" => Some(Self::OffHand),
            other => Self::from_key(other).filter(|s| !matches!(s, Self::MainHand | Self::OffHand)),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogItem {
    pub item_id: String,
    pub base_id: String,
    pub tier: Option<u8>,
    pub enchantment: u8,
    pub name_en: Option<String>,
    pub name_fr: Option<String>,
    /// Equipment slot, `None` for items that cannot be equipped (resources, furniture…).
    #[serde(default)]
    pub slot: Option<EquipmentSlot>,
    /// Two-handed weapons leave no room for an off-hand.
    #[serde(default)]
    pub two_handed: bool,
    /// Base item power from the game data (normal quality, no mastery bonus); `None` if absent.
    #[serde(default)]
    pub item_power: Option<i64>,
    /// Number the game uses for this item in its network messages (`Index` in the dump).
    #[serde(default)]
    pub game_index: Option<i64>,
}

/// An area of the game world (city, bank, zone), from the community dump.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldZone {
    pub zone_id: String,
    pub name: String,
}

/// Everything the catalogue import brings.
#[derive(Debug, Clone, PartialEq)]
pub struct CatalogData {
    pub items: Vec<CatalogItem>,
    pub zones: Vec<WorldZone>,
    pub recipes: Vec<super::crafting::Recipe>,
}

impl CatalogItem {
    pub fn search_text(&self) -> String {
        let mut text = String::new();
        for part in [self.name_fr.as_deref(), self.name_en.as_deref(), Some(self.item_id.as_str())]
            .into_iter()
            .flatten()
        {
            text.push_str(&fold_for_search(part));
            text.push('\n');
        }
        text
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogStatus {
    pub item_count: i64,
    /// Items with an equipment slot. Zero with a non-empty catalogue means it predates slots.
    pub equipment_count: i64,
    /// Items with their in-game number. Zero with a non-empty catalogue means it must be
    /// updated before captured items can be named.
    pub indexed_count: i64,
    /// Items that can be crafted or refined. Zero with items: the catalogue predates recipes.
    pub recipe_count: i64,
    /// When the catalogue was last imported successfully (UTC), `None` if never.
    pub imported_at: Option<String>,
    pub source_url: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemSearch {
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub tier: Option<u8>,
    #[serde(default)]
    pub enchantment: Option<u8>,
    #[serde(default)]
    pub slot: Option<EquipmentSlot>,
    #[serde(default)]
    pub limit: Option<u32>,
}

pub const SEARCH_DEFAULT_LIMIT: u32 = 60;
pub const SEARCH_MAX_LIMIT: u32 = 200;

impl ItemSearch {
    pub fn validated(self) -> AppResult<Self> {
        if self.text.chars().count() > 100 {
            return Err(AppError::validation("text", "too long"));
        }
        if let Some(tier) = self.tier
            && !(1..=8).contains(&tier)
        {
            return Err(AppError::validation("tier", "out of range"));
        }
        if let Some(level) = self.enchantment
            && level > 4
        {
            return Err(AppError::validation("enchantment", "out of range"));
        }
        let limit = self.limit.unwrap_or(SEARCH_DEFAULT_LIMIT).clamp(1, SEARCH_MAX_LIMIT);
        Ok(Self { text: self.text.trim().to_owned(), limit: Some(limit), ..self })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_tier_and_enchantment() {
        let id = ItemId::parse("T4_BAG@1").unwrap();
        assert_eq!((id.base.as_str(), id.tier, id.enchantment), ("T4_BAG", Some(4), 1));

        let id = ItemId::parse("T8_2H_BOW").unwrap();
        assert_eq!((id.tier, id.enchantment), (Some(8), 0));

        let id = ItemId::parse("T4_ORE_LEVEL1@1").unwrap();
        assert_eq!((id.base.as_str(), id.tier, id.enchantment), ("T4_ORE_LEVEL1", Some(4), 1));

        let id = ItemId::parse("UNIQUE_HIDEOUT").unwrap();
        assert_eq!(id.tier, None);
    }

    #[test]
    fn rejects_unsafe_or_malformed_ids() {
        for raw in ["", "t4_bag", "T4_BAG@9", "T4_BAG@", "T4/../BAG", "T4 BAG", "@1", "T4_BAG@1@2"]
        {
            assert!(ItemId::parse(raw).is_err(), "{raw} should be rejected");
        }
        assert!(ItemId::parse(&"A".repeat(MAX_ITEM_ID_LEN + 1)).is_err());
    }

    #[test]
    fn slots_map_game_values_and_keys() {
        assert_eq!(EquipmentSlot::from_game("mainhand"), Some(EquipmentSlot::MainHand));
        assert_eq!(EquipmentSlot::from_game("armor"), Some(EquipmentSlot::Armor));
        assert_eq!(EquipmentSlot::from_game("main_hand"), None);
        assert_eq!(EquipmentSlot::from_game("trinket"), None);
        for slot in EquipmentSlot::ALL {
            assert_eq!(EquipmentSlot::from_key(slot.key()), Some(slot));
            let json = serde_json::to_string(&slot).unwrap();
            assert_eq!(json, format!("\"{}\"", slot.key()));
        }
    }

    #[test]
    fn folds_accents_and_case() {
        assert_eq!(fold_for_search("Épée large de l’Élu"), "epee large de l'elu");
        assert_eq!(fold_for_search("Cœur"), "coeur");
    }

    #[test]
    fn search_is_validated_and_limited() {
        let s = ItemSearch { text: "  sac ".into(), limit: Some(10_000), ..Default::default() };
        let s = s.validated().unwrap();
        assert_eq!(s.text, "sac");
        assert_eq!(s.limit, Some(SEARCH_MAX_LIMIT));
        assert!(ItemSearch { tier: Some(9), ..Default::default() }.validated().is_err());
    }
}
