use tauri::State;

use crate::{
    application::build_service,
    domain::{
        build::{Build, BuildCost, BuildInput},
        profile::Region,
    },
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_builds(state: State<'_, AppState>) -> AppResult<Vec<Build>> {
    build_service::list(&state.pool).await
}

#[tauri::command]
pub async fn get_build(state: State<'_, AppState>, id: String) -> AppResult<Build> {
    build_service::get(&state.pool, &id).await
}

#[tauri::command]
pub async fn create_build(state: State<'_, AppState>, input: BuildInput) -> AppResult<Build> {
    build_service::create(&state.pool, input).await
}

#[tauri::command]
pub async fn update_build(
    state: State<'_, AppState>,
    id: String,
    input: BuildInput,
) -> AppResult<Build> {
    build_service::update(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn duplicate_build(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> AppResult<Build> {
    build_service::duplicate(&state.pool, &id, name).await
}

#[tauri::command]
pub async fn set_build_favorite(
    state: State<'_, AppState>,
    id: String,
    favorite: bool,
) -> AppResult<Build> {
    build_service::set_favorite(&state.pool, &id, favorite).await
}

#[tauri::command]
pub async fn delete_build(state: State<'_, AppState>, id: String) -> AppResult<()> {
    build_service::delete(&state.pool, &id).await
}

#[tauri::command]
pub async fn get_build_cost(
    state: State<'_, AppState>,
    id: String,
    region: Region,
) -> AppResult<BuildCost> {
    build_service::cost(&state.pool, &id, region).await
}

#[tauri::command]
pub async fn refresh_build_cost(
    state: State<'_, AppState>,
    id: String,
    region: Region,
) -> AppResult<BuildCost> {
    build_service::refresh_cost(&state.pool, &state.market, &id, region).await
}
