use serde::{Deserialize, Serialize};

use super::{market::MarketFees, profile::Region};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Language {
    #[serde(rename = "fr-FR")]
    French,
    #[serde(rename = "en-GB")]
    English,
}

/// Setting keys stored in `user_settings`. Values are JSON encoded.
pub mod keys {
    pub const LANGUAGE: &str = "language";
    pub const DEFAULT_REGION: &str = "default_region";
    pub const ACTIVE_PROFILE_ID: &str = "active_profile_id";
    pub const MARKET_FEES: &str = "market_fees";

    pub const ALL: [&str; 4] = [LANGUAGE, DEFAULT_REGION, ACTIVE_PROFILE_ID, MARKET_FEES];
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// `None` until the user (or the first-launch detection) picks a language.
    pub language: Option<Language>,
    pub default_region: Region,
    pub active_profile_id: Option<String>,
    /// Absent from version 1 backups: defaults apply.
    #[serde(default)]
    pub market_fees: MarketFees,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: None,
            default_region: Region::Europe,
            active_profile_id: None,
            market_fees: MarketFees::default(),
        }
    }
}

/// Partial update: `None` fields are left unchanged.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    #[serde(default)]
    pub language: Option<Language>,
    #[serde(default)]
    pub default_region: Option<Region>,
    #[serde(default)]
    pub market_fees: Option<MarketFees>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn language_uses_bcp47_tags() {
        assert_eq!(serde_json::to_string(&Language::French).unwrap(), "\"fr-FR\"");
        assert_eq!(serde_json::from_str::<Language>("\"en-GB\"").unwrap(), Language::English);
    }
}
