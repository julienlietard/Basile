use sqlx::{SqliteConnection, SqlitePool};

use crate::{
    domain::{
        profile::Region,
        settings::{AppSettings, Language, SettingsPatch, keys},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{profile_repo, settings_repo},
};

pub(crate) async fn read(conn: &mut SqliteConnection) -> AppResult<AppSettings> {
    let defaults = AppSettings::default();
    let language: Option<Language> = settings_repo::get(conn, keys::LANGUAGE).await?;
    let default_region: Option<Region> = settings_repo::get(conn, keys::DEFAULT_REGION).await?;
    let active: Option<Option<String>> = settings_repo::get(conn, keys::ACTIVE_PROFILE_ID).await?;
    Ok(AppSettings {
        language,
        default_region: default_region.unwrap_or(defaults.default_region),
        active_profile_id: active.flatten(),
    })
}

pub async fn get(pool: &SqlitePool) -> AppResult<AppSettings> {
    let mut conn = pool.acquire().await?;
    read(&mut conn).await
}

pub async fn update(pool: &SqlitePool, patch: SettingsPatch) -> AppResult<AppSettings> {
    let now = now_utc();
    let mut tx = pool.begin().await?;
    if let Some(language) = patch.language {
        settings_repo::set(&mut tx, keys::LANGUAGE, &language, &now).await?;
    }
    if let Some(region) = patch.default_region {
        settings_repo::set(&mut tx, keys::DEFAULT_REGION, &region, &now).await?;
    }
    let settings = read(&mut tx).await?;
    tx.commit().await?;
    Ok(settings)
}

pub async fn set_active_profile(
    pool: &SqlitePool,
    profile_id: Option<String>,
) -> AppResult<AppSettings> {
    let mut tx = pool.begin().await?;
    if let Some(id) = &profile_id
        && profile_repo::find(&mut tx, id).await?.is_none()
    {
        return Err(AppError::NotFound { entity: "profile" });
    }
    settings_repo::set(&mut tx, keys::ACTIVE_PROFILE_ID, &profile_id, &now_utc()).await?;
    let settings = read(&mut tx).await?;
    tx.commit().await?;
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::test_support;

    #[tokio::test]
    async fn defaults_when_nothing_is_stored() {
        let pool = test_support::pool().await;
        assert_eq!(get(&pool).await.unwrap(), AppSettings::default());
    }

    #[tokio::test]
    async fn patch_updates_only_given_fields() {
        let pool = test_support::pool().await;
        let s = update(
            &pool,
            SettingsPatch { language: Some(Language::English), default_region: None },
        )
        .await
        .unwrap();
        assert_eq!(s.language, Some(Language::English));
        assert_eq!(s.default_region, Region::Europe);

        let s = update(&pool, SettingsPatch { language: None, default_region: Some(Region::Asia) })
            .await
            .unwrap();
        assert_eq!(s.language, Some(Language::English));
        assert_eq!(s.default_region, Region::Asia);
    }

    #[tokio::test]
    async fn active_profile_must_exist() {
        let pool = test_support::pool().await;
        assert!(set_active_profile(&pool, Some("missing".into())).await.is_err());
        let a = test_support::profile(&pool, "A").await;
        let b = test_support::profile(&pool, "B").await;
        let s = set_active_profile(&pool, Some(b.id.clone())).await.unwrap();
        assert_eq!(s.active_profile_id, Some(b.id));
        let s = set_active_profile(&pool, None).await.unwrap();
        assert_eq!(s.active_profile_id, None);
        let _ = a;
    }
}
