use tauri::State;

use crate::{
    application::net_worth_service,
    domain::net_worth::{NetWorthEntry, NetWorthInput},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_net_worth(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<NetWorthEntry>> {
    net_worth_service::list_for_profile(&state.pool, &profile_id).await
}

#[tauri::command]
pub async fn create_net_worth(
    state: State<'_, AppState>,
    profile_id: String,
    input: NetWorthInput,
) -> AppResult<NetWorthEntry> {
    net_worth_service::create(&state.pool, &profile_id, input).await
}

#[tauri::command]
pub async fn update_net_worth(
    state: State<'_, AppState>,
    id: String,
    input: NetWorthInput,
) -> AppResult<NetWorthEntry> {
    net_worth_service::update(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn delete_net_worth(state: State<'_, AppState>, id: String) -> AppResult<()> {
    net_worth_service::delete(&state.pool, &id).await
}
