//! Small helpers to normalise and validate user text input.

use crate::error::{AppError, AppResult};

/// Trims the value and checks its length (in characters).
pub fn required(field: &'static str, value: &str, max_chars: usize) -> AppResult<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(AppError::validation(field, "required"));
    }
    if trimmed.chars().count() > max_chars {
        return Err(AppError::validation(field, format!("too_long:{max_chars}")));
    }
    Ok(trimmed.to_owned())
}

/// Trims the value; an empty string becomes `None` (unknown), never an empty value.
pub fn optional(
    field: &'static str,
    value: Option<String>,
    max_chars: usize,
) -> AppResult<Option<String>> {
    match value.as_deref().map(str::trim) {
        None | Some("") => Ok(None),
        Some(trimmed) if trimmed.chars().count() > max_chars => {
            Err(AppError::validation(field, format!("too_long:{max_chars}")))
        }
        Some(trimmed) => Ok(Some(trimmed.to_owned())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn required_trims_and_rejects_blank() {
        assert_eq!(required("f", "  Basile  ", 10).unwrap(), "Basile");
        assert!(required("f", "   ", 10).is_err());
        assert!(required("f", "abcdefghijk", 10).is_err());
    }

    #[test]
    fn optional_maps_blank_to_none() {
        assert_eq!(optional("f", Some("  ".into()), 10).unwrap(), None);
        assert_eq!(optional("f", None, 10).unwrap(), None);
        assert_eq!(optional("f", Some(" x ".into()), 10).unwrap(), Some("x".into()));
        assert!(optional("f", Some("abcdefghijk".into()), 10).is_err());
    }

    #[test]
    fn length_counts_characters_not_bytes() {
        // 10 accented characters = 20 bytes in UTF-8.
        assert!(required("f", "éééééééééé", 10).is_ok());
    }
}
