//! Personal activity guides: written by the player, with the date they last checked them.

use chrono::{NaiveDate, Utc};
use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use crate::{
    domain::{
        guide::{Guide, GuideInput, valid_verified_on},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{build_repo, guide_repo},
};

fn today() -> NaiveDate {
    Utc::now().date_naive()
}

async fn found(conn: &mut SqliteConnection, id: &str) -> AppResult<Guide> {
    guide_repo::find(conn, id).await?.ok_or(AppError::NotFound { entity: "guide" })
}

/// Links to builds that no longer exist are dropped when the guide is saved.
async fn existing_builds(conn: &mut SqliteConnection, ids: Vec<String>) -> AppResult<Vec<String>> {
    let mut kept = Vec::with_capacity(ids.len());
    for id in ids {
        if build_repo::find(conn, &id).await?.is_some() {
            kept.push(id);
        }
    }
    Ok(kept)
}

pub async fn list(pool: &SqlitePool) -> AppResult<Vec<Guide>> {
    let mut conn = pool.acquire().await?;
    guide_repo::list(&mut conn).await
}

pub async fn get(pool: &SqlitePool, id: &str) -> AppResult<Guide> {
    let mut conn = pool.acquire().await?;
    found(&mut conn, id).await
}

pub async fn create(pool: &SqlitePool, input: GuideInput) -> AppResult<Guide> {
    let input = input.validated(today())?;
    let mut tx = pool.begin().await?;
    let now = now_utc();
    let guide = Guide {
        id: Uuid::new_v4().to_string(),
        title: input.title,
        activity: input.activity,
        summary: input.summary,
        body: input.body,
        checklist: input.checklist,
        tags: input.tags,
        build_ids: existing_builds(&mut tx, input.build_ids).await?,
        zone_ids: input.zone_ids,
        source: input.source,
        verified_on: input.verified_on,
        favorite: false,
        created_at: now.clone(),
        updated_at: now,
    };
    guide_repo::save(&mut tx, &guide).await?;
    tx.commit().await?;
    Ok(guide)
}

pub async fn update(pool: &SqlitePool, id: &str, input: GuideInput) -> AppResult<Guide> {
    let input = input.validated(today())?;
    let mut tx = pool.begin().await?;
    let current = found(&mut tx, id).await?;
    let guide = Guide {
        title: input.title,
        activity: input.activity,
        summary: input.summary,
        body: input.body,
        checklist: input.checklist,
        tags: input.tags,
        build_ids: existing_builds(&mut tx, input.build_ids).await?,
        zone_ids: input.zone_ids,
        source: input.source,
        verified_on: input.verified_on,
        updated_at: now_utc(),
        ..current
    };
    guide_repo::save(&mut tx, &guide).await?;
    tx.commit().await?;
    Ok(guide)
}

/// Favourite is a view preference: it does not change `updated_at`.
pub async fn set_favorite(pool: &SqlitePool, id: &str, favorite: bool) -> AppResult<Guide> {
    let mut tx = pool.begin().await?;
    let guide = Guide { favorite, ..found(&mut tx, id).await? };
    guide_repo::save(&mut tx, &guide).await?;
    tx.commit().await?;
    Ok(guide)
}

/// "Checked in game on…": only the verification date changes.
pub async fn set_verified(
    pool: &SqlitePool,
    id: &str,
    verified_on: Option<String>,
) -> AppResult<Guide> {
    let verified_on = valid_verified_on(verified_on, today())?;
    let mut tx = pool.begin().await?;
    let guide = Guide { verified_on, ..found(&mut tx, id).await? };
    guide_repo::save(&mut tx, &guide).await?;
    tx.commit().await?;
    Ok(guide)
}

pub async fn delete(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if !guide_repo::delete(&mut conn, id).await? {
        return Err(AppError::NotFound { entity: "guide" });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{build_service, test_support},
        domain::{
            build::{BuildContent, BuildInput},
            guide::Activity,
        },
    };

    fn input(build_ids: Vec<String>) -> GuideInput {
        GuideInput {
            title: "Portails infernaux 2v2".into(),
            activity: Activity::Hellgate,
            summary: Some("Le tour rapide".into()),
            body: Some("# Déroulé\n1. Entrer\n2. Sortir".into()),
            checklist: vec!["Réparer".into()],
            tags: vec!["2v2".into()],
            build_ids,
            zone_ids: vec!["0342".into()],
            source: Some("Un ami".into()),
            verified_on: None,
        }
    }

    #[tokio::test]
    async fn create_edit_verify_and_delete() {
        let pool = test_support::pool().await;
        let build = build_service::create(
            &pool,
            BuildInput {
                name: "Arc".into(),
                content: BuildContent::Pvp,
                group_size: None,
                notes: None,
                tags: vec![],
                slots: vec![],
            },
        )
        .await
        .unwrap();

        // A link to a build that does not exist is dropped.
        let created = create(&pool, input(vec![build.id.clone(), "ghost".into()])).await.unwrap();
        assert_eq!(created.build_ids, vec![build.id.clone()]);
        assert_eq!(created.verified_on, None);
        assert!(!created.favorite);

        let fav = set_favorite(&pool, &created.id, true).await.unwrap();
        assert!(fav.favorite);
        assert_eq!(fav.updated_at, created.updated_at);

        let verified = set_verified(&pool, &created.id, Some("2026-12-01".into())).await.unwrap();
        assert_eq!(verified.verified_on.as_deref(), Some("2026-12-01"));
        assert!(set_verified(&pool, &created.id, Some("2999-01-01".into())).await.is_err());

        let mut changed = input(vec![]);
        changed.title = "Portails 5v5".into();
        changed.verified_on = Some("2026-12-02".into());
        let edited = update(&pool, &created.id, changed).await.unwrap();
        assert_eq!(edited.title, "Portails 5v5");
        assert!(edited.favorite, "editing keeps the favourite flag");
        assert_eq!(edited.created_at, created.created_at);
        assert!(edited.build_ids.is_empty());

        let all = list(&pool).await.unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(get(&pool, &created.id).await.unwrap(), edited);

        delete(&pool, &created.id).await.unwrap();
        assert!(matches!(get(&pool, &created.id).await, Err(AppError::NotFound { .. })));
        assert!(matches!(delete(&pool, &created.id).await, Err(AppError::NotFound { .. })));
    }

    #[tokio::test]
    async fn invalid_input_is_refused() {
        let pool = test_support::pool().await;
        let mut bad = input(vec![]);
        bad.title = " ".into();
        assert!(matches!(create(&pool, bad).await, Err(AppError::Validation { .. })));
        assert!(list(&pool).await.unwrap().is_empty());
    }
}
