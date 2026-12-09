//! Passive, read-only observation of the Albion client's own network traffic on this PC
//! (owner decision 2026-12-09, see docs/DATA_SOURCES.md). Nothing is ever sent or modified.

pub mod albion;
pub mod elevated;
pub mod npcap;
pub mod photon;
pub mod runtime;
