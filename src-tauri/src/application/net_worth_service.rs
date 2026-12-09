//! Manual net worth snapshots per profile.

use sqlx::SqlitePool;
use uuid::Uuid;

use crate::{
    domain::{
        net_worth::{NetWorthEntry, NetWorthInput, NetWorthSource},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{net_worth_repo, profile_repo},
};

pub async fn list_for_profile(
    pool: &SqlitePool,
    profile_id: &str,
) -> AppResult<Vec<NetWorthEntry>> {
    let mut conn = pool.acquire().await?;
    net_worth_repo::list_for_profile(&mut conn, profile_id).await
}

pub async fn create(
    pool: &SqlitePool,
    profile_id: &str,
    input: NetWorthInput,
) -> AppResult<NetWorthEntry> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if profile_repo::find(&mut tx, profile_id).await?.is_none() {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let now = now_utc();
    let entry = NetWorthEntry {
        id: Uuid::new_v4().to_string(),
        profile_id: profile_id.to_owned(),
        recorded_on: input.recorded_on,
        liquid_silver: input.liquid_silver,
        assets_estimate: input.assets_estimate,
        note: input.note,
        source: NetWorthSource::Manual,
        created_at: now.clone(),
        updated_at: now,
    };
    net_worth_repo::insert(&mut tx, &entry).await?;
    // One entry per day: what the user typed replaces the automatic one.
    net_worth_repo::delete_capture(&mut tx, profile_id, &entry.recorded_on).await?;
    tx.commit().await?;
    Ok(entry)
}

pub async fn update(pool: &SqlitePool, id: &str, input: NetWorthInput) -> AppResult<NetWorthEntry> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if !net_worth_repo::update(&mut tx, id, &input, &now_utc()).await? {
        return Err(AppError::NotFound { entity: "net_worth_entry" });
    }
    let entry = net_worth_repo::find(&mut tx, id)
        .await?
        .ok_or(AppError::NotFound { entity: "net_worth_entry" })?;
    // The edited entry is now manual: an automatic one on its (possibly new) day goes away.
    net_worth_repo::delete_capture(&mut tx, &entry.profile_id, &entry.recorded_on).await?;
    tx.commit().await?;
    Ok(entry)
}

pub async fn delete(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if !net_worth_repo::delete(&mut conn, id).await? {
        return Err(AppError::NotFound { entity: "net_worth_entry" });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::{profile_service, test_support};

    fn input(day: &str, silver: i64) -> NetWorthInput {
        NetWorthInput {
            recorded_on: day.into(),
            liquid_silver: silver,
            assets_estimate: None,
            note: None,
        }
    }

    #[tokio::test]
    async fn lifecycle_is_chronological_and_cascades() {
        let pool = test_support::pool().await;
        let p = test_support::profile(&pool, "Alpha").await;

        let late = create(&pool, &p.id, input("2026-12-09", 2_000_000)).await.unwrap();
        create(&pool, &p.id, input("2026-12-01", 1_000_000)).await.unwrap();
        let list = list_for_profile(&pool, &p.id).await.unwrap();
        assert_eq!(
            list.iter().map(|e| e.recorded_on.as_str()).collect::<Vec<_>>(),
            ["2026-12-01", "2026-12-09"]
        );

        let updated = update(
            &pool,
            &late.id,
            NetWorthInput { assets_estimate: Some(500_000), ..input("2026-12-09", 2_100_000) },
        )
        .await
        .unwrap();
        assert_eq!((updated.liquid_silver, updated.assets_estimate), (2_100_000, Some(500_000)));

        delete(&pool, &late.id).await.unwrap();
        assert!(matches!(delete(&pool, &late.id).await, Err(AppError::NotFound { .. })));

        profile_service::delete(&pool, &p.id).await.unwrap();
        let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM net_worth_entries")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(left, 0);
    }

    #[tokio::test]
    async fn requires_existing_profile_and_valid_input() {
        let pool = test_support::pool().await;
        assert!(matches!(
            create(&pool, "ghost", input("2026-12-09", 1)).await,
            Err(AppError::NotFound { .. })
        ));
        let p = test_support::profile(&pool, "Alpha").await;
        assert!(matches!(
            create(&pool, &p.id, input("2026-12-09", -1)).await,
            Err(AppError::Validation { .. })
        ));
    }
}
