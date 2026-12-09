use chrono::Utc;
use tauri::State;

use crate::{
    application::{meta_service, ports::KillboardSource},
    domain::{
        meta::{CollectReport, MetaBuildDetail, MetaGuidesView, MetaPvpView, MetaQuery},
        profile::Region,
    },
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_meta_pvp(state: State<'_, AppState>, query: MetaQuery) -> AppResult<MetaPvpView> {
    meta_service::pvp(&state.pool, state.gameinfo.source_id(), query, Utc::now()).await
}

#[tauri::command]
pub async fn get_meta_build_detail(
    state: State<'_, AppState>,
    query: MetaQuery,
    key: String,
) -> AppResult<MetaBuildDetail> {
    meta_service::detail(&state.pool, query, &key, Utc::now()).await
}

#[tauri::command]
pub async fn collect_meta_pvp(
    state: State<'_, AppState>,
    region: Region,
) -> AppResult<CollectReport> {
    meta_service::collect(&state.pool, &state.gameinfo, region, Utc::now()).await
}

#[tauri::command]
pub async fn set_meta_auto_collect(state: State<'_, AppState>, enabled: bool) -> AppResult<()> {
    meta_service::set_auto_collect(&state.pool, state.gameinfo.source_id(), enabled).await
}

#[tauri::command]
pub async fn get_meta_guides(state: State<'_, AppState>) -> AppResult<MetaGuidesView> {
    meta_service::guides_view(&state.pool).await
}

#[tauri::command]
pub async fn refresh_meta_guides(state: State<'_, AppState>) -> AppResult<MetaGuidesView> {
    meta_service::refresh_guides(&state.pool, &state.metabattle).await
}
