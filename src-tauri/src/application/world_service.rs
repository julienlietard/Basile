//! World reference: on-demand import from the game files, routes between zones, favourite zones.

use sqlx::SqlitePool;
use uuid::Uuid;

use super::ports::WorldSource;
use crate::{
    domain::{
        time::now_utc,
        world::{self, Avoid, FavoriteInput, Route, WorldView, ZoneFavorite},
    },
    error::{AppError, AppResult},
    infrastructure::database::{data_source_repo, world_repo},
};

/// Downloads the world reference and replaces the local copy in one transaction.
/// On failure the previous copy is kept and the error is recorded.
pub async fn import<S: WorldSource>(pool: &SqlitePool, source: &S) -> AppResult<WorldView> {
    let run_id = Uuid::new_v4().to_string();
    {
        let mut conn = pool.acquire().await?;
        data_source_repo::start_sync_run(&mut conn, &run_id, source.source_id(), &now_utc())
            .await?;
    }
    let data = match source.fetch().await {
        Ok(data) => data,
        Err(err) => {
            log::warn!("world import failed: {err}");
            let at = now_utc();
            let message = err.to_string();
            let mut conn = pool.acquire().await?;
            data_source_repo::finish_sync_run(&mut conn, &run_id, &at, Err(&message)).await?;
            data_source_repo::record_failure(&mut conn, source.source_id(), &message, &at).await?;
            return Err(err);
        }
    };
    let at = now_utc();
    let mut tx = pool.begin().await?;
    world_repo::replace(&mut tx, &data).await?;
    data_source_repo::set_enabled(&mut tx, source.source_id(), true, &at).await?;
    data_source_repo::record_success(&mut tx, source.source_id(), &at).await?;
    data_source_repo::finish_sync_run(&mut tx, &run_id, &at, Ok(data.zones.len() as i64)).await?;
    tx.commit().await?;
    log::info!("world imported: {} zones, {} links", data.zones.len(), data.links.len());
    view(pool, source.source_id()).await
}

pub async fn view(pool: &SqlitePool, source_id: &str) -> AppResult<WorldView> {
    let mut conn = pool.acquire().await?;
    let data = world_repo::load(&mut conn).await?;
    let favorites = world_repo::favorites(&mut conn).await?;
    let imported_at = if data.zones.is_empty() {
        None
    } else {
        data_source_repo::last_success_at(&mut conn, source_id).await?
    };
    Ok(WorldView { zones: data.zones, links: data.links, favorites, imported_at })
}

/// `None` when the two zones are not connected (another continent without a portal).
pub async fn route(
    pool: &SqlitePool,
    from: &str,
    to: &str,
    avoid: Avoid,
) -> AppResult<Option<Route>> {
    let mut conn = pool.acquire().await?;
    let data = world_repo::load(&mut conn).await?;
    world::route(&data, from, to, avoid)
}

pub async fn save_favorite(pool: &SqlitePool, input: FavoriteInput) -> AppResult<ZoneFavorite> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    world_repo::upsert_favorite(
        &mut tx,
        &ZoneFavorite { zone_id: input.zone_id.clone(), note: input.note, created_at: now_utc() },
    )
    .await?;
    let saved = world_repo::favorites(&mut tx)
        .await?
        .into_iter()
        .find(|f| f.zone_id == input.zone_id)
        .ok_or_else(|| AppError::NotFound { entity: "favorite" })?;
    tx.commit().await?;
    Ok(saved)
}

pub async fn delete_favorite(pool: &SqlitePool, zone_id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if world_repo::delete_favorite(&mut conn, zone_id).await? {
        Ok(())
    } else {
        Err(AppError::NotFound { entity: "favorite" })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::test_support,
        domain::world::{WorldData, tests::sample},
    };

    struct FakeWorld(Option<WorldData>);

    impl WorldSource for FakeWorld {
        fn source_id(&self) -> &'static str {
            "ao_bin_dumps_world"
        }
        async fn fetch(&self) -> AppResult<WorldData> {
            self.0.clone().ok_or_else(|| AppError::Network("offline".into()))
        }
    }

    #[tokio::test]
    async fn imports_routes_and_keeps_favorites() {
        let pool = test_support::pool().await;
        assert!(view(&pool, "ao_bin_dumps_world").await.unwrap().imported_at.is_none());
        assert!(import(&pool, &FakeWorld(None)).await.is_err());

        let v = import(&pool, &FakeWorld(Some(sample()))).await.unwrap();
        assert_eq!(v.zones.len(), 7);
        assert_eq!(v.links.len(), 6);
        assert!(v.imported_at.is_some());

        let r = route(&pool, "A", "B", Avoid::Lethal).await.unwrap().unwrap();
        assert_eq!(r.jumps, 3);
        assert!(route(&pool, "A", "LONE", Avoid::Nothing).await.unwrap().is_none());

        let fav =
            save_favorite(&pool, FavoriteInput { zone_id: "R".into(), note: "T6 hide".into() })
                .await
                .unwrap();
        let again = save_favorite(&pool, FavoriteInput { zone_id: "R".into(), note: "T7".into() })
            .await
            .unwrap();
        assert_eq!(again.note, "T7");
        assert_eq!(again.created_at, fav.created_at, "a note change keeps the date");

        // A failed re-import keeps the reference; a successful one keeps the favourites.
        assert!(import(&pool, &FakeWorld(None)).await.is_err());
        let after = import(&pool, &FakeWorld(Some(sample()))).await.unwrap();
        assert_eq!(after.favorites.len(), 1);

        delete_favorite(&pool, "R").await.unwrap();
        assert!(matches!(delete_favorite(&pool, "R").await, Err(AppError::NotFound { .. })));
    }
}
