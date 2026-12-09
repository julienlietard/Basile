use tauri::State;

use crate::{
    application::game_capture_service, domain::game::GameOverview, error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_game_overview(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<GameOverview> {
    game_capture_service::overview(&state.pool, &profile_id).await
}
