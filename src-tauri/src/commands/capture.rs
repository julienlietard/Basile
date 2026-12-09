use tauri::State;

use crate::{infrastructure::capture::runtime::CaptureStatus, state::AppState};

#[tauri::command]
pub async fn get_capture_status(state: State<'_, AppState>) -> Result<CaptureStatus, ()> {
    let capture = std::sync::Arc::clone(&state.capture);
    // Loading Npcap to check its presence touches the disk: off the async runtime.
    tauri::async_runtime::spawn_blocking(move || capture.status()).await.map_err(|_| ())
}
