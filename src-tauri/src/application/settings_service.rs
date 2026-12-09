use sqlx::{SqliteConnection, SqlitePool};

use crate::{
    domain::{
        market::MarketFees,
        profile::Region,
        settings::{AppSettings, Language, SettingsPatch, keys},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{data_source_repo, profile_repo, settings_repo},
};

pub(crate) async fn read(conn: &mut SqliteConnection) -> AppResult<AppSettings> {
    let defaults = AppSettings::default();
    let language: Option<Language> = settings_repo::get(conn, keys::LANGUAGE).await?;
    let default_region: Option<Region> = settings_repo::get(conn, keys::DEFAULT_REGION).await?;
    let active: Option<Option<String>> = settings_repo::get(conn, keys::ACTIVE_PROFILE_ID).await?;
    let market_fees: Option<MarketFees> = settings_repo::get(conn, keys::MARKET_FEES).await?;
    let capture_enabled: Option<bool> = settings_repo::get(conn, keys::CAPTURE_ENABLED).await?;
    Ok(AppSettings {
        language,
        default_region: default_region.unwrap_or(defaults.default_region),
        active_profile_id: active.flatten(),
        market_fees: market_fees.unwrap_or(defaults.market_fees),
        capture_enabled: capture_enabled.unwrap_or(defaults.capture_enabled),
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
    if let Some(fees) = patch.market_fees {
        let fees = fees.validated()?;
        settings_repo::set(&mut tx, keys::MARKET_FEES, &fees, &now).await?;
    }
    if let Some(enabled) = patch.capture_enabled {
        settings_repo::set(&mut tx, keys::CAPTURE_ENABLED, &enabled, &now).await?;
        // The sources list says whether the game is observed, never "active" while it is off.
        data_source_repo::set_enabled(&mut tx, "albion_capture", enabled, &now).await?;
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
            SettingsPatch { language: Some(Language::English), ..Default::default() },
        )
        .await
        .unwrap();
        assert_eq!(s.language, Some(Language::English));
        assert_eq!(s.default_region, Region::Europe);

        let s = update(
            &pool,
            SettingsPatch { default_region: Some(Region::Asia), ..Default::default() },
        )
        .await
        .unwrap();
        assert_eq!(s.language, Some(Language::English));
        assert_eq!(s.default_region, Region::Asia);
    }

    #[tokio::test]
    async fn the_capture_source_follows_its_option() {
        let pool = test_support::pool().await;
        let status = |pool: SqlitePool| async move {
            sqlx::query_scalar::<_, String>(
                "SELECT status FROM data_sources WHERE id = 'albion_capture'",
            )
            .fetch_one(&pool)
            .await
            .unwrap()
        };
        assert_eq!(status(pool.clone()).await, "disabled", "off by default, never shown active");
        let on = SettingsPatch { capture_enabled: Some(true), ..SettingsPatch::default() };
        update(&pool, on).await.unwrap();
        assert_eq!(status(pool.clone()).await, "enabled");
        let off = SettingsPatch { capture_enabled: Some(false), ..SettingsPatch::default() };
        update(&pool, off).await.unwrap();
        assert_eq!(status(pool).await, "disabled");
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

    #[tokio::test]
    async fn market_fees_default_then_validated_update() {
        let pool = test_support::pool().await;
        assert_eq!(get(&pool).await.unwrap().market_fees, MarketFees::default());

        let fees = MarketFees { premium: false, setup_fee_pct: 3.0, ..MarketFees::default() };
        let s = update(&pool, SettingsPatch { market_fees: Some(fees), ..Default::default() })
            .await
            .unwrap();
        assert_eq!(s.market_fees, fees);

        let bad = MarketFees { sales_tax_standard_pct: 80.0, ..fees };
        assert!(
            update(&pool, SettingsPatch { market_fees: Some(bad), ..Default::default() })
                .await
                .is_err()
        );
        assert_eq!(get(&pool).await.unwrap().market_fees, fees, "invalid patch changes nothing");
    }
}
