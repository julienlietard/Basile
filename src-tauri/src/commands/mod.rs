//! Thin Tauri IPC commands: deserialize, delegate to a service, serialize.
//! Argument names are camelCase on the JS side (Tauri default).

pub mod builds;
pub mod capture;
pub mod character;
pub mod dashboard;
pub mod game;
pub mod goals;
pub mod market;
pub mod net_worth;
pub mod profiles;
pub mod progression;
pub mod settings;
pub mod system;
