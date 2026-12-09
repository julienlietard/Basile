//! Market data: locations, qualities, price observations, history and fees.
//! Every price is optional: `None` means "no data", never zero.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

pub const AODP_SOURCE_ID: &str = "albion_data_project";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MarketLocation {
    Bridgewatch,
    Caerleon,
    FortSterling,
    Lymhurst,
    Martlock,
    Thetford,
    Brecilien,
    BlackMarket,
}

impl MarketLocation {
    pub const ALL: [Self; 8] = [
        Self::Bridgewatch,
        Self::Caerleon,
        Self::FortSterling,
        Self::Lymhurst,
        Self::Martlock,
        Self::Thetford,
        Self::Brecilien,
        Self::BlackMarket,
    ];

    /// Key stored in SQLite and sent to the UI.
    pub fn key(self) -> &'static str {
        match self {
            Self::Bridgewatch => "bridgewatch",
            Self::Caerleon => "caerleon",
            Self::FortSterling => "fort_sterling",
            Self::Lymhurst => "lymhurst",
            Self::Martlock => "martlock",
            Self::Thetford => "thetford",
            Self::Brecilien => "brecilien",
            Self::BlackMarket => "black_market",
        }
    }

    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|l| l.key() == key)
    }

    /// Name used by the Albion Online Data Project API (`locations=` and `city`).
    pub fn aodp_name(self) -> &'static str {
        match self {
            Self::Bridgewatch => "Bridgewatch",
            Self::Caerleon => "Caerleon",
            Self::FortSterling => "Fort Sterling",
            Self::Lymhurst => "Lymhurst",
            Self::Martlock => "Martlock",
            Self::Thetford => "Thetford",
            Self::Brecilien => "Brecilien",
            Self::BlackMarket => "Black Market",
        }
    }

    pub fn from_aodp_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|l| l.aodp_name().eq_ignore_ascii_case(name.trim()))
    }
}

/// Item quality: 1 Normal, 2 Good, 3 Outstanding, 4 Excellent, 5 Masterpiece.
pub const QUALITIES: [u8; 5] = [1, 2, 3, 4, 5];

pub fn check_quality(quality: u8) -> AppResult<u8> {
    if QUALITIES.contains(&quality) {
        Ok(quality)
    } else {
        Err(AppError::validation("quality", "must be between 1 and 5"))
    }
}

/// One location × quality line, as observed by a provider.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceObservation {
    pub location: MarketLocation,
    pub quality: u8,
    pub sell_price_min: Option<i64>,
    pub sell_price_min_at: Option<String>,
    pub sell_price_max: Option<i64>,
    pub sell_price_max_at: Option<String>,
    pub buy_price_min: Option<i64>,
    pub buy_price_min_at: Option<String>,
    pub buy_price_max: Option<i64>,
    pub buy_price_max_at: Option<String>,
}

/// A cached price line with its provenance.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketPrice {
    #[serde(flatten)]
    pub observation: PriceObservation,
    pub provider: String,
    pub retrieved_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemPrices {
    pub item_id: String,
    pub region: super::profile::Region,
    pub prices: Vec<MarketPrice>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TimeScale {
    #[serde(rename = "1")]
    Hourly,
    #[serde(rename = "6")]
    SixHours,
    #[serde(rename = "24")]
    Daily,
}

impl TimeScale {
    pub fn hours(self) -> i64 {
        match self {
            Self::Hourly => 1,
            Self::SixHours => 6,
            Self::Daily => 24,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryPoint {
    pub observed_at: String,
    pub avg_price: i64,
    pub item_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySeries {
    pub location: MarketLocation,
    pub quality: u8,
    pub points: Vec<HistoryPoint>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemHistory {
    pub item_id: String,
    pub region: super::profile::Region,
    pub quality: u8,
    pub time_scale: TimeScale,
    pub series: Vec<HistorySeries>,
    /// Latest retrieval among the cached points, `None` when nothing is cached.
    pub retrieved_at: Option<String>,
}

/// Market fees used by the margin calculator. Percentages, user configurable.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketFees {
    pub premium: bool,
    pub sales_tax_premium_pct: f64,
    pub sales_tax_standard_pct: f64,
    pub setup_fee_pct: f64,
}

impl Default for MarketFees {
    /// Community-documented values, to be checked in game (see docs/DATA_SOURCES.md).
    fn default() -> Self {
        Self {
            premium: true,
            sales_tax_premium_pct: 4.0,
            sales_tax_standard_pct: 8.0,
            setup_fee_pct: 2.5,
        }
    }
}

impl MarketFees {
    pub const MAX_PCT: f64 = 50.0;

    pub fn validated(self) -> AppResult<Self> {
        let check = |field: &'static str, value: f64| -> AppResult<f64> {
            if !value.is_finite() || !(0.0..=Self::MAX_PCT).contains(&value) {
                return Err(AppError::validation(field, "must be between 0 and 50"));
            }
            Ok((value * 100.0).round() / 100.0)
        };
        Ok(Self {
            premium: self.premium,
            sales_tax_premium_pct: check("salesTaxPremiumPct", self.sales_tax_premium_pct)?,
            sales_tax_standard_pct: check("salesTaxStandardPct", self.sales_tax_standard_pct)?,
            setup_fee_pct: check("setupFeePct", self.setup_fee_pct)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn locations_round_trip() {
        for loc in MarketLocation::ALL {
            assert_eq!(MarketLocation::from_key(loc.key()), Some(loc));
            assert_eq!(MarketLocation::from_aodp_name(loc.aodp_name()), Some(loc));
        }
        assert_eq!(
            MarketLocation::from_aodp_name("black market"),
            Some(MarketLocation::BlackMarket)
        );
        assert_eq!(MarketLocation::from_aodp_name("Thetford Portal"), None);
        assert_eq!(
            serde_json::to_string(&MarketLocation::FortSterling).unwrap(),
            "\"fort_sterling\""
        );
    }

    #[test]
    fn fees_are_validated_and_rounded() {
        let fees =
            MarketFees { setup_fee_pct: 2.499, ..MarketFees::default() }.validated().unwrap();
        assert_eq!(fees.setup_fee_pct, 2.5);
        assert!(
            MarketFees { sales_tax_premium_pct: -1.0, ..MarketFees::default() }
                .validated()
                .is_err()
        );
        assert!(
            MarketFees { setup_fee_pct: f64::NAN, ..MarketFees::default() }.validated().is_err()
        );
    }

    #[test]
    fn time_scale_serialises_as_hours() {
        assert_eq!(serde_json::to_string(&TimeScale::Daily).unwrap(), "\"24\"");
    }
}
