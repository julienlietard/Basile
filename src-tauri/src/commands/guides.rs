use tauri::State;

use crate::{
    application::guide_service,
    domain::guide::{Guide, GuideInput},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_guides(state: State<'_, AppState>) -> AppResult<Vec<Guide>> {
    guide_service::list(&state.pool).await
}

#[tauri::command]
pub async fn get_guide(state: State<'_, AppState>, id: String) -> AppResult<Guide> {
    guide_service::get(&state.pool, &id).await
}

#[tauri::command]
pub async fn create_guide(state: State<'_, AppState>, input: GuideInput) -> AppResult<Guide> {
    guide_service::create(&state.pool, input).await
}

#[tauri::command]
pub async fn update_guide(
    state: State<'_, AppState>,
    id: String,
    input: GuideInput,
) -> AppResult<Guide> {
    guide_service::update(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn set_guide_favorite(
    state: State<'_, AppState>,
    id: String,
    favorite: bool,
) -> AppResult<Guide> {
    guide_service::set_favorite(&state.pool, &id, favorite).await
}

#[tauri::command]
pub async fn set_guide_verified(
    state: State<'_, AppState>,
    id: String,
    verified_on: Option<String>,
) -> AppResult<Guide> {
    guide_service::set_verified(&state.pool, &id, verified_on).await
}

#[tauri::command]
pub async fn delete_guide(state: State<'_, AppState>, id: String) -> AppResult<()> {
    guide_service::delete(&state.pool, &id).await
}
