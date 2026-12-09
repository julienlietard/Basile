use std::path::PathBuf;

use sqlx::SqlitePool;

use crate::infrastructure::integrations::{aodp::AodpClient, catalog::CatalogDownloader};

pub struct AppPaths {
    pub data_dir: PathBuf,
    pub database_path: PathBuf,
    pub log_dir: PathBuf,
}

/// Shared state managed by Tauri and injected into commands.
pub struct AppState {
    pub pool: SqlitePool,
    pub paths: AppPaths,
    /// Community market data provider (paced, rate-limit aware).
    pub market: AodpClient,
    /// Community item catalogue downloader.
    pub catalog: CatalogDownloader,
}
