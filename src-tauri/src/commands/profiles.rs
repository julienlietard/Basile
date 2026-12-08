use tauri::State;

use crate::{
    application::profile_service,
    domain::profile::{Profile, ProfileInput},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_profiles(state: State<'_, AppState>) -> AppResult<Vec<Profile>> {
    profile_service::list(&state.pool).await
}

#[tauri::command]
pub async fn create_profile(state: State<'_, AppState>, input: ProfileInput) -> AppResult<Profile> {
    profile_service::create(&state.pool, input).await
}

#[tauri::command]
pub async fn update_profile(
    state: State<'_, AppState>,
    id: String,
    input: ProfileInput,
) -> AppResult<Profile> {
    profile_service::update(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn delete_profile(state: State<'_, AppState>, id: String) -> AppResult<()> {
    profile_service::delete(&state.pool, &id).await
}
