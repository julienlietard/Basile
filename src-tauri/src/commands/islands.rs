use tauri::State;

use crate::{
    application::island_service,
    domain::island::{HarvestInput, IslandInput, IslandView},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_islands(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<IslandView>> {
    island_service::list_for_profile(&state.pool, &profile_id).await
}

#[tauri::command]
pub async fn create_island(
    state: State<'_, AppState>,
    profile_id: String,
    input: IslandInput,
) -> AppResult<IslandView> {
    island_service::create(&state.pool, &profile_id, input).await
}

#[tauri::command]
pub async fn update_island(
    state: State<'_, AppState>,
    id: String,
    input: IslandInput,
) -> AppResult<IslandView> {
    island_service::update(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn delete_island(state: State<'_, AppState>, id: String) -> AppResult<()> {
    island_service::delete(&state.pool, &id).await
}

#[tauri::command]
pub async fn add_harvest(
    state: State<'_, AppState>,
    island_id: String,
    input: HarvestInput,
) -> AppResult<IslandView> {
    island_service::add_harvest(&state.pool, &island_id, input).await
}

#[tauri::command]
pub async fn delete_harvest(state: State<'_, AppState>, id: String) -> AppResult<()> {
    island_service::delete_harvest(&state.pool, &id).await
}
