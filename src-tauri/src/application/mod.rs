//! Use cases. Each service validates input, orchestrates repositories and owns
//! transactions. Commands stay thin and only delegate here.

pub mod auto_backup;
pub mod backup_service;
pub mod build_service;
pub mod capture_tracker;
pub mod catalog_service;
pub mod character_service;
pub mod crafting_service;
pub mod dashboard_service;
pub mod game_capture_service;
pub mod goal_service;
pub mod guide_service;
pub mod icon_service;
pub mod island_service;
pub mod market_service;
pub mod meta_service;
pub mod net_worth_service;
pub mod ports;
pub mod profile_service;
pub mod progression_service;
pub mod settings_service;
pub mod world_service;

#[cfg(test)]
pub(crate) mod test_support {
    use sqlx::SqlitePool;

    use crate::{
        domain::profile::{Profile, ProfileInput, Region},
        infrastructure::database,
    };

    pub async fn pool() -> SqlitePool {
        database::connect_in_memory().await.expect("in-memory database")
    }

    pub async fn profile(pool: &SqlitePool, name: &str) -> Profile {
        super::profile_service::create(
            pool,
            ProfileInput {
                character_name: name.into(),
                region: Region::Europe,
                external_character_id: None,
                guild_name: None,
                notes: None,
            },
        )
        .await
        .expect("profile created")
    }
}
