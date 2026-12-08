use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

/// Known widget keys. Adding a widget = new migration inserting its row + UI component.
pub const WIDGET_KEYS: [&str; 4] = ["profile", "goals", "shortcuts", "data_sources"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardWidget {
    pub key: String,
    pub position: i64,
    pub enabled: bool,
}

/// One entry of a layout update. The order of the list defines the positions.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetLayoutEntry {
    pub key: String,
    pub enabled: bool,
}

/// A layout update must list every known widget exactly once.
pub fn validate_layout(entries: &[WidgetLayoutEntry]) -> AppResult<()> {
    let mut seen = HashSet::new();
    for entry in entries {
        if !WIDGET_KEYS.contains(&entry.key.as_str()) {
            return Err(AppError::validation("widgets", "unknown_widget"));
        }
        if !seen.insert(entry.key.as_str()) {
            return Err(AppError::validation("widgets", "duplicate_widget"));
        }
    }
    if seen.len() != WIDGET_KEYS.len() {
        return Err(AppError::validation("widgets", "incomplete_layout"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(key: &str) -> WidgetLayoutEntry {
        WidgetLayoutEntry { key: key.into(), enabled: true }
    }

    #[test]
    fn complete_layout_is_valid() {
        let layout: Vec<_> = WIDGET_KEYS.iter().rev().map(|k| entry(k)).collect();
        assert!(validate_layout(&layout).is_ok());
    }

    #[test]
    fn invalid_layouts_are_rejected() {
        assert!(validate_layout(&[entry("profile")]).is_err());
        assert!(
            validate_layout(&[entry("profile"), entry("profile"), entry("goals"), entry("x")])
                .is_err()
        );
    }
}
