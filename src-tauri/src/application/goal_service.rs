use sqlx::SqlitePool;
use uuid::Uuid;

use crate::{
    domain::{
        goal::{Goal, GoalInput, GoalStatus},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{goal_repo, profile_repo},
};

pub async fn list_for_profile(pool: &SqlitePool, profile_id: &str) -> AppResult<Vec<Goal>> {
    let mut conn = pool.acquire().await?;
    goal_repo::list_for_profile(&mut conn, profile_id).await
}

pub async fn create(pool: &SqlitePool, profile_id: &str, input: GoalInput) -> AppResult<Goal> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if profile_repo::find(&mut tx, profile_id).await?.is_none() {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let now = now_utc();
    let goal = Goal {
        id: Uuid::new_v4().to_string(),
        profile_id: profile_id.to_owned(),
        title: input.title,
        description: input.description,
        category: input.category,
        status: GoalStatus::Active,
        progress_current: input.progress_current,
        progress_target: input.progress_target,
        due_date: input.due_date,
        created_at: now.clone(),
        updated_at: now,
        completed_at: None,
    };
    goal_repo::insert(&mut tx, &goal).await?;
    tx.commit().await?;
    Ok(goal)
}

pub async fn update(pool: &SqlitePool, id: &str, input: GoalInput) -> AppResult<Goal> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if !goal_repo::update(&mut tx, id, &input, &now_utc()).await? {
        return Err(AppError::NotFound { entity: "goal" });
    }
    let goal = goal_repo::find(&mut tx, id).await?.ok_or(AppError::NotFound { entity: "goal" })?;
    tx.commit().await?;
    Ok(goal)
}

/// Marks a goal completed (records `completed_at`) or re-opens it.
pub async fn set_status(pool: &SqlitePool, id: &str, status: GoalStatus) -> AppResult<Goal> {
    let now = now_utc();
    let completed_at = match status {
        GoalStatus::Completed => Some(now.as_str()),
        GoalStatus::Active => None,
    };
    let mut tx = pool.begin().await?;
    if !goal_repo::set_status(&mut tx, id, status, completed_at, &now).await? {
        return Err(AppError::NotFound { entity: "goal" });
    }
    let goal = goal_repo::find(&mut tx, id).await?.ok_or(AppError::NotFound { entity: "goal" })?;
    tx.commit().await?;
    Ok(goal)
}

pub async fn delete(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if !goal_repo::delete(&mut conn, id).await? {
        return Err(AppError::NotFound { entity: "goal" });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{profile_service, test_support},
        domain::goal::GoalCategory,
    };

    fn input(title: &str) -> GoalInput {
        GoalInput {
            title: title.into(),
            description: None,
            category: GoalCategory::Economy,
            progress_current: None,
            progress_target: Some(1_000_000),
            due_date: None,
        }
    }

    #[tokio::test]
    async fn goal_lifecycle() {
        let pool = test_support::pool().await;
        let p = test_support::profile(&pool, "Alpha").await;

        let goal = create(&pool, &p.id, input("Gagner 1M silver")).await.unwrap();
        assert_eq!(goal.status, GoalStatus::Active);
        assert_eq!(goal.progress_current, Some(0));

        let updated = update(
            &pool,
            &goal.id,
            GoalInput { progress_current: Some(250_000), ..input("Gagner 1M silver") },
        )
        .await
        .unwrap();
        assert_eq!(updated.progress_current, Some(250_000));

        let done = set_status(&pool, &goal.id, GoalStatus::Completed).await.unwrap();
        assert_eq!(done.status, GoalStatus::Completed);
        assert!(done.completed_at.is_some());

        let reopened = set_status(&pool, &goal.id, GoalStatus::Active).await.unwrap();
        assert_eq!(reopened.completed_at, None);

        delete(&pool, &goal.id).await.unwrap();
        assert!(list_for_profile(&pool, &p.id).await.unwrap().is_empty());
        assert!(matches!(delete(&pool, &goal.id).await, Err(AppError::NotFound { .. })));
    }

    #[tokio::test]
    async fn goals_require_existing_profile_and_cascade_on_delete() {
        let pool = test_support::pool().await;
        assert!(matches!(
            create(&pool, "missing", input("x")).await,
            Err(AppError::NotFound { entity: "profile" })
        ));

        let p = test_support::profile(&pool, "Alpha").await;
        create(&pool, &p.id, input("a")).await.unwrap();
        create(&pool, &p.id, input("b")).await.unwrap();
        profile_service::delete(&pool, &p.id).await.unwrap();
        let remaining: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM goals").fetch_one(&pool).await.unwrap();
        assert_eq!(remaining, 0);
    }

    #[tokio::test]
    async fn completed_goals_are_listed_last() {
        let pool = test_support::pool().await;
        let p = test_support::profile(&pool, "Alpha").await;
        let a = create(&pool, &p.id, input("a")).await.unwrap();
        create(&pool, &p.id, input("b")).await.unwrap();
        set_status(&pool, &a.id, GoalStatus::Completed).await.unwrap();
        let goals = list_for_profile(&pool, &p.id).await.unwrap();
        assert_eq!(goals.last().unwrap().id, a.id);
    }
}
