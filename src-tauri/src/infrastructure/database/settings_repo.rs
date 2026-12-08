use serde::{Serialize, de::DeserializeOwned};
use sqlx::SqliteConnection;

use crate::error::AppResult;

/// Reads a JSON-encoded setting. Returns `None` when the key was never written.
pub async fn get<T: DeserializeOwned>(
    conn: &mut SqliteConnection,
    key: &str,
) -> AppResult<Option<T>> {
    let raw: Option<String> = sqlx::query_scalar("SELECT value FROM user_settings WHERE key = ?")
        .bind(key)
        .fetch_optional(conn)
        .await?;
    match raw {
        Some(raw) => Ok(Some(serde_json::from_str(&raw)?)),
        None => Ok(None),
    }
}

pub async fn set<T: Serialize>(
    conn: &mut SqliteConnection,
    key: &str,
    value: &T,
    updated_at: &str,
) -> AppResult<()> {
    let raw = serde_json::to_string(value)?;
    sqlx::query(
        "INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?) \
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .bind(key)
    .bind(raw)
    .bind(updated_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn delete(conn: &mut SqliteConnection, key: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM user_settings WHERE key = ?").bind(key).execute(conn).await?;
    Ok(())
}
