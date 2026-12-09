//! Manual net worth tracking: snapshots entered by the user, never synced.

use serde::{Deserialize, Serialize};

use super::{text, time};
use crate::error::{AppError, AppResult};

pub const NOTE_MAX: usize = 500;
/// Upper bound to catch typos (one trillion silver).
pub const AMOUNT_MAX: i64 = 1_000_000_000_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetWorthEntry {
    pub id: String,
    pub profile_id: String,
    /// Calendar date `YYYY-MM-DD`.
    pub recorded_on: String,
    pub liquid_silver: i64,
    /// Estimated value of items and assets; `None` when the user did not estimate it.
    pub assets_estimate: Option<i64>,
    pub note: Option<String>,
    /// `manual` (typed) or `capture` (written by Basile from the game's traffic).
    #[serde(default)]
    pub source: NetWorthSource,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NetWorthSource {
    #[default]
    Manual,
    Capture,
}

impl NetWorthSource {
    pub fn key(self) -> &'static str {
        match self {
            Self::Manual => "manual",
            Self::Capture => "capture",
        }
    }

    pub fn from_key(key: &str) -> Self {
        if key == "capture" { Self::Capture } else { Self::Manual }
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetWorthInput {
    pub recorded_on: String,
    pub liquid_silver: i64,
    pub assets_estimate: Option<i64>,
    pub note: Option<String>,
}

fn amount(field: &'static str, value: i64) -> AppResult<i64> {
    if value < 0 {
        return Err(AppError::validation(field, "negative"));
    }
    if value > AMOUNT_MAX {
        return Err(AppError::validation(field, "too_large"));
    }
    Ok(value)
}

impl NetWorthInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            recorded_on: time::parse_calendar_date("recordedOn", &self.recorded_on)?,
            liquid_silver: amount("liquidSilver", self.liquid_silver)?,
            assets_estimate: self
                .assets_estimate
                .map(|v| amount("assetsEstimate", v))
                .transpose()?,
            note: text::optional("note", self.note, NOTE_MAX)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> NetWorthInput {
        NetWorthInput {
            recorded_on: "2026-12-09".into(),
            liquid_silver: 1_500_000,
            assets_estimate: None,
            note: Some("  ".into()),
        }
    }

    #[test]
    fn valid_input_is_normalised() {
        let v = input().validated().unwrap();
        assert_eq!(v.note, None);
        assert_eq!(v.assets_estimate, None);
    }

    #[test]
    fn rejects_negative_huge_or_bad_dates() {
        assert!(NetWorthInput { liquid_silver: -1, ..input() }.validated().is_err());
        assert!(NetWorthInput { assets_estimate: Some(-5), ..input() }.validated().is_err());
        assert!(NetWorthInput { liquid_silver: AMOUNT_MAX + 1, ..input() }.validated().is_err());
        assert!(NetWorthInput { recorded_on: "09/12/2026".into(), ..input() }.validated().is_err());
    }
}
