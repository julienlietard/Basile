//! SQLite access: connection pool, migrations and repositories.

pub mod build_repo;
pub mod catalog_repo;
pub mod character_repo;
pub mod dashboard_repo;
pub mod data_source_repo;
pub mod game_repo;
pub mod goal_repo;
pub mod guide_repo;
pub mod island_repo;
pub mod market_repo;
pub mod meta_repo;
pub mod net_worth_repo;
pub mod profile_repo;
pub mod progression_repo;
pub mod recipe_repo;
pub mod session_repo;
pub mod settings_repo;
pub mod world_repo;

use std::{path::Path, time::Duration};

use sqlx::{
    SqlitePool,
    migrate::Migrator,
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
};

use crate::error::AppResult;

pub static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

pub const DATABASE_FILE_NAME: &str = "basile.db";

/// Opens (or creates) the database file and applies pending migrations.
pub async fn connect(path: &Path) -> AppResult<SqlitePool> {
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new().max_connections(4).connect_with(options).await?;
    MIGRATOR.run(&pool).await?;
    Ok(pool)
}

/// In-memory database for tests. A single connection keeps the same database alive.
#[cfg(test)]
pub async fn connect_in_memory() -> AppResult<SqlitePool> {
    use std::str::FromStr;
    let options = SqliteConnectOptions::from_str("sqlite::memory:")?.foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .idle_timeout(None)
        .max_lifetime(None)
        .connect_with(options)
        .await?;
    MIGRATOR.run(&pool).await?;
    Ok(pool)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn migrations_apply_and_seed_reference_rows() {
        let pool = connect_in_memory().await.unwrap();
        let widgets: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM dashboard_widgets")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(widgets, crate::domain::dashboard::WIDGET_KEYS.len() as i64);

        let fk: i64 = sqlx::query_scalar("PRAGMA foreign_keys").fetch_one(&pool).await.unwrap();
        assert_eq!(fk, 1);
    }

    #[tokio::test]
    async fn file_database_persists_between_connections() {
        let dir = std::env::temp_dir().join(format!("basile-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(DATABASE_FILE_NAME);

        let pool = connect(&path).await.unwrap();
        sqlx::query("INSERT INTO user_settings (key, value, updated_at) VALUES ('k', '1', 'now')")
            .execute(&pool)
            .await
            .unwrap();
        pool.close().await;

        let pool = connect(&path).await.unwrap();
        let value: String = sqlx::query_scalar("SELECT value FROM user_settings WHERE key = 'k'")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(value, "1");
        pool.close().await;
        let _ = std::fs::remove_dir_all(dir);
    }
}
