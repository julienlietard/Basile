//! Character data from the official gameinfo API (Sandbox Interactive), kept as dated snapshots
//! so their evolution can be shown. Also: character names found in the game's local settings.

use serde::{Deserialize, Serialize};

/// A search hit from the official API (`/search?q=`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameCharacterHit {
    pub game_id: String,
    pub name: String,
    pub guild_name: Option<String>,
    pub alliance_name: Option<String>,
    pub kill_fame: i64,
}

/// Lifetime statistics of a character as published by the official API.
/// Every value is what the API returned; absent values stay `None`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterStats {
    pub kill_fame: Option<i64>,
    pub death_fame: Option<i64>,
    pub fame_ratio: Option<f64>,
    pub pve_total: Option<i64>,
    pub pve_royal: Option<i64>,
    pub pve_outlands: Option<i64>,
    pub pve_avalon: Option<i64>,
    pub pve_hellgate: Option<i64>,
    pub pve_corrupted: Option<i64>,
    pub pve_mists: Option<i64>,
    pub gathering_total: Option<i64>,
    pub gathering_fiber: Option<i64>,
    pub gathering_hide: Option<i64>,
    pub gathering_ore: Option<i64>,
    pub gathering_rock: Option<i64>,
    pub gathering_wood: Option<i64>,
    pub crafting_total: Option<i64>,
    pub fishing_fame: Option<i64>,
    pub farming_fame: Option<i64>,
    pub crystal_league: Option<i64>,
}

/// Full character record from the official API (`/players/{id}`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameCharacter {
    pub game_id: String,
    pub name: String,
    pub guild_id: Option<String>,
    pub guild_name: Option<String>,
    pub alliance_id: Option<String>,
    pub alliance_name: Option<String>,
    pub alliance_tag: Option<String>,
    pub stats: CharacterStats,
    /// When the publisher computed these statistics (UTC), if given.
    pub source_time: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterSnapshot {
    pub id: String,
    pub profile_id: String,
    pub game_id: String,
    pub provider: String,
    pub guild_name: Option<String>,
    pub alliance_name: Option<String>,
    pub stats: CharacterStats,
    pub source_time: Option<String>,
    pub retrieved_at: String,
}

/// What the UI shows for a profile: the latest official data and its history.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterOverview {
    pub profile_id: String,
    pub game_id: Option<String>,
    /// Oldest first.
    pub snapshots: Vec<CharacterSnapshot>,
    /// Last successful synchronisation, even when nothing changed.
    pub synced_at: Option<String>,
}

/// A character name found in the game's local settings on this PC.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedCharacter {
    pub name: String,
    /// Profile already using this name, if any.
    pub profile_id: Option<String>,
    /// When the capture last saw this character play without a profile (`None`: found only in
    /// the game's settings).
    pub seen_in_game_at: Option<String>,
}

/// Albion character names: 3 to 16 letters or digits.
pub fn is_character_name(value: &str) -> bool {
    (3..=16).contains(&value.len()) && value.chars().all(|c| c.is_ascii_alphanumeric())
}

/// The game's settings files hold per-character keys such as `"MarketPlaceAutoFetch|Seolki"`.
/// Returns the distinct names, in order of appearance.
pub fn names_in_settings(text: &str) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for part in text.split('"') {
        let Some((key, name)) = part.rsplit_once('|') else { continue };
        if key.is_empty() || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            continue;
        }
        if is_character_name(name) && !names.iter().any(|n| n.eq_ignore_ascii_case(name)) {
            names.push(name.to_owned());
        }
    }
    names
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_character_names_in_game_settings() {
        let text = r#"{ "Values": { "TrackerCollapse": false,
            "MarketPlaceAutoFetch|Seolki": true, "ChatTabs|Seolki": [],
            "LastZone|Basilus2": "x", "Weird|a": 1, "Not a key|Toolongname_with_space": 2,
            "Path": "C:|Windows" } }"#;
        assert_eq!(names_in_settings(text), vec!["Seolki", "Basilus2"]);
        assert!(names_in_settings("{}").is_empty());
    }

    #[test]
    fn character_name_rules() {
        assert!(is_character_name("Seolki"));
        assert!(!is_character_name("ab"));
        assert!(!is_character_name("Sé"));
        assert!(!is_character_name(&"a".repeat(17)));
    }
}
