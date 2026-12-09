//! Official killboard (gameinfo `/events`): the most recent kills of a server, with the
//! equipment of everyone involved. Only equipment, time and group size are read.

use serde::Deserialize;

use crate::{
    domain::meta::{KillEvent, KillLoadout},
    error::{AppError, AppResult},
};

/// Kills per request (the service refuses more).
pub const PAGE_SIZE: i64 = 51;
/// Highest offset the service accepts.
pub const MAX_OFFSET: i64 = 1000;

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct RawItem {
    #[serde(rename = "Type")]
    kind: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct RawEquipment {
    main_hand: Option<RawItem>,
    off_hand: Option<RawItem>,
    head: Option<RawItem>,
    armor: Option<RawItem>,
    shoes: Option<RawItem>,
    cape: Option<RawItem>,
    mount: Option<RawItem>,
    potion: Option<RawItem>,
    food: Option<RawItem>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct RawPlayer {
    equipment: RawEquipment,
    average_item_power: Option<f64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct RawEvent {
    event_id: i64,
    time_stamp: String,
    #[serde(rename = "numberOfParticipants", default)]
    number_of_participants: Option<i64>,
    #[serde(default)]
    killer: RawPlayer,
    #[serde(default)]
    victim: RawPlayer,
    #[serde(default)]
    participants: Vec<RawPlayer>,
}

/// Only plain game ids are kept (`T6_HEAD_LEATHER_SET2@1`): anything else is dropped.
fn item(raw: Option<RawItem>) -> Option<String> {
    let id = raw?.kind?.trim().to_owned();
    let ok = !id.is_empty()
        && id.len() <= 96
        && id.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_' || c == '@');
    ok.then_some(id)
}

fn loadout(player: RawPlayer) -> KillLoadout {
    let e = player.equipment;
    KillLoadout {
        main_hand: item(e.main_hand),
        off_hand: item(e.off_hand),
        head: item(e.head),
        armor: item(e.armor),
        shoes: item(e.shoes),
        cape: item(e.cape),
        mount: item(e.mount),
        potion: item(e.potion),
        food: item(e.food),
        item_power: player.average_item_power.filter(|p| p.is_finite() && *p > 0.0),
    }
}

fn normalise_time(raw: &str) -> Option<String> {
    chrono::DateTime::parse_from_rfc3339(raw.trim())
        .ok()
        .map(|t| t.to_utc().to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
}

pub fn parse_events(body: &[u8]) -> AppResult<Vec<KillEvent>> {
    let raw: Vec<RawEvent> = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected killboard payload: {e}")))?;
    Ok(raw
        .into_iter()
        .filter_map(|e| {
            let occurred_at = normalise_time(&e.time_stamp)?;
            let winners: Vec<KillLoadout> = if e.participants.is_empty() {
                vec![loadout(e.killer)]
            } else {
                e.participants.into_iter().map(loadout).collect()
            };
            let participants = e.number_of_participants.unwrap_or(winners.len() as i64).max(1);
            Some(KillEvent {
                event_id: e.event_id,
                occurred_at,
                participants,
                winners,
                victim: loadout(e.victim),
            })
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    const EVENTS: &[u8] = include_bytes!("../../../fixtures/killboard_events.json");

    #[test]
    fn parses_kills_without_names() {
        let events = parse_events(EVENTS).unwrap();
        assert_eq!(events.len(), 3);
        let first = &events[0];
        assert_eq!(first.event_id, 1001);
        assert_eq!(first.occurred_at, "2026-12-09T19:26:06.817Z");
        assert_eq!(first.participants, 1);
        assert_eq!(first.winners.len(), 1);
        assert_eq!(first.winners[0].main_hand.as_deref(), Some("T5_MAIN_SPEAR_LANCE_AVALON@2"));
        assert_eq!(first.victim.armor.as_deref(), Some("T6_ARMOR_CLOTH_SET1"));
        assert_eq!(first.victim.off_hand, None, "null slot");

        let group = &events[1];
        assert_eq!(group.participants, 2);
        assert_eq!(group.winners.len(), 2, "every participant is credited");

        assert_eq!(events[2].winners.len(), 1, "no participants list: the killer");
        assert_eq!(events[2].winners[0].potion, None, "an odd id is dropped");
        assert!(parse_events(b"{}").is_err());
    }
}
