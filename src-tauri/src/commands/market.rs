use tauri::State;

use crate::{
    application::{
        catalog_service::{self, ItemDetail},
        market_service,
        ports::CatalogSource,
    },
    domain::{
        item::{CatalogItem, CatalogStatus, ItemSearch},
        market::{ItemHistory, ItemPrices, TimeScale},
        profile::Region,
    },
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_catalog_status(state: State<'_, AppState>) -> AppResult<CatalogStatus> {
    let source = &state.catalog;
    catalog_service::status(&state.pool, source.source_id(), source.source_url()).await
}

#[tauri::command]
pub async fn import_catalog(state: State<'_, AppState>) -> AppResult<CatalogStatus> {
    catalog_service::import(&state.pool, &state.catalog).await
}

#[tauri::command]
pub async fn search_items(
    state: State<'_, AppState>,
    query: ItemSearch,
) -> AppResult<Vec<CatalogItem>> {
    catalog_service::search(&state.pool, query).await
}

#[tauri::command]
pub async fn get_item(state: State<'_, AppState>, item_id: String) -> AppResult<ItemDetail> {
    catalog_service::detail(&state.pool, &item_id).await
}

#[tauri::command]
pub async fn get_cached_prices(
    state: State<'_, AppState>,
    item_id: String,
    region: Region,
) -> AppResult<ItemPrices> {
    market_service::cached_prices(&state.pool, region, &item_id).await
}

#[tauri::command]
pub async fn refresh_prices(
    state: State<'_, AppState>,
    item_id: String,
    region: Region,
) -> AppResult<ItemPrices> {
    market_service::refresh_prices(&state.pool, &state.market, region, &item_id).await
}

#[tauri::command]
pub async fn get_cached_history(
    state: State<'_, AppState>,
    item_id: String,
    region: Region,
    quality: u8,
    time_scale: TimeScale,
) -> AppResult<ItemHistory> {
    market_service::cached_history(&state.pool, region, &item_id, quality, time_scale).await
}

#[tauri::command]
pub async fn refresh_history(
    state: State<'_, AppState>,
    item_id: String,
    region: Region,
    quality: u8,
    time_scale: TimeScale,
) -> AppResult<ItemHistory> {
    market_service::refresh_history(
        &state.pool,
        &state.market,
        region,
        &item_id,
        quality,
        time_scale,
    )
    .await
}
