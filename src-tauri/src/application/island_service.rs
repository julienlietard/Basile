//! Islands of a profile: plots and their crops, and the harvest log.

use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use crate::{
    domain::{
        island::{Harvest, HarvestInput, HarvestView, Island, IslandInput, IslandView, PlotView},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{catalog_repo, island_repo, profile_repo},
};

/// Harvests shown with an island (the most recent); older ones stay stored and in backups.
const HARVESTS_SHOWN: i64 = 200;

fn new_id() -> String {
    Uuid::new_v4().to_string()
}

async fn view(conn: &mut SqliteConnection, island: Island) -> AppResult<IslandView> {
    let mut plots = Vec::with_capacity(island.plots.len());
    for plot in island.plots {
        let crop = match &plot.crop_item_id {
            Some(id) => catalog_repo::find(conn, id).await?,
            None => None,
        };
        plots.push(PlotView { plot, crop });
    }
    let mut harvests = Vec::new();
    for harvest in island_repo::harvests(conn, &island.id, HARVESTS_SHOWN).await? {
        let item = catalog_repo::find(conn, &harvest.item_id).await?;
        harvests.push(HarvestView { harvest, item });
    }
    Ok(IslandView {
        id: island.id,
        profile_id: island.profile_id,
        name: island.name,
        kind: island.kind,
        level: island.level,
        notes: island.notes,
        plots,
        harvests,
        created_at: island.created_at,
        updated_at: island.updated_at,
    })
}

pub async fn list_for_profile(pool: &SqlitePool, profile_id: &str) -> AppResult<Vec<IslandView>> {
    let mut conn = pool.acquire().await?;
    let mut out = Vec::new();
    for island in island_repo::list_for_profile(&mut conn, profile_id).await? {
        out.push(view(&mut conn, island).await?);
    }
    Ok(out)
}

pub async fn create(
    pool: &SqlitePool,
    profile_id: &str,
    input: IslandInput,
) -> AppResult<IslandView> {
    let valid = input.validated(new_id)?;
    let mut tx = pool.begin().await?;
    if profile_repo::find(&mut tx, profile_id).await?.is_none() {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let now = now_utc();
    let island = Island {
        id: new_id(),
        profile_id: profile_id.to_owned(),
        name: valid.name,
        kind: valid.kind,
        level: valid.level,
        notes: valid.notes,
        plots: valid.plots,
        created_at: now.clone(),
        updated_at: now,
    };
    island_repo::save(&mut tx, &island).await?;
    let out = view(&mut tx, island).await?;
    tx.commit().await?;
    Ok(out)
}

pub async fn update(pool: &SqlitePool, id: &str, input: IslandInput) -> AppResult<IslandView> {
    let valid = input.validated(new_id)?;
    let mut tx = pool.begin().await?;
    let mut island =
        island_repo::find(&mut tx, id).await?.ok_or(AppError::NotFound { entity: "island" })?;
    island.name = valid.name;
    island.kind = valid.kind;
    island.level = valid.level;
    island.notes = valid.notes;
    island.plots = valid.plots;
    island.updated_at = now_utc();
    island_repo::save(&mut tx, &island).await?;
    let kept: Vec<String> = island.plots.iter().map(|p| p.id.clone()).collect();
    island_repo::unlink_removed_plots(&mut tx, id, &kept).await?;
    let out = view(&mut tx, island).await?;
    tx.commit().await?;
    Ok(out)
}

pub async fn delete(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if !island_repo::delete(&mut conn, id).await? {
        return Err(AppError::NotFound { entity: "island" });
    }
    Ok(())
}

pub async fn add_harvest(
    pool: &SqlitePool,
    island_id: &str,
    input: HarvestInput,
) -> AppResult<IslandView> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    let island = island_repo::find(&mut tx, island_id)
        .await?
        .ok_or(AppError::NotFound { entity: "island" })?;
    if let Some(plot) = &input.plot_id
        && !island.plots.iter().any(|p| &p.id == plot)
    {
        return Err(AppError::validation("plotId", "unknown_plot"));
    }
    let harvest = Harvest {
        id: new_id(),
        island_id: island_id.to_owned(),
        plot_id: input.plot_id,
        harvested_on: input.harvested_on,
        item_id: input.item_id,
        quantity: input.quantity,
        created_at: now_utc(),
    };
    island_repo::insert_harvest(&mut tx, &harvest).await?;
    let out = view(&mut tx, island).await?;
    tx.commit().await?;
    Ok(out)
}

pub async fn delete_harvest(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if !island_repo::delete_harvest(&mut conn, id).await? {
        return Err(AppError::NotFound { entity: "harvest" });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::test_support,
        domain::island::{Building, IslandKind, PlotInput},
    };

    fn plot(id: Option<&str>, building: Building, crop: Option<&str>) -> PlotInput {
        PlotInput {
            id: id.map(str::to_owned),
            building,
            crop_item_id: crop.map(str::to_owned),
            planted_on: Some("2026-12-08".into()),
            notes: None,
        }
    }

    fn island(plots: Vec<PlotInput>) -> IslandInput {
        IslandInput {
            name: "  Île de Martlock ".into(),
            kind: IslandKind::Personal,
            level: Some(4),
            notes: None,
            plots,
        }
    }

    #[tokio::test]
    async fn plots_keep_their_ids_and_harvests_survive_a_removed_plot() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "Basilus").await;
        let created = create(
            &pool,
            &profile.id,
            island(vec![
                plot(None, Building::Farm, Some("T4_FARM_CARROT_SEED")),
                plot(None, Building::Pasture, None),
            ]),
        )
        .await
        .unwrap();
        assert_eq!(created.name, "Île de Martlock");
        let farm = created.plots[0].plot.id.clone();
        let pasture = created.plots[1].plot.id.clone();

        let harvest = HarvestInput {
            harvested_on: "2026-12-09".into(),
            plot_id: Some(farm.clone()),
            item_id: "T4_CARROT".into(),
            quantity: 54,
        };
        let with = add_harvest(&pool, &created.id, harvest).await.unwrap();
        assert_eq!(with.harvests.len(), 1);
        assert_eq!(with.harvests[0].harvest.quantity, 54);

        // The farm is removed, the pasture kept (same id): the harvest stays, unlinked.
        let edited =
            update(&pool, &created.id, island(vec![plot(Some(&pasture), Building::Kennel, None)]))
                .await
                .unwrap();
        assert_eq!(edited.plots.len(), 1);
        assert_eq!(edited.plots[0].plot.id, pasture);
        assert_eq!(edited.harvests[0].harvest.plot_id, None);

        delete(&pool, &created.id).await.unwrap();
        assert!(list_for_profile(&pool, &profile.id).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn invalid_inputs_are_refused() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "Basilus").await;
        let mut bad = island(vec![]);
        bad.level = Some(9);
        assert!(matches!(create(&pool, &profile.id, bad).await, Err(AppError::Validation { .. })));
        let ok = create(&pool, &profile.id, island(vec![])).await.unwrap();
        let harvest = |plot: Option<&str>, quantity| HarvestInput {
            harvested_on: "2026-12-09".into(),
            plot_id: plot.map(str::to_owned),
            item_id: "T4_CARROT".into(),
            quantity,
        };
        assert!(add_harvest(&pool, &ok.id, harvest(None, 0)).await.is_err());
        assert!(add_harvest(&pool, &ok.id, harvest(Some("elsewhere"), 3)).await.is_err());
        assert!(add_harvest(&pool, "nope", harvest(None, 3)).await.is_err());
        assert!(create(&pool, "nobody", island(vec![])).await.is_err());
    }
}
