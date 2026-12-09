//! Player data read from the game's own traffic (passive capture, opt-in): purse and banks.
//! Silver amounts are whole silver here (the game sends them ×10 000).

use serde::{Deserialize, Serialize};

use super::item::{CatalogItem, EquipmentSlot};

/// The game sends money and values multiplied by this.
pub const MONEY_SCALE: i64 = 10_000;

/// One stack in a bank tab, as seen in game.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BankItem {
    /// In-game item number; `None` when the item was not described by the game.
    pub game_index: Option<i64>,
    pub quantity: i64,
    pub quality: Option<u8>,
    /// Game's estimated value of one unit (whole silver); `None` for untradable items.
    pub unit_value: Option<i64>,
}

impl BankItem {
    pub fn total_value(&self) -> Option<i64> {
        self.unit_value.map(|v| v.saturating_mul(self.quantity))
    }
}

/// Known total and number of stacks without a value: a total is never presented as complete
/// when some items have no value.
pub fn items_value(items: &[BankItem]) -> (i64, usize) {
    let known = items.iter().filter_map(BankItem::total_value).sum();
    let unknown = items.iter().filter(|i| i.unit_value.is_none()).count();
    (known, unknown)
}

/// Slot of each position of the game's equipment list.
pub const GAME_EQUIPMENT_ORDER: [EquipmentSlot; 10] = [
    EquipmentSlot::MainHand,
    EquipmentSlot::OffHand,
    EquipmentSlot::Head,
    EquipmentSlot::Armor,
    EquipmentSlot::Shoes,
    EquipmentSlot::Bag,
    EquipmentSlot::Cape,
    EquipmentSlot::Mount,
    EquipmentSlot::Potion,
    EquipmentSlot::Food,
];

/// Health and energy when the character entered its current zone.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Vitals {
    pub health: i64,
    pub health_max: i64,
    pub energy: i64,
    pub energy_max: i64,
}

/// What the capture learnt, to be stored for the matching profile.
#[derive(Debug, Clone, PartialEq)]
pub enum CaptureUpdate {
    Character {
        name: String,
        silver: i64,
        gold: Option<i64>,
        fame: Option<i64>,
        vitals: Option<Vitals>,
    },
    /// Equipped item numbers in the game's order (`GAME_EQUIPMENT_ORDER`), `None` = empty slot.
    Equipment { character: String, items: Vec<Option<i64>> },
    BankTab {
        character: String,
        zone_id: String,
        tab_index: u32,
        tab_name: Option<String>,
        items: Vec<BankItem>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterGameState {
    pub silver: i64,
    pub gold: Option<i64>,
    pub fame: Option<i64>,
    pub vitals: Option<Vitals>,
    pub observed_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EquippedItemView {
    pub slot: EquipmentSlot,
    pub game_index: i64,
    /// Catalogue entry, `None` when the catalogue does not know this number.
    pub item: Option<CatalogItem>,
}

/// What the character wore the last time the game said so (empty slots left out).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EquipmentView {
    pub observed_at: String,
    pub items: Vec<EquippedItemView>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BankItemView {
    #[serde(flatten)]
    pub stack: BankItem,
    /// Catalogue entry for the in-game number, `None` when unknown to the catalogue.
    pub item: Option<CatalogItem>,
    pub total_value: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BankTabView {
    pub tab_index: u32,
    pub tab_name: Option<String>,
    pub observed_at: String,
    pub items: Vec<BankItemView>,
    pub known_value: i64,
    pub unknown_items: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BankView {
    pub zone_id: String,
    /// Area name from the catalogue (e.g. "Bank of Martlock"), `None` if unknown.
    pub zone_name: Option<String>,
    pub tabs: Vec<BankTabView>,
    pub known_value: i64,
    pub unknown_items: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameOverview {
    pub profile_id: String,
    pub character: Option<CharacterGameState>,
    pub equipment: Option<EquipmentView>,
    pub banks: Vec<BankView>,
    pub bank_value: i64,
    pub bank_unknown_items: usize,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_are_per_unit_and_unknown_items_are_counted() {
        let items = vec![
            BankItem { game_index: Some(1), quantity: 4, quality: None, unit_value: Some(618) },
            BankItem { game_index: Some(2), quantity: 2, quality: None, unit_value: None },
            BankItem {
                game_index: Some(3),
                quantity: 1,
                quality: Some(2),
                unit_value: Some(154_769),
            },
        ];
        assert_eq!(items_value(&items), (4 * 618 + 154_769, 1));
        assert_eq!(items_value(&[]), (0, 0));
    }
}
