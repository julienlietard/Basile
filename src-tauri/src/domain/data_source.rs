use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DataSourceStatus {
    /// No adapter configured yet: no data is fetched and none is displayed.
    NotConfigured,
    Enabled,
    Disabled,
}

impl DataSourceStatus {
    pub fn parse(value: &str) -> Self {
        match value {
            "enabled" => Self::Enabled,
            "disabled" => Self::Disabled,
            _ => Self::NotConfigured,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRun {
    pub id: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub status: String,
    pub items_count: Option<i64>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataSource {
    pub id: String,
    pub kind: String,
    pub homepage_url: String,
    pub status: DataSourceStatus,
    /// Community data is never presented as official.
    pub is_official: bool,
    pub last_success_at: Option<String>,
    pub last_error: Option<String>,
    pub last_sync: Option<SyncRun>,
}
