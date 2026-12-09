//! Automatic local backups: one a day in `<data>/backups`, the last `KEEP` kept. Same file format
//! as a manual export, so any of them can be restored (or imported on another PC).

use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::SqlitePool;

use super::backup_service;
use crate::{
    domain::backup::BackupSummary,
    error::{AppError, AppResult},
    infrastructure::database::profile_repo,
};

/// Daily backups kept (older ones are deleted).
pub const KEEP: usize = 14;
const DAILY_PREFIX: &str = "basile-auto-";
const SAFETY_PREFIX: &str = "basile-before-restore-";

pub fn folder(data_dir: &Path) -> PathBuf {
    data_dir.join("backups")
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackup {
    pub file_name: String,
    /// Calendar day of a daily backup (`YYYY-MM-DD`), or the moment of a safety copy.
    pub label: String,
    /// `true` for the copy written just before a restore.
    pub before_restore: bool,
    pub size_bytes: u64,
}

fn describe(file_name: &str, size_bytes: u64) -> Option<AutoBackup> {
    let stem = file_name.strip_suffix(".json")?;
    let (label, before_restore) = if let Some(day) = stem.strip_prefix(DAILY_PREFIX) {
        (day.to_owned(), false)
    } else {
        (stem.strip_prefix(SAFETY_PREFIX)?.to_owned(), true)
    };
    Some(AutoBackup { file_name: file_name.to_owned(), label, before_restore, size_bytes })
}

/// Backups found in the folder, most recent first (names sort by date).
pub fn list(folder: &Path) -> AppResult<Vec<AutoBackup>> {
    let Ok(entries) = std::fs::read_dir(folder) else { return Ok(Vec::new()) };
    let mut out: Vec<AutoBackup> = entries
        .flatten()
        .filter_map(|e| {
            let size = e.metadata().ok()?.len();
            describe(e.file_name().to_str()?, size)
        })
        .collect();
    out.sort_by(|a, b| b.label.cmp(&a.label));
    Ok(out)
}

/// Deletes daily backups beyond the `KEEP` most recent ones, and safety copies beyond as many.
fn prune(folder: &Path) -> AppResult<()> {
    let all = list(folder)?;
    for kind in [false, true] {
        for old in all.iter().filter(|b| b.before_restore == kind).skip(KEEP) {
            std::fs::remove_file(folder.join(&old.file_name))?;
        }
    }
    Ok(())
}

/// Writes today's backup unless it exists already or there is nothing to keep yet.
pub async fn run_if_due(
    pool: &SqlitePool,
    folder: &Path,
    app_version: &str,
    today: &str,
) -> AppResult<Option<PathBuf>> {
    let path = folder.join(format!("{DAILY_PREFIX}{today}.json"));
    if path.exists() {
        return Ok(None);
    }
    {
        let mut conn = pool.acquire().await?;
        if profile_repo::list(&mut conn).await?.is_empty() {
            return Ok(None);
        }
    }
    std::fs::create_dir_all(folder)?;
    backup_service::export_to_file(pool, &path, app_version).await?;
    prune(folder)?;
    log::info!("automatic backup written: {}", path.display());
    Ok(Some(path))
}

/// Restores one of the listed backups after a safety copy of the current data.
pub async fn restore(
    pool: &SqlitePool,
    folder: &Path,
    file_name: &str,
    app_version: &str,
    now_stamp: &str,
) -> AppResult<BackupSummary> {
    // Only a name from the list, never a path.
    let listed = list(folder)?.into_iter().any(|b| b.file_name == file_name);
    if !listed || file_name.contains(['/', '\\']) {
        return Err(AppError::NotFound { entity: "backup" });
    }
    std::fs::create_dir_all(folder)?;
    let safety = folder.join(format!("{SAFETY_PREFIX}{now_stamp}.json"));
    backup_service::export_to_file(pool, &safety, app_version).await?;
    let summary = backup_service::import_from_file(pool, &folder.join(file_name)).await?;
    prune(folder)?;
    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::test_support;

    fn temp_folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("basile-test-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn one_backup_a_day_only_once_there_is_data_and_old_ones_go() {
        let pool = test_support::pool().await;
        let folder = temp_folder("auto");
        assert_eq!(run_if_due(&pool, &folder, "0.2.0", "2026-12-09").await.unwrap(), None);

        test_support::profile(&pool, "Basilus").await;
        assert!(run_if_due(&pool, &folder, "0.2.0", "2026-12-09").await.unwrap().is_some());
        assert_eq!(run_if_due(&pool, &folder, "0.2.0", "2026-12-09").await.unwrap(), None);

        for day in 1..=20 {
            run_if_due(&pool, &folder, "0.2.0", &format!("2026-11-{day:02}")).await.unwrap();
        }
        let kept = list(&folder).unwrap();
        assert_eq!(kept.len(), KEEP);
        assert_eq!(kept[0].label, "2026-12-09", "most recent first");
        std::fs::remove_dir_all(folder).ok();
    }

    #[tokio::test]
    async fn restoring_keeps_a_copy_of_what_was_there_and_refuses_paths() {
        let pool = test_support::pool().await;
        let folder = temp_folder("restore");
        test_support::profile(&pool, "Basilus").await;
        run_if_due(&pool, &folder, "0.2.0", "2026-12-09").await.unwrap();
        test_support::profile(&pool, "Seconde").await;

        let summary =
            restore(&pool, &folder, "basile-auto-2026-12-09.json", "0.2.0", "2026-12-09-1830")
                .await
                .unwrap();
        assert_eq!(summary.profiles, 1, "back to the day's data");
        let all = list(&folder).unwrap();
        assert!(all.iter().any(|b| b.before_restore && b.label == "2026-12-09-1830"));

        for bad in ["../basile.db", "basile-auto-2026-12-08.json", "C:\\x.json"] {
            assert!(restore(&pool, &folder, bad, "0.2.0", "x").await.is_err());
        }
        std::fs::remove_dir_all(folder).ok();
    }
}
