use std::{path::PathBuf, sync::Arc};

use sqlx::SqlitePool;

use crate::{
    application::icon_service::IconCache,
    infrastructure::capture::runtime::{CaptureRuntime, MessageSink},
    infrastructure::integrations::{
        aodp::AodpClient, catalog::CatalogDownloader, gameinfo::GameinfoClient,
        metabattle::MetabattleClient, render::RenderClient, world_map::WorldMapDownloader,
    },
};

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
    /// Official render service (item icons) and its disk cache.
    pub render: RenderClient,
    /// Official public character data.
    pub gameinfo: GameinfoClient,
    /// Community build guides (MetaBattle wiki).
    pub metabattle: MetabattleClient,
    /// World reference downloader (game files, community extraction).
    pub world: WorldMapDownloader,
    /// Passive observation of the game's traffic (opt-in setting).
    pub capture: Arc<CaptureRuntime>,
    /// Receives decoded game messages: purse and banks are stored for the matching profile.
    pub game_sink: MessageSink,
    pub icons: IconCache,
}
