use tauri::State;

use crate::{
    application::progression_service::{self, NewTrackInput},
    domain::progression::{EntryInput, ProgressionTrack, TrackInput},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn list_progression(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<Vec<ProgressionTrack>> {
    progression_service::list(&state.pool, &profile_id).await
}

#[tauri::command]
pub async fn create_progression_track(
    state: State<'_, AppState>,
    profile_id: String,
    input: NewTrackInput,
) -> AppResult<ProgressionTrack> {
    progression_service::create_track(&state.pool, &profile_id, input).await
}

#[tauri::command]
pub async fn update_progression_track(
    state: State<'_, AppState>,
    id: String,
    input: TrackInput,
) -> AppResult<ProgressionTrack> {
    progression_service::update_track(&state.pool, &id, input).await
}

#[tauri::command]
pub async fn delete_progression_track(state: State<'_, AppState>, id: String) -> AppResult<()> {
    progression_service::delete_track(&state.pool, &id).await
}

#[tauri::command]
pub async fn add_progression_entry(
    state: State<'_, AppState>,
    track_id: String,
    input: EntryInput,
) -> AppResult<ProgressionTrack> {
    progression_service::add_entry(&state.pool, &track_id, input).await
}

#[tauri::command]
pub async fn delete_progression_entry(
    state: State<'_, AppState>,
    id: String,
) -> AppResult<ProgressionTrack> {
    progression_service::delete_entry(&state.pool, &id).await
}
