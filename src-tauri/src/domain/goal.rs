use serde::{Deserialize, Serialize};

use super::{text, time};
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GoalCategory {
    Economy,
    Combat,
    Gathering,
    Crafting,
    Progression,
    Exploration,
    Other,
}

impl GoalCategory {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Economy => "economy",
            Self::Combat => "combat",
            Self::Gathering => "gathering",
            Self::Crafting => "crafting",
            Self::Progression => "progression",
            Self::Exploration => "exploration",
            Self::Other => "other",
        }
    }

    pub fn parse(value: &str) -> AppResult<Self> {
        Ok(match value {
            "economy" => Self::Economy,
            "combat" => Self::Combat,
            "gathering" => Self::Gathering,
            "crafting" => Self::Crafting,
            "progression" => Self::Progression,
            "exploration" => Self::Exploration,
            "other" => Self::Other,
            _ => return Err(AppError::validation("category", "unknown_category")),
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GoalStatus {
    Active,
    Completed,
}

impl GoalStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Completed => "completed",
        }
    }

    pub fn parse(value: &str) -> AppResult<Self> {
        match value {
            "active" => Ok(Self::Active),
            "completed" => Ok(Self::Completed),
            _ => Err(AppError::validation("status", "unknown_status")),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: String,
    pub profile_id: String,
    pub title: String,
    pub description: Option<String>,
    pub category: GoalCategory,
    pub status: GoalStatus,
    /// `None` = progress not tracked (not zero).
    pub progress_current: Option<i64>,
    pub progress_target: Option<i64>,
    pub due_date: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalInput {
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    pub category: GoalCategory,
    #[serde(default)]
    pub progress_current: Option<i64>,
    #[serde(default)]
    pub progress_target: Option<i64>,
    #[serde(default)]
    pub due_date: Option<String>,
}

pub const TITLE_MAX: usize = 120;
pub const DESCRIPTION_MAX: usize = 2000;

impl GoalInput {
    pub fn validated(self) -> AppResult<Self> {
        let title = text::required("title", &self.title, TITLE_MAX)?;
        let description = text::optional("description", self.description, DESCRIPTION_MAX)?;

        if let Some(current) = self.progress_current
            && current < 0
        {
            return Err(AppError::validation("progressCurrent", "negative"));
        }
        if let Some(target) = self.progress_target
            && target <= 0
        {
            return Err(AppError::validation("progressTarget", "not_positive"));
        }
        if self.progress_current.is_some() && self.progress_target.is_none() {
            return Err(AppError::validation("progressTarget", "required_with_current"));
        }

        let due_date = match text::optional("dueDate", self.due_date, 10)? {
            Some(raw) => Some(time::parse_calendar_date("dueDate", &raw)?),
            None => None,
        };

        Ok(Self {
            title,
            description,
            category: self.category,
            // A target without a current value starts at zero progress: the user
            // explicitly chose to track progress, so zero is a real value here.
            progress_current: match (self.progress_current, self.progress_target) {
                (None, Some(_)) => Some(0),
                (current, _) => current,
            },
            progress_target: self.progress_target,
            due_date,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> GoalInput {
        GoalInput {
            title: " Atteindre T8 ".into(),
            description: Some(String::new()),
            category: GoalCategory::Progression,
            progress_current: None,
            progress_target: None,
            due_date: None,
        }
    }

    #[test]
    fn validation_trims_and_normalises() {
        let v = input().validated().unwrap();
        assert_eq!(v.title, "Atteindre T8");
        assert_eq!(v.description, None);
        assert_eq!(v.progress_current, None);
    }

    #[test]
    fn target_without_current_starts_at_zero() {
        let v = GoalInput { progress_target: Some(100), ..input() }.validated().unwrap();
        assert_eq!(v.progress_current, Some(0));
    }

    #[test]
    fn invalid_progress_is_rejected() {
        assert!(GoalInput { progress_target: Some(0), ..input() }.validated().is_err());
        assert!(
            GoalInput { progress_current: Some(-1), progress_target: Some(5), ..input() }
                .validated()
                .is_err()
        );
        assert!(GoalInput { progress_current: Some(3), ..input() }.validated().is_err());
    }

    #[test]
    fn due_date_is_validated() {
        assert!(GoalInput { due_date: Some("2026-02-30".into()), ..input() }.validated().is_err());
        let v = GoalInput { due_date: Some("2026-02-28".into()), ..input() }.validated().unwrap();
        assert_eq!(v.due_date.as_deref(), Some("2026-02-28"));
    }

    #[test]
    fn enums_round_trip() {
        for c in [
            GoalCategory::Economy,
            GoalCategory::Combat,
            GoalCategory::Gathering,
            GoalCategory::Crafting,
            GoalCategory::Progression,
            GoalCategory::Exploration,
            GoalCategory::Other,
        ] {
            assert_eq!(GoalCategory::parse(c.as_str()).unwrap(), c);
        }
        assert_eq!(GoalStatus::parse("completed").unwrap(), GoalStatus::Completed);
    }
}
