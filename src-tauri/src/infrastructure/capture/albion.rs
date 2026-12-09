//! Albion Online messages Basile understands, turned into plain game events.
//! Codes and fields verified on real traffic on 2026-12-09 (they can change with game updates;
//! the community list in AlbionOnline-StatisticsAnalysis gave the names to look for).
//! Money and values are sent ×10 000 by the game; they are kept raw here.

use super::photon::{Message, Value};
use crate::domain::game::Vitals;

/// Albion's own codes: parameter 252 of events, parameter 253 of operations.
pub mod codes {
    pub const JOIN_OPERATION: i64 = 2;
    pub const NEW_EQUIPMENT_ITEM: i64 = 30;
    pub const NEW_SIMPLE_ITEM: i64 = 32;
    pub const INVENTORY_PUT_ITEM: i64 = 26;
    pub const UPDATE_MONEY: i64 = 81;
    pub const UPDATE_FAME: i64 = 82;
    pub const GRABBED_LOOT: i64 = 278;
    pub const GUILD_VAULT_INFO: i64 = 412;
    pub const CHARACTER_EQUIPMENT_CHANGED: i64 = 90;
    pub const ATTACH_ITEM_CONTAINER: i64 = 99;
    pub const BANK_VAULT_INFO: i64 = 413;
}

#[derive(Debug, Clone, PartialEq)]
pub enum GameEvent {
    /// Server answer to joining a zone (login or zone change): who is playing and their purse.
    Joined {
        character: String,
        /// The player's object in this zone: equipment events name it.
        object_id: Option<i64>,
        silver: i64,
        gold: Option<i64>,
        fame: Option<i64>,
        vitals: Option<Vitals>,
        /// Objects worn, in the game's slot order (param 52): their descriptions carry values.
        worn_objects: Vec<i64>,
        /// The player's bag (param 54): items entering it are picked up or moved.
        bag_id: Option<Vec<u8>>,
    },
    /// The player's total fame after a gain (raw, ×10 000).
    Fame { object_id: i64, total: i64 },
    /// Someone picked up silver (raw, ×10 000) from a body or chest.
    SilverLooted { looter: String, amount: i64 },
    /// An item object was put in a container (picked up, moved or restocked).
    InventoryPut { object_id: i64, container_id: Vec<u8> },
    /// A character's equipped items changed: in-game item numbers in the game's slot order
    /// (main hand, off hand, head, armour, shoes, bag, cape, mount, potion, food), 0 = empty.
    Equipment { object_id: i64, items: Vec<i64> },
    /// The local player's purse changed.
    Money { silver: i64, gold: Option<i64> },
    /// An item object became known (in a container the player can see).
    Item {
        object_id: i64,
        game_index: i64,
        quantity: i64,
        quality: Option<u8>,
        /// Game's estimated market value of one unit, raw (×10 000); absent for untradables.
        unit_value: Option<i64>,
    },
    /// A bank (or the guild bank) was opened: where it is and its tabs (container ids, names).
    BankVault {
        building: i64,
        zone_id: String,
        tab_ids: Vec<Vec<u8>>,
        tab_names: Vec<String>,
        /// Guild bank: same message shape (reference), not verified in game yet.
        guild: bool,
    },
    /// A container's content: the item object in each slot (0 = empty slot). It carries two
    /// ids: the container (param 1) and its private container (param 2); a bank tab is named
    /// by the private one (verified in game on 2026-12-09).
    Container { owner: i64, container_ids: Vec<Vec<u8>>, slots: Vec<i64> },
}

fn int(params: &super::photon::Params, key: u8) -> Option<i64> {
    params.get(&key).and_then(Value::as_i64)
}

fn whole_number(params: &super::photon::Params, key: u8) -> Option<i64> {
    let v = params.get(&key)?.as_f64()?;
    (v.is_finite() && v >= 0.0).then(|| v.round() as i64)
}

/// Health (parameters 11 / 12) and energy (16 / 17), current and maximum.
fn vitals(params: &super::photon::Params) -> Option<Vitals> {
    let vitals = Vitals {
        health: whole_number(params, 11)?,
        health_max: whole_number(params, 12)?,
        energy: whole_number(params, 16)?,
        energy_max: whole_number(params, 17)?,
    };
    (vitals.health_max > 0 && vitals.energy_max > 0).then_some(vitals)
}

fn bytes(params: &super::photon::Params, key: u8) -> Option<&[u8]> {
    match params.get(&key)? {
        Value::Bytes(b) => Some(b),
        _ => None,
    }
}

fn strings(params: &super::photon::Params, key: u8) -> Vec<String> {
    match params.get(&key) {
        Some(Value::Array(items)) => {
            items.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect()
        }
        _ => Vec::new(),
    }
}

/// The event Basile cares about in this message, if any.
pub fn game_event(message: &Message) -> Option<GameEvent> {
    match message {
        Message::Response { return_code: 0, params, .. }
            if int(params, 253) == Some(codes::JOIN_OPERATION) =>
        {
            Some(GameEvent::Joined {
                character: params.get(&2)?.as_str()?.to_owned(),
                object_id: int(params, 0),
                silver: int(params, 33)?,
                gold: int(params, 34),
                fame: int(params, 35),
                vitals: vitals(params),
                worn_objects: params.get(&52).and_then(Value::as_i64_list).unwrap_or_default(),
                bag_id: bytes(params, 54).filter(|b| b.len() == 16).map(<[u8]>::to_vec),
            })
        }
        Message::Event { params, .. } => match int(params, 252)? {
            codes::CHARACTER_EQUIPMENT_CHANGED => Some(GameEvent::Equipment {
                object_id: int(params, 0)?,
                items: params.get(&2)?.as_i64_list()?,
            }),
            codes::UPDATE_FAME => {
                Some(GameEvent::Fame { object_id: int(params, 0)?, total: int(params, 1)? })
            }
            // Silver form only (param 3 = true); picked-up items are seen entering the bag.
            codes::GRABBED_LOOT if params.get(&3) == Some(&Value::Bool(true)) => {
                Some(GameEvent::SilverLooted {
                    looter: params.get(&2)?.as_str()?.to_owned(),
                    amount: int(params, 5)?,
                })
            }
            codes::INVENTORY_PUT_ITEM => Some(GameEvent::InventoryPut {
                object_id: int(params, 0)?,
                container_id: bytes(params, 2)?.to_vec(),
            }),
            codes::UPDATE_MONEY => {
                Some(GameEvent::Money { silver: int(params, 1)?, gold: int(params, 2) })
            }
            code @ (codes::NEW_EQUIPMENT_ITEM | codes::NEW_SIMPLE_ITEM) => Some(GameEvent::Item {
                object_id: int(params, 0)?,
                game_index: int(params, 1)?,
                quantity: int(params, 2).unwrap_or(1).max(1),
                quality: (code == codes::NEW_EQUIPMENT_ITEM)
                    .then(|| int(params, 7))
                    .flatten()
                    .and_then(|q| u8::try_from(q).ok())
                    .filter(|q| (1..=5).contains(q)),
                unit_value: int(params, 4).filter(|v| *v > 0),
            }),
            code @ (codes::BANK_VAULT_INFO | codes::GUILD_VAULT_INFO) => {
                // "<guid>@<zone>": the zone number names the bank (e.g. 3007 = Bank of Martlock).
                let location = params.get(&1)?.as_str()?;
                let zone_id = location.rsplit_once('@').map_or(location, |(_, z)| z).to_owned();
                Some(GameEvent::BankVault {
                    building: int(params, 0)?,
                    zone_id,
                    tab_ids: bytes(params, 2)
                        .map(|b| b.as_chunks::<16>().0.iter().map(|c| c.to_vec()).collect())
                        .unwrap_or_default(),
                    tab_names: strings(params, 3),
                    guild: code == codes::GUILD_VAULT_INFO,
                })
            }
            codes::ATTACH_ITEM_CONTAINER => Some(GameEvent::Container {
                owner: int(params, 0)?,
                container_ids: [2, 1]
                    .into_iter()
                    .filter_map(|key| bytes(params, key))
                    .filter(|id| !id.is_empty())
                    .map(<[u8]>::to_vec)
                    .collect(),
                slots: params.get(&3)?.as_i64_list()?,
            }),
            _ => None,
        },
        _ => None,
    }
}

/// Logs the shape of a bank message Basile failed to read (parameter numbers and value kinds),
/// so a game update that moves things is visible in the log.
pub fn explain_unread_bank(message: &Message, understood: bool) {
    if understood {
        return;
    }
    let Message::Event { params, .. } = message else { return };
    if !matches!(int(params, 252), Some(codes::BANK_VAULT_INFO | codes::GUILD_VAULT_INFO)) {
        return;
    }
    let mut shape: Vec<String> = params
        .iter()
        .map(|(k, v)| {
            let kind = match v {
                Value::Bytes(b) => format!("bytes[{}]", b.len()),
                Value::Array(items) => format!(
                    "array[{}] of {}",
                    items.len(),
                    items.first().map_or(String::from("nothing"), |i| format!("{i:?}")
                        .chars()
                        .take(40)
                        .collect::<String>())
                ),
                Value::Str(s) => format!("text({s})"),
                other => format!("{other:?}").chars().take(40).collect(),
            };
            format!("{k}={kind}")
        })
        .collect();
    shape.sort();
    log::info!("bank message not understood: {}", shape.join(", "));
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    fn params(list: Vec<(u8, Value)>) -> HashMap<u8, Value> {
        list.into_iter().collect()
    }

    #[test]
    fn reads_join_money_items_and_bank_as_seen_in_game() {
        // Shapes recorded on 2026-12-09 (values replaced).
        let join = Message::Response {
            code: 1,
            return_code: 0,
            params: params(vec![
                (0, Value::Short(355)),
                (2, Value::Str("Basilus".into())),
                (11, Value::Float(1180.4)),
                (12, Value::Float(1200.0)),
                (16, Value::Float(120.0)),
                (17, Value::Float(120.0)),
                (33, Value::Long(85_082_648_241)),
                (34, Value::Int(500_000)),
                (35, Value::Long(414_695_989_311)),
                (52, Value::Array([356, 0, 357].map(Value::Int).to_vec())),
                (54, Value::Bytes(vec![0x32; 16])),
                (253, Value::Short(2)),
            ]),
        };
        assert_eq!(
            game_event(&join),
            Some(GameEvent::Joined {
                character: "Basilus".into(),
                object_id: Some(355),
                silver: 85_082_648_241,
                gold: Some(500_000),
                fame: Some(414_695_989_311),
                vitals: Some(Vitals {
                    health: 1180,
                    health_max: 1200,
                    energy: 120,
                    energy_max: 120
                }),
                worn_objects: vec![356, 0, 357],
                bag_id: Some(vec![0x32; 16]),
            })
        );

        let gear = Message::Event {
            code: 1,
            params: params(vec![
                (0, Value::Short(355)),
                (1, Value::Int(16_522_087)),
                (2, Value::Array([0, 0, 0, 0, 0, 2898, 0, 3041, 0, 0].map(Value::Short).to_vec())),
                (252, Value::Short(90)),
            ]),
        };
        assert_eq!(
            game_event(&gear),
            Some(GameEvent::Equipment {
                object_id: 355,
                items: vec![0, 0, 0, 0, 0, 2898, 0, 3041, 0, 0]
            })
        );

        let money = Message::Event {
            code: 1,
            params: params(vec![
                (0, Value::Int(292_320)),
                (1, Value::Long(85_075_294_641)),
                (2, Value::Int(500_000)),
                (252, Value::Short(81)),
            ]),
        };
        assert_eq!(
            game_event(&money),
            Some(GameEvent::Money { silver: 85_075_294_641, gold: Some(500_000) })
        );

        let equipment = Message::Event {
            code: 1,
            params: params(vec![
                (0, Value::Int(292_323)),
                (1, Value::Int(3041)),
                (2, Value::Int(1)),
                (4, Value::Long(1_547_695_323)),
                (7, Value::Int(2)),
                (252, Value::Short(30)),
            ]),
        };
        assert_eq!(
            game_event(&equipment),
            Some(GameEvent::Item {
                object_id: 292_323,
                game_index: 3041,
                quantity: 1,
                quality: Some(2),
                unit_value: Some(1_547_695_323),
            })
        );

        let untradable = Message::Event {
            code: 1,
            params: params(vec![
                (0, Value::Int(5)),
                (1, Value::Int(511)),
                (2, Value::Int(2)),
                (252, Value::Short(32)),
            ]),
        };
        assert!(matches!(
            game_event(&untradable),
            Some(GameEvent::Item { quality: None, unit_value: None, quantity: 2, .. })
        ));

        let mut ids = vec![1u8; 16];
        ids.extend([2u8; 16]);
        let vault = Message::Event {
            code: 1,
            params: params(vec![
                (0, Value::Int(82)),
                (1, Value::Str("6466931c-65a1-4c5d-870b-8724cf2611dc@3007".into())),
                (2, Value::Bytes(ids)),
                (3, Value::Array(vec![Value::Str("Stuffs".into()), Value::Str("Main".into())])),
                (252, Value::Short(413)),
            ]),
        };
        let Some(GameEvent::BankVault { building, zone_id, tab_ids, tab_names, guild: false }) =
            game_event(&vault)
        else {
            panic!()
        };
        assert_eq!((building, zone_id.as_str(), tab_ids.len()), (82, "3007", 2));
        assert_eq!(tab_names, vec!["Stuffs", "Main"]);

        let container = Message::Event {
            code: 1,
            params: params(vec![
                (0, Value::Int(82)),
                (1, Value::Bytes(vec![7u8; 16])),
                (2, Value::Bytes(vec![2u8; 16])),
                (3, Value::Array(vec![Value::Int(297_627), Value::Int(0), Value::Int(297_678)])),
                (252, Value::Short(99)),
            ]),
        };
        assert!(matches!(
            game_event(&container),
            Some(GameEvent::Container { owner: 82, ref slots, ref container_ids })
                if slots == &[297_627, 0, 297_678] && container_ids == &[vec![2u8; 16], vec![7u8; 16]]
        ));
    }

    #[test]
    fn reads_fame_silver_picked_up_pick_ups_and_guild_banks_as_seen_in_game() {
        let event = |list: Vec<(u8, Value)>| Message::Event { code: 1, params: params(list) };
        let fame = event(vec![
            (0, Value::Int(51_660)),
            (1, Value::Long(414_729_662_811)),
            (2, Value::Int(5_224_500)),
            (252, Value::Short(82)),
        ]);
        assert_eq!(
            game_event(&fame),
            Some(GameEvent::Fame { object_id: 51_660, total: 414_729_662_811 })
        );
        let silver = event(vec![
            (0, Value::Int(51_660)),
            (2, Value::Str("Basilus".into())),
            (3, Value::Bool(true)),
            (5, Value::Int(1_918_350)),
            (252, Value::Short(278)),
        ]);
        assert_eq!(
            game_event(&silver),
            Some(GameEvent::SilverLooted { looter: "Basilus".into(), amount: 1_918_350 })
        );
        // The item form of the same message is left aside (pick-ups are seen in the bag).
        let item_loot = event(vec![
            (1, Value::Str("Body".into())),
            (2, Value::Str("Basilus".into())),
            (4, Value::Int(1841)),
            (252, Value::Short(278)),
        ]);
        assert_eq!(game_event(&item_loot), None);
        let put = event(vec![
            (0, Value::Int(51_818)),
            (2, Value::Bytes(vec![0x32; 16])),
            (252, Value::Short(26)),
        ]);
        assert_eq!(
            game_event(&put),
            Some(GameEvent::InventoryPut { object_id: 51_818, container_id: vec![0x32; 16] })
        );
        let guild = event(vec![
            (0, Value::Int(90)),
            (1, Value::Str("guid@3007".into())),
            (2, Value::Bytes(vec![4; 16])),
            (3, Value::Array(vec![Value::Str("Guild".into())])),
            (252, Value::Short(412)),
        ]);
        assert!(matches!(game_event(&guild), Some(GameEvent::BankVault { guild: true, .. })));
    }

    #[test]
    fn ignores_everything_else_and_failed_joins() {
        let other = Message::Event { code: 3, params: params(vec![(0, Value::Int(1))]) };
        assert_eq!(game_event(&other), None);
        let failed = Message::Response {
            code: 1,
            return_code: 5,
            params: params(vec![(2, Value::Str("x".into())), (253, Value::Short(2))]),
        };
        assert_eq!(game_event(&failed), None);
    }
}
