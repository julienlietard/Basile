use std::sync::Arc;

use tauri::State;

use crate::{
    application::settings_service,
    domain::settings::{AppSettings, SettingsPatch},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> AppResult<AppSettings> {
    settings_service::get(&state.pool).await
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, AppState>,
    patch: SettingsPatch,
) -> AppResult<AppSettings> {
    let capture_changed = patch.capture_enabled.is_some();
    let settings = settings_service::update(&state.pool, patch).await?;
    if capture_changed {
        let capture = Arc::clone(&state.capture);
        let sink = Arc::clone(&state.game_sink);
        let enabled = settings.capture_enabled;
        // Start/stop wait for capture threads: off the async runtime. A failure to start
        // (Npcap missing) is reported by the capture status, not as a settings error.
        let _ = tauri::async_runtime::spawn_blocking(move || {
            if enabled {
                let _ = capture.start(Some(sink));
            } else {
                capture.stop();
            }
        })
        .await;
    }
    Ok(settings)
}

#[tauri::command]
pub async fn set_active_profile(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> AppResult<AppSettings> {
    settings_service::set_active_profile(&state.pool, profile_id).await
}
