//! Turns the stream of game events into updates worth storing: the character's purse and the
//! content of each bank tab when it is opened. Pure state machine, fed by the capture thread.

use std::collections::HashMap;

use crate::{
    domain::game::{BankItem, CaptureUpdate, MONEY_SCALE, Vitals},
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
    guild: bool,
}

#[derive(Default)]
pub struct CaptureTracker {
    character: Option<String>,
    /// The player's object in the current zone.
    object_id: Option<i64>,
    fame: Option<i64>,
    silver: Option<i64>,
    /// Equipment seen per object in the current zone (the player's may come before the join).
    equipment: HashMap<i64, Vec<i64>>,
    /// What the player wears: item numbers and worn objects, both in slot order.
    gear: Option<Vec<i64>>,
    worn_objects: Vec<i64>,
    bag_id: Option<Vec<u8>>,
    /// Last item object described: a pick-up describes the item, then puts it in the bag.
    last_described: Option<i64>,
    diagnostics: u32,
    items: HashMap<i64, BankItem>,
    vault: Option<Vault>,
}

fn whole(raw: i64) -> i64 {
    raw.max(0) / MONEY_SCALE
}

impl CaptureTracker {
    pub fn new() -> Self {
        Self::default()
    }

    /// The worn gear, with each object's description when the game gave one (else the value of
    /// another object of the same item seen in the zone, else unknown).
    fn worn(&self, character: &str) -> Option<CaptureUpdate> {
        let gear = self.gear.as_ref()?;
        let gear: Vec<i64> = gear.iter().copied().take(10).collect();
        let detail = gear
            .iter()
            .enumerate()
            .map(|(slot, &index)| {
                if index <= 0 {
                    return None;
                }
                let worn = self
                    .worn_objects
                    .get(slot)
                    .and_then(|id| self.items.get(id))
                    .filter(|i| i.game_index == Some(index));
                let same_item = || {
                    self.items
                        .values()
                        .filter(|i| i.game_index == Some(index) && i.unit_value.is_some())
                        .max_by_key(|i| i.quality)
                };
                Some(match worn.or_else(same_item) {
                    Some(item) => BankItem { quantity: item.quantity.max(1), ..item.clone() },
                    None => BankItem {
                        game_index: Some(index),
                        quantity: 1,
                        quality: None,
                        unit_value: None,
                    },
                })
            })
            .collect();
        Some(CaptureUpdate::Equipment {
            character: character.to_owned(),
            items: gear.into_iter().map(|i| (i > 0).then_some(i)).collect(),
            detail,
        })
    }

    fn purse(
        &self,
        name: &str,
        gold: Option<i64>,
        vitals: Option<Vitals>,
    ) -> Option<CaptureUpdate> {
        Some(CaptureUpdate::Character {
            name: name.to_owned(),
            silver: self.silver?,
            gold,
            fame: self.fame,
            vitals,
        })
    }

    pub fn handle(&mut self, event: GameEvent) -> Vec<CaptureUpdate> {
        match event {
            GameEvent::Joined {
                character,
                object_id,
                silver,
                gold,
                fame,
                vitals,
                worn_objects,
                bag_id,
            } => {
                if self.character.as_deref() != Some(character.as_str()) {
                    // Another character: nothing seen before belongs to it.
                    self.items.clear();
                    self.vault = None;
                    self.gear = None;
                }
                self.character = Some(character.clone());
                self.fame = fame.map(whole);
                self.silver = Some(whole(silver));
                self.object_id = object_id;
                self.worn_objects = worn_objects;
                self.bag_id = bag_id;
                let mut updates: Vec<CaptureUpdate> =
                    self.purse(&character, gold.map(whole), vitals).into_iter().collect();
                if let Some(items) = object_id.and_then(|id| self.equipment.remove(&id)) {
                    self.gear = Some(items);
                }
                updates.extend(self.worn(&character));
                // Object numbers belong to the zone just left.
                self.equipment.clear();
                updates
            }
            GameEvent::Equipment { object_id, items } => match self.character.clone() {
                Some(name) if self.object_id == Some(object_id) => {
                    self.gear = Some(items);
                    self.worn(&name).into_iter().collect()
                }
                _ => {
                    if self.equipment.len() >= MAX_EQUIPMENT {
                        self.equipment.clear();
                    }
                    self.equipment.insert(object_id, items);
                    Vec::new()
                }
            },
            GameEvent::Money { silver, gold } => match self.character.clone() {
                Some(name) => {
                    self.silver = Some(whole(silver));
                    self.purse(&name, gold.map(whole), None).into_iter().collect()
                }
                // Basile started mid-session: the next zone change will say who is playing.
                None => Vec::new(),
            },
            GameEvent::Fame { object_id, total } => match self.character.clone() {
                Some(name) if self.object_id == Some(object_id) => {
                    self.fame = Some(whole(total));
                    self.purse(&name, None, None).into_iter().collect()
                }
                _ => Vec::new(),
            },
            GameEvent::SilverLooted { looter, amount } => match &self.character {
                Some(name) if *name == looter => vec![CaptureUpdate::SilverLooted {
                    character: name.clone(),
                    amount: whole(amount),
                }],
                _ => Vec::new(),
            },
            GameEvent::InventoryPut { object_id, container_id } => {
                let picked_up = self.bag_id.as_deref() == Some(container_id.as_slice())
                    && self.last_described == Some(object_id)
                    && !self.worn_objects.contains(&object_id);
                match (&self.character, self.items.get(&object_id)) {
                    (Some(name), Some(item)) if picked_up => vec![CaptureUpdate::ItemLooted {
                        character: name.clone(),
                        item: item.clone(),
                    }],
                    _ => Vec::new(),
                }
            }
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
                self.last_described = Some(object_id);
                // A worn object just described: its value completes the gear.
                match self.character.clone() {
                    Some(name) if self.worn_objects.contains(&object_id) => {
                        self.worn(&name).into_iter().collect()
                    }
                    _ => Vec::new(),
                }
            }
            GameEvent::BankVault { building, zone_id, tab_ids, tab_names, guild } => {
                log::info!(
                    "{} opened: object {building}, zone {zone_id}, tabs {:?} {:?}",
                    if guild { "guild bank" } else { "bank" },
                    tab_ids.iter().map(|id| hex(id)).collect::<Vec<_>>(),
                    tab_names
                );
                self.vault = Some(Vault { building, zone_id, tab_ids, tab_names, guild });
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
                    guild: vault.guild,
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
            worn_objects: vec![],
            bag_id: None,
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
        let CaptureUpdate::Equipment { character, items, .. } = &u[1] else { panic!("{u:?}") };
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
            guild: false,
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
        let [CaptureUpdate::BankTab { character, zone_id, tab_index, tab_name, items, guild }] =
            &u[..]
        else {
            panic!("{u:?}")
        };
        assert_eq!((character.as_str(), zone_id.as_str(), *tab_index), ("Basilus", "3007", 1));
        assert_eq!(tab_name.as_deref(), Some("Main"));
        assert!(!guild);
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
            guild: false,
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

    /// Shapes seen in game on 2026-12-09: join (worn objects, bag), fame, silver, pick-up.
    fn joined_with_gear() -> GameEvent {
        GameEvent::Joined {
            character: "Basilus".into(),
            object_id: Some(51_660),
            silver: 85_081_590_000,
            gold: None,
            fame: Some(414_724_438_311),
            vitals: None,
            worn_objects: vec![51_664, 0, 0, 0, 0, 51_665, 0, 51_663, 0, 0],
            bag_id: Some(vec![0x32; 16]),
        }
    }

    #[test]
    fn fame_and_silver_picked_up_belong_to_the_player_only() {
        let mut t = CaptureTracker::new();
        t.handle(joined_with_gear());
        let u = t.handle(GameEvent::Fame { object_id: 51_660, total: 414_729_662_811 });
        assert!(
            matches!(
                &u[..],
                [CaptureUpdate::Character { fame: Some(41_472_966), silver: 8_508_159, .. }]
            ),
            "{u:?}"
        );
        assert!(t.handle(GameEvent::Fame { object_id: 7, total: 1 }).is_empty(), "someone else");
        let u = t.handle(GameEvent::SilverLooted { looter: "Basilus".into(), amount: 1_918_350 });
        assert_eq!(
            u,
            vec![CaptureUpdate::SilverLooted { character: "Basilus".into(), amount: 191 }]
        );
        let other = GameEvent::SilverLooted { looter: "BlightMen".into(), amount: 690_000_000 };
        assert!(t.handle(other).is_empty());
    }

    #[test]
    fn an_item_described_then_put_in_the_bag_is_a_pick_up_a_move_is_not() {
        let mut t = CaptureTracker::new();
        t.handle(joined_with_gear());
        // Moved: described long before (other items were described since).
        t.handle(item(544_536, 1, Some(136_864_324)));
        t.handle(item(9, 1, None));
        let moved = GameEvent::InventoryPut { object_id: 544_536, container_id: vec![0x32; 16] };
        assert!(t.handle(moved).is_empty());
        // Picked up: described, then put in the bag at once.
        t.handle(item(51_818, 1, Some(50_000_000)));
        let picked = GameEvent::InventoryPut { object_id: 51_818, container_id: vec![0x32; 16] };
        let u = t.handle(picked);
        let [CaptureUpdate::ItemLooted { item: looted, .. }] = &u[..] else { panic!("{u:?}") };
        assert_eq!(looted.unit_value, Some(5_000));
        // Into another container (a bank, a chest): not a pick-up.
        t.handle(item(51_819, 1, Some(1)));
        let elsewhere = GameEvent::InventoryPut { object_id: 51_819, container_id: vec![9; 16] };
        assert!(t.handle(elsewhere).is_empty());
    }

    #[test]
    fn worn_gear_gets_the_value_of_each_worn_object() {
        let mut t = CaptureTracker::new();
        t.handle(GameEvent::Equipment {
            object_id: 51_660,
            items: vec![8417, 0, 0, 0, 0, 2898, 0, 3041, 0, 0],
        });
        let u = t.handle(joined_with_gear());
        let Some(CaptureUpdate::Equipment { detail, .. }) = u.last() else { panic!("{u:?}") };
        assert_eq!(detail[7].as_ref().and_then(|d| d.unit_value), None, "not described yet");
        // The worn mount is described: the gear is sent again with its value.
        let u = t.handle(GameEvent::Item {
            object_id: 51_663,
            game_index: 3041,
            quantity: 1,
            quality: Some(2),
            unit_value: Some(1_547_695_323),
        });
        let [CaptureUpdate::Equipment { detail, .. }] = &u[..] else { panic!("{u:?}") };
        assert_eq!(detail[7].as_ref().and_then(|d| d.unit_value), Some(154_769));
        assert_eq!(detail[7].as_ref().and_then(|d| d.quality), Some(2));
        assert_eq!(detail[1], None, "empty slot");
    }

    #[test]
    fn a_guild_bank_tab_is_marked_as_such() {
        let mut t = CaptureTracker::new();
        t.handle(joined("Basilus"));
        t.handle(GameEvent::BankVault {
            building: 90,
            zone_id: "3007".into(),
            tab_ids: vec![vec![4; 16]],
            tab_names: vec!["Guild".into()],
            guild: true,
        });
        let u = t.handle(GameEvent::Container {
            owner: 90,
            container_ids: vec![vec![4; 16]],
            slots: vec![],
        });
        assert!(matches!(&u[..], [CaptureUpdate::BankTab { guild: true, .. }]), "{u:?}");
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
