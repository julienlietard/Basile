use std::path::PathBuf;

use sqlx::SqlitePool;

pub struct AppPaths {
    pub data_dir: PathBuf,
    pub database_path: PathBuf,
    pub log_dir: PathBuf,
}

/// Shared state managed by Tauri and injected into commands.
pub struct AppState {
    pub pool: SqlitePool,
    pub paths: AppPaths,
}
