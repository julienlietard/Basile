//! Local backup file format (JSON). Versioned so future releases can migrate it.

use serde::{Deserialize, Serialize};

use super::{dashboard::DashboardWidget, goal::Goal, profile::Profile, settings::AppSettings};
use crate::error::{AppError, AppResult};

pub const BACKUP_FORMAT: &str = "basile-backup";
pub const BACKUP_VERSION: u32 = 1;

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
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub profiles: usize,
    pub goals: usize,
}

impl Backup {
    /// Checks the envelope and cross references before anything is written.
    pub fn check(&self) -> AppResult<()> {
        if self.format != BACKUP_FORMAT {
            return Err(AppError::InvalidBackup("unknown format".into()));
        }
        if self.version != BACKUP_VERSION {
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
        if let Some(active) = &self.settings.active_profile_id
            && !profile_ids.contains(active.as_str())
        {
            return Err(AppError::InvalidBackup("active profile does not exist".into()));
        }
        Ok(())
    }

    pub fn summary(&self) -> BackupSummary {
        BackupSummary { profiles: self.profiles.len(), goals: self.goals.len() }
    }
}
