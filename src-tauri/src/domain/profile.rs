use serde::{Deserialize, Serialize};

use super::text;
use crate::error::{AppError, AppResult};

/// Albion Online server region. Stable identifiers, independent of display language.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Region {
    Europe,
    Americas,
    Asia,
}

impl Region {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Europe => "europe",
            Self::Americas => "americas",
            Self::Asia => "asia",
        }
    }

    pub fn parse(value: &str) -> AppResult<Self> {
        match value {
            "europe" => Ok(Self::Europe),
            "americas" => Ok(Self::Americas),
            "asia" => Ok(Self::Asia),
            _ => Err(AppError::validation("region", "unknown_region")),
        }
    }
}

/// Profile DTO exposed to the frontend.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub character_name: String,
    pub region: Region,
    pub external_character_id: Option<String>,
    pub guild_name: Option<String>,
    pub notes: Option<String>,
    /// `manual` for data typed by the user. Imported data will carry its provider.
    pub data_origin: String,
    pub created_at: String,
    pub updated_at: String,
}

/// Input for profile creation and update (full replacement of editable fields).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileInput {
    pub character_name: String,
    pub region: Region,
    #[serde(default)]
    pub external_character_id: Option<String>,
    #[serde(default)]
    pub guild_name: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
}

pub const CHARACTER_NAME_MAX: usize = 64;
pub const GUILD_NAME_MAX: usize = 64;
pub const EXTERNAL_ID_MAX: usize = 64;
pub const NOTES_MAX: usize = 2000;

impl ProfileInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            character_name: text::required(
                "characterName",
                &self.character_name,
                CHARACTER_NAME_MAX,
            )?,
            region: self.region,
            external_character_id: text::optional(
                "externalCharacterId",
                self.external_character_id,
                EXTERNAL_ID_MAX,
            )?,
            guild_name: text::optional("guildName", self.guild_name, GUILD_NAME_MAX)?,
            notes: text::optional("notes", self.notes, NOTES_MAX)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(name: &str) -> ProfileInput {
        ProfileInput {
            character_name: name.into(),
            region: Region::Europe,
            external_character_id: Some("  ".into()),
            guild_name: Some(" Les Basiles ".into()),
            notes: None,
        }
    }

    #[test]
    fn validation_normalises_fields() {
        let v = input("  Basile ").validated().unwrap();
        assert_eq!(v.character_name, "Basile");
        assert_eq!(v.external_character_id, None);
        assert_eq!(v.guild_name.as_deref(), Some("Les Basiles"));
    }

    #[test]
    fn validation_rejects_empty_name() {
        let err = input("   ").validated().unwrap_err();
        assert!(matches!(err, AppError::Validation { field: "characterName", .. }));
    }

    #[test]
    fn region_round_trip() {
        for r in [Region::Europe, Region::Americas, Region::Asia] {
            assert_eq!(Region::parse(r.as_str()).unwrap(), r);
        }
        assert!(Region::parse("mars").is_err());
    }
}
