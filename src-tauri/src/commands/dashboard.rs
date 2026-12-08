use tauri::State;

use crate::{
    application::dashboard_service,
    domain::{
        dashboard::{DashboardWidget, WidgetLayoutEntry},
        data_source::DataSource,
    },
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_dashboard_widgets(state: State<'_, AppState>) -> AppResult<Vec<DashboardWidget>> {
    dashboard_service::widgets(&state.pool).await
}

#[tauri::command]
pub async fn save_dashboard_layout(
    state: State<'_, AppState>,
    layout: Vec<WidgetLayoutEntry>,
) -> AppResult<Vec<DashboardWidget>> {
    dashboard_service::save_layout(&state.pool, layout).await
}

#[tauri::command]
pub async fn list_data_sources(state: State<'_, AppState>) -> AppResult<Vec<DataSource>> {
    dashboard_service::data_sources(&state.pool).await
}
