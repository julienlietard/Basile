//! Adapters for external, read-only public data providers.
//! Each adapter is isolated, paced, and tested against recorded fixtures.

pub mod aodp;
pub mod catalog;
pub mod gameinfo;
pub mod http;
pub mod killboard;
pub mod metabattle;
pub mod render;
pub mod world_map;
