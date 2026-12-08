use sqlx::SqlitePool;
use uuid::Uuid;

use crate::{
    domain::{
        profile::{Profile, ProfileInput},
        settings::keys,
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{profile_repo, settings_repo},
};

pub async fn list(pool: &SqlitePool) -> AppResult<Vec<Profile>> {
    let mut conn = pool.acquire().await?;
    profile_repo::list(&mut conn).await
}

/// Creates a profile. The first profile ever created becomes the active one.
pub async fn create(pool: &SqlitePool, input: ProfileInput) -> AppResult<Profile> {
    let input = input.validated()?;
    let now = now_utc();
    let profile = Profile {
        id: Uuid::new_v4().to_string(),
        character_name: input.character_name,
        region: input.region,
        external_character_id: input.external_character_id,
        guild_name: input.guild_name,
        notes: input.notes,
        data_origin: "manual".into(),
        created_at: now.clone(),
        updated_at: now.clone(),
    };

    let mut tx = pool.begin().await?;
    profile_repo::insert(&mut tx, &profile).await?;
    let active: Option<Option<String>> =
        settings_repo::get(&mut tx, keys::ACTIVE_PROFILE_ID).await?;
    if active.flatten().is_none() {
        settings_repo::set(&mut tx, keys::ACTIVE_PROFILE_ID, &Some(&profile.id), &now).await?;
    }
    tx.commit().await?;

    log::info!("profile created: {}", profile.id);
    Ok(profile)
}

pub async fn update(pool: &SqlitePool, id: &str, input: ProfileInput) -> AppResult<Profile> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if !profile_repo::update(&mut tx, id, &input, &now_utc()).await? {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let profile =
        profile_repo::find(&mut tx, id).await?.ok_or(AppError::NotFound { entity: "profile" })?;
    tx.commit().await?;
    Ok(profile)
}

/// Deletes a profile and its goals (cascade). If it was active, another profile
/// (if any) becomes active.
pub async fn delete(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut tx = pool.begin().await?;
    if !profile_repo::delete(&mut tx, id).await? {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let active: Option<Option<String>> =
        settings_repo::get(&mut tx, keys::ACTIVE_PROFILE_ID).await?;
    if active.flatten().as_deref() == Some(id) {
        let next = profile_repo::first_id(&mut tx).await?;
        settings_repo::set(&mut tx, keys::ACTIVE_PROFILE_ID, &next, &now_utc()).await?;
    }
    tx.commit().await?;
    log::info!("profile deleted: {id}");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{settings_service, test_support},
        domain::profile::Region,
    };

    #[tokio::test]
    async fn first_profile_becomes_active() {
        let pool = test_support::pool().await;
        let first = test_support::profile(&pool, "Alpha").await;
        let _second = test_support::profile(&pool, "Beta").await;
        let settings = settings_service::get(&pool).await.unwrap();
        assert_eq!(settings.active_profile_id.as_deref(), Some(first.id.as_str()));
        assert_eq!(list(&pool).await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn update_replaces_fields_and_keeps_origin() {
        let pool = test_support::pool().await;
        let p = test_support::profile(&pool, "Alpha").await;
        let updated = update(
            &pool,
            &p.id,
            ProfileInput {
                character_name: "Alpha Prime".into(),
                region: Region::Asia,
                external_character_id: Some("abc".into()),
                guild_name: None,
                notes: Some("note".into()),
            },
        )
        .await
        .unwrap();
        assert_eq!(updated.character_name, "Alpha Prime");
        assert_eq!(updated.region, Region::Asia);
        assert_eq!(updated.data_origin, "manual");
        assert_eq!(updated.created_at, p.created_at);
    }

    #[tokio::test]
    async fn update_unknown_profile_is_not_found() {
        let pool = test_support::pool().await;
        let err = update(
            &pool,
            "missing",
            ProfileInput {
                character_name: "X".into(),
                region: Region::Europe,
                external_character_id: None,
                guild_name: None,
                notes: None,
            },
        )
        .await
        .unwrap_err();
        assert!(matches!(err, AppError::NotFound { .. }));
    }

    #[tokio::test]
    async fn deleting_active_profile_selects_another() {
        let pool = test_support::pool().await;
        let first = test_support::profile(&pool, "Alpha").await;
        let second = test_support::profile(&pool, "Beta").await;
        delete(&pool, &first.id).await.unwrap();
        let settings = settings_service::get(&pool).await.unwrap();
        assert_eq!(settings.active_profile_id.as_deref(), Some(second.id.as_str()));

        delete(&pool, &second.id).await.unwrap();
        let settings = settings_service::get(&pool).await.unwrap();
        assert_eq!(settings.active_profile_id, None);
    }
}
