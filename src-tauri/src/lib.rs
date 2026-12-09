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

use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

use crate::{
    infrastructure::{
        database,
        integrations::{aodp::AodpClient, catalog::CatalogDownloader},
    },
    state::{AppPaths, AppState},
};

fn init_state(app: &tauri::App) -> Result<AppState, Box<dyn std::error::Error>> {
    let data_dir = app.path().app_data_dir()?;
    let log_dir = app.path().app_log_dir()?;
    std::fs::create_dir_all(&data_dir)?;
    let database_path = data_dir.join(database::DATABASE_FILE_NAME);

    log::info!("opening database at {}", database_path.display());
    let pool = tauri::async_runtime::block_on(database::connect(&database_path))?;

    // Identifies the application only: no user or machine data.
    let user_agent =
        format!("Basile/{} (Albion Online desktop companion)", app.package_info().version);
    Ok(AppState {
        pool,
        paths: AppPaths { data_dir, database_path, log_dir },
        market: AodpClient::new(&user_agent)?,
        catalog: CatalogDownloader::new(&user_agent)?,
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
        .setup(|app| {
            log::info!("Basile {} starting", app.package_info().version);
            match init_state(app) {
                Ok(state) => {
                    app.manage(state);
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Basile");
}
