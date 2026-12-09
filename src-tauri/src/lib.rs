//! Basile — Albion Online Desktop Companion (native layer).
//!
//! Layers: `commands` (IPC) → `application` (use cases) → `domain` (rules)
//! and `infrastructure` (SQLite, future API adapters).

mod application;
mod commands;
mod domain;
mod error;
mod infrastructure;
mod state;

use tauri::{
    Manager,
    http::{Response, StatusCode, header},
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

use crate::{
    application::{icon_service::IconCache, settings_service},
    infrastructure::{
        capture::runtime::CaptureRuntime,
        database,
        integrations::{
            aodp::AodpClient, catalog::CatalogDownloader, gameinfo::GameinfoClient,
            metabattle::MetabattleClient, render::RenderClient, world_map::WorldMapDownloader,
        },
    },
    state::{AppPaths, AppState},
};

pub use infrastructure::capture::elevated::HELPER_FLAG as CAPTURE_HELPER_FLAG;

/// Entry point of the elevated capture companion (see `infrastructure::capture::elevated`).
pub fn run_capture_helper(args: &[String]) -> i32 {
    infrastructure::capture::elevated::run_helper(args)
}

/// Development only: `BASILE_CAPTURE_LOG=<file>` records decoded game messages (JSON lines)
/// to identify event codes on real traffic. Unset in normal use.
pub(crate) fn capture_recorder() -> Option<infrastructure::capture::runtime::MessageSink> {
    let path = std::env::var_os("BASILE_CAPTURE_LOG").filter(|p| !p.is_empty())?;
    match infrastructure::capture::runtime::jsonl_recorder(std::path::Path::new(&path)) {
        Ok(sink) => {
            log::warn!("BASILE_CAPTURE_LOG is set: decoded game messages are recorded");
            Some(sink)
        }
        Err(err) => {
            log::warn!("cannot open the capture log: {err}");
            None
        }
    }
}

/// Writes the day's backup at startup, then checks every hour (the app may stay open for days).
fn schedule_auto_backups(pool: sqlx::SqlitePool, folder: std::path::PathBuf, version: String) {
    tauri::async_runtime::spawn(async move {
        loop {
            let today = chrono::Local::now().date_naive().format("%Y-%m-%d").to_string();
            if let Err(err) =
                application::auto_backup::run_if_due(&pool, &folder, &version, &today).await
            {
                log::warn!("automatic backup not written: {err}");
            }
            tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
        }
    });
}

/// Reads the killboard every hour while Basile is open, once the player turned it on.
/// The first run waits a few minutes: startup stays quick.
fn schedule_meta_collection(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(180)).await;
        loop {
            if let Some(state) = app.try_state::<AppState>()
                && let Err(err) =
                    application::meta_service::collect_if_enabled(&state.pool, &state.gameinfo)
                        .await
            {
                log::warn!("meta builds not collected: {err}");
            }
            tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
        }
    });
}

/// Event telling the interface that game data was just stored (purse, equipment, banks).
pub const GAME_DATA_CHANGED: &str = "game-data-changed";

/// Builds what receives every decoded game message: the optional development recorder, then
/// the tracker whose updates are stored in the background (capture never waits on the disk).
/// Each stored update is announced to the interface, which refreshes at once.
fn game_message_sink(
    pool: sqlx::SqlitePool,
    app: tauri::AppHandle,
) -> infrastructure::capture::runtime::MessageSink {
    use std::sync::{Arc, Mutex};

    use application::{capture_tracker::CaptureTracker, game_capture_service};
    use infrastructure::capture::albion;

    let (updates, mut received) = tokio::sync::mpsc::unbounded_channel();
    tauri::async_runtime::spawn(async move {
        while let Some(update) = received.recv().await {
            match game_capture_service::apply(&pool, update).await {
                Ok(()) => {
                    use tauri::Emitter;
                    let _ = app.emit(GAME_DATA_CHANGED, ());
                }
                Err(err) => log::warn!("captured data not stored: {err}"),
            }
        }
    });
    let recorder = capture_recorder();
    let tracker = Mutex::new(CaptureTracker::new());
    Arc::new(move |message| {
        if let Some(record) = &recorder {
            record(message);
        }
        let event = albion::game_event(message);
        albion::explain_unread_bank(message, event.is_some());
        if let Some(event) = event {
            let mut tracker = tracker.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
            for update in tracker.handle(event) {
                let _ = updates.send(update);
            }
        }
    })
}

/// URI scheme serving item icons to the webview from the local cache:
/// `bnicon://localhost/<ItemId>?quality=<1-5>` (`http://bnicon.localhost/...` on Windows).
pub const ICON_SCHEME: &str = "bnicon";

/// `/T4_BAG%401` → `T4_BAG@1`. Only `%40` is expected; anything else is rejected later.
fn icon_request(uri: &tauri::http::Uri) -> (String, u8) {
    let item = uri.path().trim_start_matches('/').replace("%40", "@");
    let quality = uri
        .query()
        .and_then(|q| q.split('&').find_map(|p| p.strip_prefix("quality=")))
        .and_then(|q| q.parse().ok())
        .unwrap_or(1);
    (item, quality)
}

fn icon_response(status: StatusCode, body: Vec<u8>) -> Response<Vec<u8>> {
    let builder = Response::builder().status(status);
    let builder = if status == StatusCode::OK {
        builder
            .header(header::CONTENT_TYPE, "image/png")
            .header(header::CACHE_CONTROL, "max-age=604800")
    } else {
        builder.header(header::CONTENT_TYPE, "text/plain")
    };
    builder.body(body).unwrap_or_else(|_| Response::new(Vec::new()))
}

/// Optional override of the data folder (database). Used for development and automated
/// checks so they never open the user's real database. Unset in normal use.
const DATA_DIR_ENV: &str = "BASILE_DATA_DIR";

fn init_state(app: &tauri::App) -> Result<AppState, Box<dyn std::error::Error>> {
    let data_dir = match std::env::var_os(DATA_DIR_ENV) {
        Some(dir) if !dir.is_empty() => {
            log::warn!("{DATA_DIR_ENV} is set: using a separate data folder");
            std::path::PathBuf::from(dir)
        }
        _ => app.path().app_data_dir()?,
    };
    let log_dir = app.path().app_log_dir()?;
    std::fs::create_dir_all(&data_dir)?;
    let database_path = data_dir.join(database::DATABASE_FILE_NAME);

    log::info!("opening database at {}", database_path.display());
    let pool = tauri::async_runtime::block_on(database::connect(&database_path))?;

    // Identifies the application only: no user or machine data.
    let user_agent =
        format!("Basile/{} (Albion Online desktop companion)", app.package_info().version);
    let icon_dir = app.path().app_cache_dir()?.join("icons");
    let game_sink = game_message_sink(pool.clone(), app.handle().clone());
    Ok(AppState {
        game_sink,
        pool,
        paths: AppPaths { data_dir, database_path, log_dir },
        market: AodpClient::new(&user_agent)?,
        catalog: CatalogDownloader::new(&user_agent)?,
        render: RenderClient::new(&user_agent)?,
        gameinfo: GameinfoClient::new(&user_agent)?,
        metabattle: MetabattleClient::new(&user_agent)?,
        world: WorldMapDownloader::new(&user_agent)?,
        capture: std::sync::Arc::new(CaptureRuntime::new()),
        icons: IconCache::new(icon_dir),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .level_for("sqlx", log::LevelFilter::Warn)
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::LogDir { file_name: Some("basile".into()) }),
                ])
                .max_file_size(2_000_000)
                .rotation_strategy(RotationStrategy::KeepSome(5))
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .register_asynchronous_uri_scheme_protocol(ICON_SCHEME, |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let (item, quality) = icon_request(request.uri());
            tauri::async_runtime::spawn(async move {
                let Some(state) = app.try_state::<AppState>() else {
                    responder.respond(icon_response(StatusCode::SERVICE_UNAVAILABLE, Vec::new()));
                    return;
                };
                let response =
                    match state.icons.get(&state.pool, &state.render, &item, quality).await {
                        Ok(Some(png)) => icon_response(StatusCode::OK, png),
                        Ok(None) => icon_response(StatusCode::NOT_FOUND, Vec::new()),
                        Err(error::AppError::Validation { .. }) => {
                            icon_response(StatusCode::BAD_REQUEST, Vec::new())
                        }
                        Err(_) => icon_response(StatusCode::BAD_GATEWAY, Vec::new()),
                    };
                responder.respond(response);
            });
        })
        .setup(|app| {
            log::info!("Basile {} starting", app.package_info().version);
            match init_state(app) {
                Ok(state) => {
                    let enabled =
                        tauri::async_runtime::block_on(settings_service::get(&state.pool))
                            .map(|s| s.capture_enabled)
                            .unwrap_or(false);
                    if enabled {
                        // Opening the interfaces can take a moment: never block the window.
                        let capture = std::sync::Arc::clone(&state.capture);
                        let sink = std::sync::Arc::clone(&state.game_sink);
                        std::thread::spawn(move || {
                            let _ = capture.start(Some(sink));
                        });
                    }
                    schedule_auto_backups(
                        state.pool.clone(),
                        application::auto_backup::folder(&state.paths.data_dir),
                        app.package_info().version.to_string(),
                    );
                    app.manage(state);
                    schedule_meta_collection(app.handle().clone());
                    Ok(())
                }
                Err(err) => {
                    log::error!("startup failed: {err}");
                    app.dialog()
                        .message(format!(
                            "Basile n'a pas pu ouvrir sa base de données locale.\n\
                             Basile could not open its local database.\n\n{err}"
                        ))
                        .title("Basile")
                        .kind(MessageDialogKind::Error)
                        .blocking_show();
                    Err(err)
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::profiles::list_profiles,
            commands::profiles::create_profile,
            commands::profiles::update_profile,
            commands::profiles::delete_profile,
            commands::goals::list_goals,
            commands::goals::create_goal,
            commands::goals::update_goal,
            commands::goals::set_goal_status,
            commands::goals::delete_goal,
            commands::market::get_catalog_status,
            commands::market::import_catalog,
            commands::market::search_items,
            commands::market::get_item,
            commands::market::get_cached_prices,
            commands::market::refresh_prices,
            commands::market::get_cached_history,
            commands::market::refresh_history,
            commands::net_worth::list_net_worth,
            commands::net_worth::create_net_worth,
            commands::net_worth::update_net_worth,
            commands::net_worth::delete_net_worth,
            commands::builds::list_builds,
            commands::builds::get_build,
            commands::builds::create_build,
            commands::builds::update_build,
            commands::builds::duplicate_build,
            commands::builds::set_build_favorite,
            commands::builds::delete_build,
            commands::builds::get_build_cost,
            commands::builds::refresh_build_cost,
            commands::progression::list_progression,
            commands::progression::create_progression_track,
            commands::progression::update_progression_track,
            commands::progression::delete_progression_track,
            commands::progression::add_progression_entry,
            commands::progression::delete_progression_entry,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::settings::set_active_profile,
            commands::dashboard::get_dashboard_widgets,
            commands::dashboard::save_dashboard_layout,
            commands::dashboard::list_data_sources,
            commands::system::get_system_info,
            commands::system::export_backup,
            commands::system::import_backup,
            commands::capture::get_capture_status,
            commands::character::get_character_overview,
            commands::game::get_game_overview,
            commands::game::list_game_sessions,
            commands::crafting::get_crafting,
            commands::crafting::get_cached_prices_many,
            commands::crafting::refresh_prices_for,
            commands::islands::list_islands,
            commands::islands::create_island,
            commands::islands::update_island,
            commands::islands::delete_island,
            commands::islands::add_harvest,
            commands::islands::delete_harvest,
            commands::system::list_auto_backups,
            commands::meta::get_meta_pvp,
            commands::meta::get_meta_build_detail,
            commands::meta::collect_meta_pvp,
            commands::meta::set_meta_auto_collect,
            commands::meta::get_meta_guides,
            commands::meta::refresh_meta_guides,
            commands::world::get_world,
            commands::world::import_world,
            commands::world::plan_route,
            commands::world::save_zone_favorite,
            commands::world::delete_zone_favorite,
            commands::guides::list_guides,
            commands::guides::get_guide,
            commands::guides::create_guide,
            commands::guides::update_guide,
            commands::guides::set_guide_favorite,
            commands::guides::set_guide_verified,
            commands::guides::delete_guide,
            commands::system::restore_auto_backup,
            commands::character::sync_character,
            commands::character::search_game_characters,
            commands::character::detect_local_characters,
            commands::system::get_icon_cache_stats,
            commands::system::clear_icon_cache,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Basile");
}
