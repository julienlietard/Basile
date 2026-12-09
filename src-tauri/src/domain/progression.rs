//! Manual character progression: tracks (a mastery, a specialisation…) with a history of
//! levels typed by the user. Basile has no access to the game's character data.

use serde::{Deserialize, Serialize};

use super::{text, time};
use crate::error::{AppError, AppResult};

pub const NAME_MAX: usize = 80;
pub const NOTES_MAX: usize = 1000;
pub const NOTE_MAX: usize = 300;
/// Specialisations go up to 120 in Albion; masteries stop at 100.
pub const LEVEL_MAX: u8 = 120;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrackKind {
    Mastery,
    Specialization,
    Other,
}

impl TrackKind {
    pub const ALL: [Self; 3] = [Self::Mastery, Self::Specialization, Self::Other];

    pub fn key(self) -> &'static str {
        match self {
            Self::Mastery => "mastery",
            Self::Specialization => "specialization",
            Self::Other => "other",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|k| k.key() == key)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressEntry {
    pub id: String,
    pub track_id: String,
    /// Calendar date `YYYY-MM-DD`.
    pub recorded_on: String,
    pub level: u8,
    pub note: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressionTrack {
    pub id: String,
    pub profile_id: String,
    pub name: String,
    pub kind: TrackKind,
    pub target_level: Option<u8>,
    pub notes: Option<String>,
    /// Chronological (oldest first). The current level is the last entry's.
    pub entries: Vec<ProgressEntry>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInput {
    pub name: String,
    pub kind: TrackKind,
    pub target_level: Option<u8>,
    pub notes: Option<String>,
}

impl TrackInput {
    pub fn validated(self) -> AppResult<Self> {
        if let Some(target) = self.target_level
            && !(1..=LEVEL_MAX).contains(&target)
        {
            return Err(AppError::validation("targetLevel", "out_of_range"));
        }
        Ok(Self {
            name: text::required("name", &self.name, NAME_MAX)?,
            kind: self.kind,
            target_level: self.target_level,
            notes: text::optional("notes", self.notes, NOTES_MAX)?,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryInput {
    pub recorded_on: String,
    pub level: u8,
    pub note: Option<String>,
}

impl EntryInput {
    pub fn validated(self) -> AppResult<Self> {
        if self.level > LEVEL_MAX {
            return Err(AppError::validation("level", "out_of_range"));
        }
        Ok(Self {
            recorded_on: time::parse_calendar_date("recordedOn", &self.recorded_on)?,
            level: self.level,
            note: text::optional("note", self.note, NOTE_MAX)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn track_input_is_validated() {
        let ok = TrackInput {
            name: "  Spécialiste de l'arc long ".into(),
            kind: TrackKind::Specialization,
            target_level: Some(100),
            notes: Some("".into()),
        }
        .validated()
        .unwrap();
        assert_eq!(ok.name, "Spécialiste de l'arc long");
        assert_eq!(ok.notes, None);

        let base = TrackInput {
            name: "x".into(),
            kind: TrackKind::Mastery,
            target_level: None,
            notes: None,
        };
        assert!(TrackInput { target_level: Some(0), ..base.clone() }.validated().is_err());
        assert!(TrackInput { target_level: Some(121), ..base.clone() }.validated().is_err());
        assert!(TrackInput { name: " ".into(), ..base }.validated().is_err());
    }

    #[test]
    fn entry_input_is_validated() {
        let e = EntryInput { recorded_on: "2026-12-09".into(), level: 0, note: None };
        assert!(e.clone().validated().is_ok());
        assert!(EntryInput { level: 121, ..e.clone() }.validated().is_err());
        assert!(EntryInput { recorded_on: "demain".into(), ..e }.validated().is_err());
    }

    #[test]
    fn kinds_round_trip() {
        for k in TrackKind::ALL {
            assert_eq!(TrackKind::from_key(k.key()), Some(k));
        }
    }
}
