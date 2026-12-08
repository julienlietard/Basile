//! Time conventions: instants are stored as RFC 3339 UTC strings with millisecond
//! precision and a `Z` suffix (e.g. `2026-12-08T22:41:03.123Z`). Calendar dates
//! without time (goal due dates) are stored as `YYYY-MM-DD`.

use chrono::{NaiveDate, SecondsFormat, Utc};

use crate::error::{AppError, AppResult};

pub fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub fn parse_calendar_date(field: &'static str, value: &str) -> AppResult<String> {
    NaiveDate::parse_from_str(value.trim(), "%Y-%m-%d")
        .map(|d| d.format("%Y-%m-%d").to_string())
        .map_err(|_| AppError::validation(field, "invalid_date"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn now_is_utc_rfc3339() {
        let now = now_utc();
        assert!(now.ends_with('Z'));
        assert!(chrono::DateTime::parse_from_rfc3339(&now).is_ok());
    }

    #[test]
    fn calendar_dates_are_validated() {
        assert_eq!(parse_calendar_date("d", "2026-12-31").unwrap(), "2026-12-31");
        assert!(parse_calendar_date("d", "2026-13-01").is_err());
        assert!(parse_calendar_date("d", "31/12/2026").is_err());
    }
}
