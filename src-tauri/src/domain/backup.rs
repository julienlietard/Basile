//! Local backup file format (JSON). Versioned so future releases can migrate it.

use serde::{Deserialize, Serialize};

use super::{
    build::Build, dashboard::DashboardWidget, goal::Goal, net_worth::NetWorthEntry,
    profile::Profile, progression::ProgressionTrack, settings::AppSettings,
};
use crate::error::{AppError, AppResult};

pub const BACKUP_FORMAT: &str = "basile-backup";
/// Version 2 adds net worth entries and market fees; version 3 adds builds and progression.
/// Older files are still accepted (missing sections are empty).
pub const BACKUP_VERSION: u32 = 3;
pub const SUPPORTED_VERSIONS: [u32; 3] = [1, 2, 3];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub format: String,
    pub version: u32,
    pub app_version: String,
    pub exported_at: String,
    pub settings: AppSettings,
    pub profiles: Vec<Profile>,
    pub goals: Vec<Goal>,
    pub dashboard_widgets: Vec<DashboardWidget>,
    #[serde(default)]
    pub net_worth: Vec<NetWorthEntry>,
    #[serde(default)]
    pub builds: Vec<Build>,
    #[serde(default)]
    pub progression: Vec<ProgressionTrack>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub profiles: usize,
    pub goals: usize,
    pub net_worth_entries: usize,
    pub builds: usize,
    pub progression_tracks: usize,
}

impl Backup {
    /// Checks the envelope and cross references before anything is written.
    pub fn check(&self) -> AppResult<()> {
        if self.format != BACKUP_FORMAT {
            return Err(AppError::InvalidBackup("unknown format".into()));
        }
        if !SUPPORTED_VERSIONS.contains(&self.version) {
            return Err(AppError::InvalidBackup(format!("unsupported version {}", self.version)));
        }
        let profile_ids: std::collections::HashSet<&str> =
            self.profiles.iter().map(|p| p.id.as_str()).collect();
        if profile_ids.len() != self.profiles.len() {
            return Err(AppError::InvalidBackup("duplicate profile id".into()));
        }
        if self.goals.iter().any(|g| !profile_ids.contains(g.profile_id.as_str())) {
            return Err(AppError::InvalidBackup("goal references unknown profile".into()));
        }
        if self.net_worth.iter().any(|e| !profile_ids.contains(e.profile_id.as_str())) {
            return Err(AppError::InvalidBackup(
                "net worth entry references unknown profile".into(),
            ));
        }
        if self.progression.iter().any(|t| !profile_ids.contains(t.profile_id.as_str())) {
            return Err(AppError::InvalidBackup(
                "progression track references unknown profile".into(),
            ));
        }
        if self.progression.iter().any(|t| t.entries.iter().any(|e| e.track_id != t.id)) {
            return Err(AppError::InvalidBackup("progression entry outside its track".into()));
        }
        let build_ids: std::collections::HashSet<&str> =
            self.builds.iter().map(|b| b.id.as_str()).collect();
        if build_ids.len() != self.builds.len() {
            return Err(AppError::InvalidBackup("duplicate build id".into()));
        }
        if let Some(active) = &self.settings.active_profile_id
            && !profile_ids.contains(active.as_str())
        {
            return Err(AppError::InvalidBackup("active profile does not exist".into()));
        }
        Ok(())
    }

    pub fn summary(&self) -> BackupSummary {
        BackupSummary {
            profiles: self.profiles.len(),
            goals: self.goals.len(),
            net_worth_entries: self.net_worth.len(),
            builds: self.builds.len(),
            progression_tracks: self.progression.len(),
        }
    }
}
