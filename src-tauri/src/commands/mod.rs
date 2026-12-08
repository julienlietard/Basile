//! Thin Tauri IPC commands: deserialize, delegate to a service, serialize.
//! Argument names are camelCase on the JS side (Tauri default).

pub mod dashboard;
pub mod goals;
pub mod profiles;
pub mod settings;
pub mod system;
