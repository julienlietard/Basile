use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

/// Known widget keys. Adding a widget = new migration inserting its row + UI component.
pub const WIDGET_KEYS: [&str; 5] = ["profile", "session", "goals", "shortcuts", "data_sources"];

#[cfg(test)]
mod layout_tests {
    use super::*;

    #[test]
    fn an_older_layout_gets_the_new_widgets_and_passes() {
        let old: Vec<WidgetLayoutEntry> = ["profile", "goals", "shortcuts", "data_sources"]
            .into_iter()
            .map(|k| WidgetLayoutEntry { key: k.into(), enabled: k != "goals" })
            .collect();
        assert!(validate_layout(&old).is_err(), "strict check alone refuses it");
        let full = complete_layout(old);
        assert!(validate_layout(&full).is_ok());
        assert_eq!(full.last().map(|e| (e.key.as_str(), e.enabled)), Some(("session", true)));
        assert!(!full[1].enabled, "existing choices kept");
    }
}

/// A layout from an older backup lacks the widgets added since: they are appended, shown.
pub fn complete_layout(mut entries: Vec<WidgetLayoutEntry>) -> Vec<WidgetLayoutEntry> {
    for key in WIDGET_KEYS {
        if !entries.iter().any(|e| e.key == key) {
            entries.push(WidgetLayoutEntry { key: key.to_owned(), enabled: true });
        }
    }
    entries
}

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
