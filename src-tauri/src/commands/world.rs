use tauri::State;

use crate::{
    application::{ports::WorldSource, world_service},
    domain::world::{Avoid, FavoriteInput, Route, WorldView, ZoneFavorite},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_world(state: State<'_, AppState>) -> AppResult<WorldView> {
    world_service::view(&state.pool, state.world.source_id()).await
}

#[tauri::command]
pub async fn import_world(state: State<'_, AppState>) -> AppResult<WorldView> {
    world_service::import(&state.pool, &state.world).await
}

#[tauri::command]
pub async fn plan_route(
    state: State<'_, AppState>,
    from: String,
    to: String,
    avoid: Avoid,
) -> AppResult<Option<Route>> {
    world_service::route(&state.pool, &from, &to, avoid).await
}

#[tauri::command]
pub async fn save_zone_favorite(
    state: State<'_, AppState>,
    input: FavoriteInput,
) -> AppResult<ZoneFavorite> {
    world_service::save_favorite(&state.pool, input).await
}

#[tauri::command]
pub async fn delete_zone_favorite(state: State<'_, AppState>, zone_id: String) -> AppResult<()> {
    world_service::delete_favorite(&state.pool, &zone_id).await
}
