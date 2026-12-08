use sqlx::{FromRow, SqliteConnection};

use crate::{
    domain::goal::{Goal, GoalCategory, GoalInput, GoalStatus},
    error::{AppError, AppResult},
};

#[derive(FromRow)]
struct GoalRow {
    id: String,
    profile_id: String,
    title: String,
    description: Option<String>,
    category: String,
    status: String,
    progress_current: Option<i64>,
    progress_target: Option<i64>,
    due_date: Option<String>,
    created_at: String,
    updated_at: String,
    completed_at: Option<String>,
}

impl TryFrom<GoalRow> for Goal {
    type Error = AppError;

    fn try_from(row: GoalRow) -> AppResult<Self> {
        Ok(Goal {
            id: row.id,
            profile_id: row.profile_id,
            title: row.title,
            description: row.description,
            category: GoalCategory::parse(&row.category)?,
            status: GoalStatus::parse(&row.status)?,
            progress_current: row.progress_current,
            progress_target: row.progress_target,
            due_date: row.due_date,
            created_at: row.created_at,
            updated_at: row.updated_at,
            completed_at: row.completed_at,
        })
    }
}

macro_rules! select_goals {
    ($clause:literal) => {
        concat!(
            "SELECT id, profile_id, title, description, category, status, progress_current, ",
            "progress_target, due_date, created_at, updated_at, completed_at FROM goals ",
            $clause
        )
    };
}

/// Active goals first (closest due date first, undated last), then completed ones.
pub async fn list_for_profile(
    conn: &mut SqliteConnection,
    profile_id: &str,
) -> AppResult<Vec<Goal>> {
    let rows: Vec<GoalRow> = sqlx::query_as(select_goals!(
        "WHERE profile_id = ? ORDER BY status = 'completed', \
         CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date, created_at DESC"
    ))
    .bind(profile_id)
    .fetch_all(conn)
    .await?;
    rows.into_iter().map(Goal::try_from).collect()
}

pub async fn list_all(conn: &mut SqliteConnection) -> AppResult<Vec<Goal>> {
    let rows: Vec<GoalRow> =
        sqlx::query_as(select_goals!("ORDER BY created_at")).fetch_all(conn).await?;
    rows.into_iter().map(Goal::try_from).collect()
}

pub async fn find(conn: &mut SqliteConnection, id: &str) -> AppResult<Option<Goal>> {
    let row: Option<GoalRow> =
        sqlx::query_as(select_goals!("WHERE id = ?")).bind(id).fetch_optional(conn).await?;
    row.map(Goal::try_from).transpose()
}

pub async fn insert(conn: &mut SqliteConnection, goal: &Goal) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO goals (id, profile_id, title, description, category, status, progress_current, \
         progress_target, due_date, created_at, updated_at, completed_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&goal.id)
    .bind(&goal.profile_id)
    .bind(&goal.title)
    .bind(&goal.description)
    .bind(goal.category.as_str())
    .bind(goal.status.as_str())
    .bind(goal.progress_current)
    .bind(goal.progress_target)
    .bind(&goal.due_date)
    .bind(&goal.created_at)
    .bind(&goal.updated_at)
    .bind(&goal.completed_at)
    .execute(conn)
    .await?;
    Ok(())
}

pub async fn update(
    conn: &mut SqliteConnection,
    id: &str,
    input: &GoalInput,
    updated_at: &str,
) -> AppResult<bool> {
    let result = sqlx::query(
        "UPDATE goals SET title = ?, description = ?, category = ?, progress_current = ?, \
         progress_target = ?, due_date = ?, updated_at = ? WHERE id = ?",
    )
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.category.as_str())
    .bind(input.progress_current)
    .bind(input.progress_target)
    .bind(&input.due_date)
    .bind(updated_at)
    .bind(id)
    .execute(conn)
    .await?;
    Ok(result.rows_affected() > 0)
}

pub async fn set_status(
    conn: &mut SqliteConnection,
    id: &str,
    status: GoalStatus,
    completed_at: Option<&str>,
    updated_at: &str,
) -> AppResult<bool> {
    let result =
        sqlx::query("UPDATE goals SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?")
            .bind(status.as_str())
            .bind(completed_at)
            .bind(updated_at)
            .bind(id)
            .execute(conn)
            .await?;
    Ok(result.rows_affected() > 0)
}

pub async fn delete(conn: &mut SqliteConnection, id: &str) -> AppResult<bool> {
    let result = sqlx::query("DELETE FROM goals WHERE id = ?").bind(id).execute(conn).await?;
    Ok(result.rows_affected() > 0)
}

pub async fn delete_all(conn: &mut SqliteConnection) -> AppResult<()> {
    sqlx::query("DELETE FROM goals").execute(conn).await?;
    Ok(())
}
