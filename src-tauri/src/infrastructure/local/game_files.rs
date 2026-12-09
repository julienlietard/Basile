//! Albion Online client settings (`%USERPROFILE%\AppData\LocalLow\Sandbox Interactive GmbH\
//! Albion Online Client\Profiles\*.profile`): JSON files holding per-character keys.

use std::path::{Path, PathBuf};

use crate::domain::character::names_in_settings;

/// Settings files larger than this are not read (they are a few KB).
const MAX_FILE: u64 = 4 * 1024 * 1024;

pub fn default_profiles_dir() -> Option<PathBuf> {
    let home = std::env::var_os("USERPROFILE")?;
    Some(
        PathBuf::from(home)
            .join("AppData")
            .join("LocalLow")
            .join("Sandbox Interactive GmbH")
            .join("Albion Online Client")
            .join("Profiles"),
    )
}

/// Character names found in every settings profile; empty when the game is not installed.
pub fn character_names(dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut names: Vec<String> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let is_profile = path.extension().is_some_and(|e| e == "profile");
        let small = entry.metadata().is_ok_and(|m| m.is_file() && m.len() <= MAX_FILE);
        if !is_profile || !small {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else { continue };
        for name in names_in_settings(&text) {
            if !names.iter().any(|n| n.eq_ignore_ascii_case(&name)) {
                names.push(name);
            }
        }
    }
    names
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_names_from_profile_files_only() {
        let dir = std::env::temp_dir().join(format!("basile-albion-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.profile"), r#"{"Values":{"Chat|Basilus":1}}"#).unwrap();
        std::fs::write(dir.join("b.profile"), r#"{"Values":{"Chat|basilus":1,"X|Alt42":2}}"#)
            .unwrap();
        std::fs::write(dir.join("config.json"), r#"{"Values":{"Y|Ignored":1}}"#).unwrap();
        let mut names = character_names(&dir);
        names.sort();
        assert_eq!(names, vec!["Alt42", "Basilus"]);
        assert!(character_names(&dir.join("missing")).is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }
}
