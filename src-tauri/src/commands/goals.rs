use tauri::State;

use crate::{
    application::goal_service,
    domain::goal::{Goal, GoalInput, GoalStatus},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_goals(state: State<'_, AppState>, profile_id: String) -> AppResult<Vec<Goal>> {
    goal_service::list_for_profile(&state.pool, &profile_id).await
}

#[tauri::command]
pub async fn create_goal(
    state: State<'_, AppState>,
    profile_id: String,
    input: GoalInput,
) -> AppResult<Goal> {
    goal_service::create(&state.pool, &profile_id, input).await
}

#[tauri::command]
pub async fn update_goal(
    state: State<'_, AppState>,
    id: String,
    input: GoalInput,
) -> AppResult<Goal> {
    goal_service::update(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn set_goal_status(
    state: State<'_, AppState>,
    id: String,
    status: GoalStatus,
) -> AppResult<Goal> {
    goal_service::set_status(&state.pool, &id, status).await
}

#[tauri::command]
pub async fn delete_goal(state: State<'_, AppState>, id: String) -> AppResult<()> {
    goal_service::delete(&state.pool, &id).await
}
