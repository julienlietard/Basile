//! Thin Tauri IPC commands: deserialize, delegate to a service, serialize.
//! Argument names are camelCase on the JS side (Tauri default).

pub mod builds;
pub mod capture;
pub mod character;
pub mod crafting;
pub mod dashboard;
pub mod game;
pub mod goals;
pub mod guides;
pub mod islands;
pub mod market;
pub mod meta;
pub mod net_worth;
pub mod profiles;
pub mod progression;
pub mod settings;
pub mod system;
pub mod world;
