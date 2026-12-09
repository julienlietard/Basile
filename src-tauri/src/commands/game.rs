use tauri::State;

use crate::{
    application::game_capture_service,
    domain::game::{GameOverview, GameSession},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_game_overview(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<GameOverview> {
    game_capture_service::overview(&state.pool, &profile_id).await
}

#[tauri::command]
pub async fn list_game_sessions(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<GameSession>> {
    game_capture_service::sessions(&state.pool, &profile_id).await
}
