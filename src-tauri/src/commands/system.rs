use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, State};

use crate::{
    application::{
        auto_backup::{self, AutoBackup},
        backup_service,
        icon_service::IconCacheStats,
    },
    domain::backup::BackupSummary,
    error::{AppError, AppResult},
    state::AppState,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub app_version: String,
    pub data_dir: String,
    pub database_path: String,
    pub log_dir: String,
    pub icon_cache_dir: String,
}

#[tauri::command]
pub fn get_system_info(app: AppHandle, state: State<'_, AppState>) -> SystemInfo {
    SystemInfo {
        app_version: app.package_info().version.to_string(),
        data_dir: state.paths.data_dir.display().to_string(),
        database_path: state.paths.database_path.display().to_string(),
        log_dir: state.paths.log_dir.display().to_string(),
        icon_cache_dir: state.icons.dir().display().to_string(),
    }
}

/// Paths come from the native save/open dialogs; only `.json` files are accepted.
fn backup_path(path: String) -> AppResult<PathBuf> {
    let path = PathBuf::from(path);
    let is_json =
        path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("json"));
    if !is_json {
        return Err(AppError::validation("path", "not_json"));
    }
    Ok(path)
}

#[tauri::command]
pub async fn export_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> AppResult<BackupSummary> {
    let version = app.package_info().version.to_string();
    backup_service::export_to_file(&state.pool, &backup_path(path)?, &version).await
}

#[tauri::command]
pub async fn import_backup(state: State<'_, AppState>, path: String) -> AppResult<BackupSummary> {
    backup_service::import_from_file(&state.pool, &backup_path(path)?).await
}

#[tauri::command]
pub fn list_auto_backups(state: State<'_, AppState>) -> AppResult<Vec<AutoBackup>> {
    auto_backup::list(&auto_backup::folder(&state.paths.data_dir))
}

#[tauri::command]
pub async fn restore_auto_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    file_name: String,
) -> AppResult<BackupSummary> {
    let version = app.package_info().version.to_string();
    let stamp = chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string();
    let folder = auto_backup::folder(&state.paths.data_dir);
    auto_backup::restore(&state.pool, &folder, &file_name, &version, &stamp).await
}

#[tauri::command]
pub async fn get_icon_cache_stats(state: State<'_, AppState>) -> AppResult<IconCacheStats> {
    state.icons.stats().await
}

/// Returns what was removed.
#[tauri::command]
pub async fn clear_icon_cache(state: State<'_, AppState>) -> AppResult<IconCacheStats> {
    state.icons.clear().await
}
