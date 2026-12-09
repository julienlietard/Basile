//! Personal guides per activity, written by the player and kept on this PC. Basile ships no guide
//! text of its own: advice changes with every patch, so each guide carries the date the player
//! last checked it in game and old ones are flagged instead of trusted.

use std::collections::HashSet;

use chrono::{Days, NaiveDate};
use serde::{Deserialize, Serialize};

use super::{item::fold_for_search, text, time::parse_calendar_date};
use crate::error::{AppError, AppResult};

pub const TITLE_MAX: usize = 100;
pub const SUMMARY_MAX: usize = 280;
pub const BODY_MAX: usize = 20_000;
pub const SOURCE_MAX: usize = 300;
pub const STEP_MAX: usize = 200;
pub const STEPS_MAX: usize = 40;
pub const TAG_MAX: usize = 24;
pub const TAGS_MAX: usize = 8;
/// Builds and zones linked to one guide (each).
pub const LINKS_MAX: usize = 20;
const LINK_ID_MAX: usize = 64;

/// What a guide is about. Unknown keys read back from the database become `Other`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Activity {
    SoloDungeon,
    GroupDungeon,
    AvalonianDungeon,
    OpenWorld,
    Roads,
    Mists,
    Corrupted,
    Hellgate,
    Depths,
    Faction,
    Ganking,
    Zvz,
    Arena,
    Gathering,
    Fishing,
    Crafting,
    Trading,
    Island,
    Other,
}

impl Activity {
    pub const ALL: [Self; 19] = [
        Self::SoloDungeon,
        Self::GroupDungeon,
        Self::AvalonianDungeon,
        Self::OpenWorld,
        Self::Roads,
        Self::Mists,
        Self::Corrupted,
        Self::Hellgate,
        Self::Depths,
        Self::Faction,
        Self::Ganking,
        Self::Zvz,
        Self::Arena,
        Self::Gathering,
        Self::Fishing,
        Self::Crafting,
        Self::Trading,
        Self::Island,
        Self::Other,
    ];

    pub const fn key(self) -> &'static str {
        match self {
            Self::SoloDungeon => "solo_dungeon",
            Self::GroupDungeon => "group_dungeon",
            Self::AvalonianDungeon => "avalonian_dungeon",
            Self::OpenWorld => "open_world",
            Self::Roads => "roads",
            Self::Mists => "mists",
            Self::Corrupted => "corrupted",
            Self::Hellgate => "hellgate",
            Self::Depths => "depths",
            Self::Faction => "faction",
            Self::Ganking => "ganking",
            Self::Zvz => "zvz",
            Self::Arena => "arena",
            Self::Gathering => "gathering",
            Self::Fishing => "fishing",
            Self::Crafting => "crafting",
            Self::Trading => "trading",
            Self::Island => "island",
            Self::Other => "other",
        }
    }

    pub fn from_key(key: &str) -> Self {
        Self::ALL.into_iter().find(|a| a.key() == key).unwrap_or(Self::Other)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Guide {
    pub id: String,
    pub title: String,
    pub activity: Activity,
    pub summary: Option<String>,
    /// Free text; lines starting with `#` are headings, `-` bullets, `1.` numbered steps.
    pub body: Option<String>,
    /// Things to check before going (ticked on screen, never stored).
    #[serde(default)]
    pub checklist: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    /// Builds of the library; a deleted build simply stops showing.
    #[serde(default)]
    pub build_ids: Vec<String>,
    /// Zones of the world reference (the map may not be downloaded yet).
    #[serde(default)]
    pub zone_ids: Vec<String>,
    /// Where the advice comes from (link, video, friend…), as the player wrote it.
    pub source: Option<String>,
    /// Calendar date `YYYY-MM-DD` the player last checked the guide in game.
    pub verified_on: Option<String>,
    pub favorite: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuideInput {
    pub title: String,
    pub activity: Activity,
    pub summary: Option<String>,
    pub body: Option<String>,
    #[serde(default)]
    pub checklist: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub build_ids: Vec<String>,
    #[serde(default)]
    pub zone_ids: Vec<String>,
    pub source: Option<String>,
    pub verified_on: Option<String>,
}

/// A verification date: a valid calendar date, not after tomorrow (the player's local day can be
/// one ahead of UTC).
pub fn valid_verified_on(value: Option<String>, today: NaiveDate) -> AppResult<Option<String>> {
    let Some(raw) = value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty()) else {
        return Ok(None);
    };
    let date = parse_calendar_date("verifiedOn", &raw)?;
    let parsed = NaiveDate::parse_from_str(&date, "%Y-%m-%d")
        .map_err(|_| AppError::validation("verifiedOn", "invalid_date"))?;
    if today.checked_add_days(Days::new(1)).is_some_and(|limit| parsed > limit) {
        return Err(AppError::validation("verifiedOn", "in_future"));
    }
    Ok(Some(date))
}

/// Trimmed, non-blank, de-duplicated (case and accents ignored, first spelling kept).
fn unique_texts(
    field: &'static str,
    values: Vec<String>,
    max_chars: usize,
    max_count: usize,
) -> AppResult<Vec<String>> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for raw in values {
        let Some(value) = text::optional(field, Some(raw), max_chars)? else { continue };
        if seen.insert(fold_for_search(&value)) {
            out.push(value);
        }
    }
    if out.len() > max_count {
        return Err(AppError::validation(field, format!("too_many:{max_count}")));
    }
    Ok(out)
}

impl GuideInput {
    pub fn validated(self, today: NaiveDate) -> AppResult<Self> {
        let title = text::required("title", &self.title, TITLE_MAX)?;
        let summary = text::optional("summary", self.summary, SUMMARY_MAX)?;
        let body = text::optional("body", self.body, BODY_MAX)?;
        let source = text::optional("source", self.source, SOURCE_MAX)?;
        // Steps keep their order and may repeat on purpose ("drink a potion" twice): no de-dup.
        let mut checklist = Vec::new();
        for raw in self.checklist {
            if let Some(step) = text::optional("checklist", Some(raw), STEP_MAX)? {
                checklist.push(step);
            }
        }
        if checklist.len() > STEPS_MAX {
            return Err(AppError::validation("checklist", format!("too_many:{STEPS_MAX}")));
        }
        Ok(Self {
            title,
            activity: self.activity,
            summary,
            body,
            checklist,
            tags: unique_texts("tags", self.tags, TAG_MAX, TAGS_MAX)?,
            build_ids: unique_texts("buildIds", self.build_ids, LINK_ID_MAX, LINKS_MAX)?,
            zone_ids: unique_texts("zoneIds", self.zone_ids, LINK_ID_MAX, LINKS_MAX)?,
            source,
            verified_on: valid_verified_on(self.verified_on, today)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn today() -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 12, 9).unwrap()
    }

    fn input() -> GuideInput {
        GuideInput {
            title: "  Donjon solo T6  ".into(),
            activity: Activity::SoloDungeon,
            summary: Some("  ".into()),
            body: Some("# Préparation\n- Nourriture".into()),
            checklist: vec![" Réparer l'équipement ".into(), "".into(), "Potion".into()],
            tags: vec!["Débutant".into(), "debutant".into(), " Argent ".into()],
            build_ids: vec!["b1".into(), "b1".into()],
            zone_ids: vec!["0342".into()],
            source: None,
            verified_on: Some("2026-12-08".into()),
        }
    }

    #[test]
    fn normalises_text_lists_and_dates() {
        let v = input().validated(today()).unwrap();
        assert_eq!(v.title, "Donjon solo T6");
        assert_eq!(v.summary, None);
        assert_eq!(v.checklist, vec!["Réparer l'équipement", "Potion"]);
        assert_eq!(v.tags, vec!["Débutant", "Argent"]);
        assert_eq!(v.build_ids, vec!["b1"]);
        assert_eq!(v.verified_on.as_deref(), Some("2026-12-08"));
    }

    #[test]
    fn refuses_bad_values() {
        let mut blank = input();
        blank.title = "  ".into();
        assert!(blank.validated(today()).is_err());

        let mut future = input();
        future.verified_on = Some("2026-12-11".into());
        assert!(future.validated(today()).is_err());
        // Tomorrow is accepted: the player's day may be ahead of UTC.
        let mut tomorrow = input();
        tomorrow.verified_on = Some("2026-12-10".into());
        assert!(tomorrow.validated(today()).is_ok());

        let mut bad_date = input();
        bad_date.verified_on = Some("09/12/2026".into());
        assert!(bad_date.validated(today()).is_err());

        let mut long = input();
        long.body = Some("x".repeat(BODY_MAX + 1));
        assert!(long.validated(today()).is_err());

        let mut steps = input();
        steps.checklist = (0..=STEPS_MAX).map(|i| format!("étape {i}")).collect();
        assert!(steps.validated(today()).is_err());

        let mut tags = input();
        tags.tags = (0..=TAGS_MAX).map(|i| format!("tag{i}")).collect();
        assert!(tags.validated(today()).is_err());
    }

    #[test]
    fn activity_keys_round_trip() {
        for a in Activity::ALL {
            assert_eq!(Activity::from_key(a.key()), a);
            assert_eq!(serde_json::to_value(a).unwrap(), a.key());
        }
        assert_eq!(Activity::from_key("dance"), Activity::Other);
    }
}
