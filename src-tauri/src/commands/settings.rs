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
    settings_service::update(&state.pool, patch).await
}

#[tauri::command]
pub async fn set_active_profile(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> AppResult<AppSettings> {
    settings_service::set_active_profile(&state.pool, profile_id).await
}
