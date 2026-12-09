use tauri::State;

use crate::{
    application::{crafting_service, market_service},
    domain::{crafting::CraftingView, market::ItemPrices, profile::Region},
    error::AppResult,
    state::AppState,
};

#[tauri::command]
pub async fn get_crafting(state: State<'_, AppState>, item_id: String) -> AppResult<CraftingView> {
    crafting_service::crafting(&state.pool, &item_id).await
}

#[tauri::command]
pub async fn get_cached_prices_many(
    state: State<'_, AppState>,
    item_ids: Vec<String>,
    region: Region,
) -> AppResult<Vec<ItemPrices>> {
    market_service::cached_prices_many(&state.pool, region, &item_ids).await
}

#[tauri::command]
pub async fn refresh_prices_for(
    state: State<'_, AppState>,
    item_ids: Vec<String>,
    region: Region,
) -> AppResult<Vec<ItemPrices>> {
    market_service::refresh_prices_for(&state.pool, &state.market, region, &item_ids).await
}
