//! Turns the stream of game events into updates worth storing: the character's purse and the
//! content of each bank tab when it is opened. Pure state machine, fed by the capture thread.

use std::collections::HashMap;

use crate::{
    domain::game::{BankItem, CaptureUpdate, MONEY_SCALE},
    infrastructure::capture::albion::GameEvent,
};

/// Item objects remembered at most (a zone with many players can describe many items).
const MAX_ITEMS: usize = 50_000;
/// Equipment of other objects kept until the join says which one is the player.
const MAX_EQUIPMENT: usize = 5_000;
/// Containers logged per opened bank when they do not match it.
const MAX_DIAGNOSTICS: u32 = 12;

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[derive(Debug, Clone)]
struct Vault {
    building: i64,
    zone_id: String,
    tab_ids: Vec<Vec<u8>>,
    tab_names: Vec<String>,
}

#[derive(Default)]
pub struct CaptureTracker {
    character: Option<String>,
    /// The player's object in the current zone.
    object_id: Option<i64>,
    fame: Option<i64>,
    /// Equipment seen per object in the current zone (the player's may come before the join).
    equipment: HashMap<i64, Vec<i64>>,
    diagnostics: u32,
    items: HashMap<i64, BankItem>,
    vault: Option<Vault>,
}

fn whole(raw: i64) -> i64 {
    raw.max(0) / MONEY_SCALE
}

fn worn(character: &str, items: Vec<i64>) -> CaptureUpdate {
    CaptureUpdate::Equipment {
        character: character.to_owned(),
        items: items.into_iter().take(10).map(|i| (i > 0).then_some(i)).collect(),
    }
}

impl CaptureTracker {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn handle(&mut self, event: GameEvent) -> Vec<CaptureUpdate> {
        match event {
            GameEvent::Joined { character, object_id, silver, gold, fame, vitals } => {
                if self.character.as_deref() != Some(character.as_str()) {
                    // Another character: nothing seen before belongs to it.
                    self.items.clear();
                    self.vault = None;
                }
                self.character = Some(character.clone());
                self.fame = fame.map(whole);
                self.object_id = object_id;
                let mut updates = vec![CaptureUpdate::Character {
                    name: character.clone(),
                    silver: whole(silver),
                    gold: gold.map(whole),
                    fame: self.fame,
                    vitals,
                }];
                if let Some(items) = object_id.and_then(|id| self.equipment.remove(&id)) {
                    updates.push(worn(&character, items));
                }
                // Object numbers belong to the zone just left.
                self.equipment.clear();
                updates
            }
            GameEvent::Equipment { object_id, items } => match &self.character {
                Some(name) if self.object_id == Some(object_id) => vec![worn(name, items)],
                _ => {
                    if self.equipment.len() >= MAX_EQUIPMENT {
                        self.equipment.clear();
                    }
                    self.equipment.insert(object_id, items);
                    Vec::new()
                }
            },
            GameEvent::Money { silver, gold } => match &self.character {
                Some(name) => vec![CaptureUpdate::Character {
                    name: name.clone(),
                    silver: whole(silver),
                    gold: gold.map(whole),
                    fame: self.fame,
                    vitals: None,
                }],
                // Basile started mid-session: the next zone change will say who is playing.
                None => Vec::new(),
            },
            GameEvent::Item { object_id, game_index, quantity, quality, unit_value } => {
                if self.items.len() >= MAX_ITEMS {
                    self.items.clear();
                }
                self.items.insert(
                    object_id,
                    BankItem {
                        game_index: Some(game_index),
                        quantity,
                        quality,
                        unit_value: unit_value.map(whole),
                    },
                );
                Vec::new()
            }
            GameEvent::BankVault { building, zone_id, tab_ids, tab_names } => {
                log::info!(
                    "bank opened: object {building}, zone {zone_id}, tabs {:?} {:?}",
                    tab_ids.iter().map(|id| hex(id)).collect::<Vec<_>>(),
                    tab_names
                );
                self.vault = Some(Vault { building, zone_id, tab_ids, tab_names });
                self.diagnostics = 0;
                Vec::new()
            }
            GameEvent::Container { owner, container_ids, slots } => {
                let (Some(vault), Some(character)) = (&self.vault, &self.character) else {
                    return Vec::new();
                };
                let tab = vault.tab_ids.iter().position(|id| container_ids.contains(id));
                if owner != vault.building || tab.is_none() {
                    // Rare and bounded: explains a bank that is not recorded.
                    if self.diagnostics < MAX_DIAGNOSTICS {
                        self.diagnostics += 1;
                        log::info!(
                            "container not matched to the bank: owner {owner} (bank {}), ids {:?}, \
                             {} slots",
                            vault.building,
                            container_ids.iter().map(|id| hex(id)).collect::<Vec<_>>(),
                            slots.len()
                        );
                    }
                    return Vec::new();
                }
                let Some(tab_index) = tab else { return Vec::new() };
                let items = slots
                    .iter()
                    .filter(|id| **id != 0)
                    .map(|id| {
                        self.items.get(id).cloned().unwrap_or(BankItem {
                            game_index: None,
                            quantity: 1,
                            quality: None,
                            unit_value: None,
                        })
                    })
                    .collect();
                vec![CaptureUpdate::BankTab {
                    character: character.clone(),
                    zone_id: vault.zone_id.clone(),
                    tab_index: tab_index as u32,
                    tab_name: vault.tab_names.get(tab_index).cloned(),
                    items,
                }]
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn joined(name: &str) -> GameEvent {
        GameEvent::Joined {
            character: name.into(),
            object_id: Some(355),
            silver: 85_082_648_241,
            gold: Some(500_000),
            fame: Some(414_695_989_311),
            vitals: None,
        }
    }

    #[test]
    fn the_players_equipment_is_kept_even_when_sent_before_the_join() {
        let mut t = CaptureTracker::new();
        let gear = |id| GameEvent::Equipment {
            object_id: id,
            items: vec![0, 0, 0, 0, 0, 2898, 0, 3041, 0, 0],
        };
        // Before the join: another player (7) and the player (355).
        assert!(t.handle(gear(7)).is_empty());
        assert!(t.handle(gear(355)).is_empty());
        let u = t.handle(joined("Basilus"));
        assert_eq!(u.len(), 2);
        let CaptureUpdate::Equipment { character, items } = &u[1] else { panic!("{u:?}") };
        assert_eq!(character, "Basilus");
        assert_eq!(items[5], Some(2898));
        assert_eq!(items[0], None, "0 is an empty slot");
        // After the join: only the player's own changes count.
        assert!(t.handle(gear(7)).is_empty());
        assert_eq!(t.handle(gear(355)).len(), 1);
    }

    fn item(object_id: i64, quantity: i64, value: Option<i64>) -> GameEvent {
        GameEvent::Item {
            object_id,
            game_index: 3041,
            quantity,
            quality: Some(2),
            unit_value: value,
        }
    }

    fn vault() -> GameEvent {
        GameEvent::BankVault {
            building: 82,
            zone_id: "3007".into(),
            tab_ids: vec![vec![1; 16], vec![2; 16]],
            tab_names: vec!["Stuffs".into(), "Main".into()],
        }
    }

    #[test]
    fn purse_follows_join_then_money_updates() {
        let mut t = CaptureTracker::new();
        // Money before any join: the character is unknown, nothing is attributed.
        assert!(t.handle(GameEvent::Money { silver: 10_000, gold: None }).is_empty());
        let u = t.handle(joined("Basilus"));
        assert_eq!(
            u,
            vec![CaptureUpdate::Character {
                name: "Basilus".into(),
                silver: 8_508_264,
                gold: Some(50),
                fame: Some(41_469_598),
                vitals: None,
            }]
        );
        let u =
            t.handle(GameEvent::Money { silver: 85_082_648_241 + 7_350_000, gold: Some(500_000) });
        assert!(matches!(&u[0], CaptureUpdate::Character { silver: 8_508_999, .. }));
    }

    #[test]
    fn opening_a_bank_tab_lists_its_items_with_values() {
        let mut t = CaptureTracker::new();
        t.handle(joined("Basilus"));
        t.handle(item(10, 1, Some(1_547_695_323)));
        t.handle(item(11, 4, Some(6_183_788)));
        t.handle(vault());
        let u = t.handle(GameEvent::Container {
            owner: 82,
            container_ids: vec![vec![2; 16], vec![7; 16]],
            slots: vec![10, 0, 11, 99],
        });
        let [CaptureUpdate::BankTab { character, zone_id, tab_index, tab_name, items }] = &u[..]
        else {
            panic!("{u:?}")
        };
        assert_eq!((character.as_str(), zone_id.as_str(), *tab_index), ("Basilus", "3007", 1));
        assert_eq!(tab_name.as_deref(), Some("Main"));
        assert_eq!(items.len(), 3, "empty slot skipped");
        assert_eq!(items[0].unit_value, Some(154_769));
        assert_eq!(items[1].quantity, 4);
        assert_eq!(items[2].game_index, None, "never described: unknown, not invented");
    }

    fn guid(hex: &str) -> Vec<u8> {
        (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect()
    }

    #[test]
    fn a_bank_tab_is_found_by_its_private_container_as_in_game() {
        // Ids logged in game: the bank lists its tabs, each tab's content arrives in a
        // container whose own id differs and whose private id is the tab.
        let mut t = CaptureTracker::new();
        t.handle(joined("Basilus"));
        t.handle(item(10, 2, Some(6_183_788)));
        t.handle(GameEvent::BankVault {
            building: 82,
            zone_id: "3007".into(),
            tab_ids: vec![
                guid("ad2d487c553bcb4f8b3d225e45adb625"),
                guid("d225eb7dd8b37d4ca0fa2778d2eb0bd9"),
            ],
            tab_names: vec!["Stuffs".into(), "@BUILDINGS_T1_BANK".into()],
        });
        let u = t.handle(GameEvent::Container {
            owner: 82,
            container_ids: vec![
                guid("d225eb7dd8b37d4ca0fa2778d2eb0bd9"),
                guid("8d0e166088a4f14dacb1611d11eeeb50"),
            ],
            slots: vec![10, 0, 0],
        });
        let [CaptureUpdate::BankTab { tab_index, items, .. }] = &u[..] else { panic!("{u:?}") };
        assert_eq!((*tab_index, items.len()), (1, 1));
        assert_eq!(items[0].unit_value, Some(618));
    }

    #[test]
    fn other_containers_and_other_characters_are_ignored() {
        let mut t = CaptureTracker::new();
        t.handle(joined("Basilus"));
        t.handle(vault());
        let other =
            GameEvent::Container { owner: 5, container_ids: vec![vec![1; 16]], slots: vec![1] };
        assert!(t.handle(other).is_empty());
        let unknown_tab =
            GameEvent::Container { owner: 82, container_ids: vec![vec![9; 16]], slots: vec![1] };
        assert!(t.handle(unknown_tab).is_empty());
        // Switching character forgets the bank seen by the previous one.
        t.handle(joined("Alt42"));
        let tab =
            GameEvent::Container { owner: 82, container_ids: vec![vec![1; 16]], slots: vec![1] };
        assert!(t.handle(tab).is_empty());
    }
}
