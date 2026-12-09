use tauri::State;

use crate::{
    application::character_service,
    domain::{
        character::{CharacterOverview, DetectedCharacter, GameCharacterHit},
        profile::Region,
    },
    error::AppResult,
    infrastructure::local::game_files,
    state::AppState,
};

#[tauri::command]
pub async fn get_character_overview(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<CharacterOverview> {
    character_service::overview(&state.pool, &profile_id).await
}

#[tauri::command]
pub async fn sync_character(
    state: State<'_, AppState>,
    profile_id: String,
) -> AppResult<CharacterOverview> {
    character_service::sync(&state.pool, &state.gameinfo, &profile_id).await
}

#[tauri::command]
pub async fn search_game_characters(
    state: State<'_, AppState>,
    region: Region,
    name: String,
) -> AppResult<Vec<GameCharacterHit>> {
    character_service::search(&state.gameinfo, region, &name).await
}

#[tauri::command]
pub async fn detect_local_characters(
    state: State<'_, AppState>,
) -> AppResult<Vec<DetectedCharacter>> {
    character_service::detected(&state.pool, game_files::default_profiles_dir().as_deref()).await
}
