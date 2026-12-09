//! Application error type, serialised to the frontend as `{ code, message, field? }`.
//!
//! `code` is a stable machine identifier the UI maps to a translated message;
//! `message` is a technical English description intended for logs/diagnostics.

use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("validation failed on `{field}`: {reason}")]
    Validation { field: &'static str, reason: String },

    #[error("{entity} not found")]
    NotFound { entity: &'static str },

    #[error("database error: {0}")]
    Database(#[from] sqlx::Error),

    #[error("migration error: {0}")]
    Migration(#[from] sqlx::migrate::MigrateError),

    #[error("serialization error: {0}")]
    Serialization(#[from] serde_json::Error),

    #[error("i/o error: {0}")]
    Io(#[from] std::io::Error),

    #[error("invalid backup file: {0}")]
    InvalidBackup(String),

    /// The remote service could not be reached (offline, DNS, timeout, TLS).
    #[error("network error: {0}")]
    Network(String),

    /// The provider asked us to slow down (HTTP 429). No request is sent before the delay.
    #[error("rate limited by provider, retry in {retry_after_secs}s")]
    RateLimited { retry_after_secs: u64 },

    /// The provider answered with an unexpected status or payload.
    #[error("provider error: {0}")]
    Provider(String),
}

impl AppError {
    pub fn validation(field: &'static str, reason: impl Into<String>) -> Self {
        Self::Validation { field, reason: reason.into() }
    }

    pub fn code(&self) -> &'static str {
        match self {
            Self::Validation { .. } => "validation",
            Self::NotFound { .. } => "not_found",
            Self::Database(_) | Self::Migration(_) => "database",
            Self::Serialization(_) => "serialization",
            Self::Io(_) => "io",
            Self::InvalidBackup(_) => "invalid_backup",
            Self::Network(_) => "network",
            Self::RateLimited { .. } => "rate_limited",
            Self::Provider(_) => "provider",
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ErrorPayload<'a> {
    code: &'a str,
    message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    field: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    retry_after_secs: Option<u64>,
}

impl Serialize for AppError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let field = match self {
            Self::Validation { field, .. } => Some(*field),
            _ => None,
        };
        let retry_after_secs = match self {
            Self::RateLimited { retry_after_secs } => Some(*retry_after_secs),
            _ => None,
        };
        ErrorPayload { code: self.code(), message: self.to_string(), field, retry_after_secs }
            .serialize(serializer)
    }
}

pub type AppResult<T> = Result<T, AppError>;
