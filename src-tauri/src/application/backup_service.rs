//! Local export / import of the user's data as a versioned JSON file.
//! Import replaces all personal data in a single transaction: either everything
//! is restored or nothing changes.

use std::path::Path;

use sqlx::SqlitePool;

use crate::{
    domain::{
        backup::{BACKUP_FORMAT, BACKUP_VERSION, Backup, BackupSummary},
        build::{Build, BuildInput, BuildSlotInput},
        dashboard::{WidgetLayoutEntry, complete_layout, validate_layout},
        goal::{Goal, GoalInput},
        guide::{Guide, GuideInput},
        island::{Harvest, HarvestInput, Island, IslandInput, PlotInput},
        net_worth::{NetWorthEntry, NetWorthInput},
        profile::{Profile, ProfileInput},
        progression::{EntryInput, ProgressionTrack, TrackInput},
        settings::keys,
        time::now_utc,
        world::{FavoriteInput, ZoneFavorite},
    },
    error::{AppError, AppResult},
    infrastructure::database::{
        build_repo::{self, NewBuild},
        dashboard_repo, goal_repo, guide_repo, island_repo, net_worth_repo, profile_repo,
        progression_repo, settings_repo, world_repo,
    },
};

pub async fn build(pool: &SqlitePool, app_version: &str) -> AppResult<Backup> {
    let mut conn = pool.acquire().await?;
    Ok(Backup {
        format: BACKUP_FORMAT.into(),
        version: BACKUP_VERSION,
        app_version: app_version.into(),
        exported_at: now_utc(),
        settings: super::settings_service::read(&mut conn).await?,
        profiles: profile_repo::list(&mut conn).await?,
        goals: goal_repo::list_all(&mut conn).await?,
        dashboard_widgets: dashboard_repo::list(&mut conn).await?,
        net_worth: net_worth_repo::list_all(&mut conn).await?,
        // Catalogue entries are reference data: only item ids are exported.
        builds: build_repo::list(&mut conn)
            .await?
            .into_iter()
            .map(|mut b| {
                b.slots.iter_mut().for_each(|s| s.item = None);
                b
            })
            .collect(),
        progression: progression_repo::list_all(&mut conn).await?,
        islands: island_repo::list_all(&mut conn).await?,
        island_harvests: island_repo::all_harvests(&mut conn).await?,
        world_favorites: world_repo::favorites(&mut conn).await?,
        guides: guide_repo::list(&mut conn).await?,
    })
}

pub async fn export_to_file(
    pool: &SqlitePool,
    path: &Path,
    app_version: &str,
) -> AppResult<BackupSummary> {
    let backup = build(pool, app_version).await?;
    let json = serde_json::to_string_pretty(&backup)?;
    // Write to a temporary file first so a failure never leaves a truncated backup.
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json)?;
    std::fs::rename(&tmp, path)?;
    log::info!("backup exported ({} profiles)", backup.profiles.len());
    Ok(backup.summary())
}

pub async fn import_from_file(pool: &SqlitePool, path: &Path) -> AppResult<BackupSummary> {
    let raw = std::fs::read_to_string(path)?;
    let backup: Backup =
        serde_json::from_str(&raw).map_err(|e| AppError::InvalidBackup(e.to_string()))?;
    restore(pool, backup).await
}

pub async fn restore(pool: &SqlitePool, backup: Backup) -> AppResult<BackupSummary> {
    backup.check()?;
    let layout = complete_layout(
        backup
            .dashboard_widgets
            .iter()
            .map(|w| WidgetLayoutEntry { key: w.key.clone(), enabled: w.enabled })
            .collect(),
    );
    validate_layout(&layout)
        .map_err(|_| AppError::InvalidBackup("invalid dashboard layout".into()))?;

    // Re-apply domain validation to every record: a hand-edited file cannot
    // bypass the rules enforced by the UI.
    let profiles = backup.profiles.iter().map(validated_profile).collect::<AppResult<Vec<_>>>()?;
    let goals = backup.goals.iter().map(validated_goal).collect::<AppResult<Vec<_>>>()?;
    let net_worth =
        backup.net_worth.iter().map(validated_net_worth).collect::<AppResult<Vec<_>>>()?;
    let builds = backup.builds.iter().map(validated_build).collect::<AppResult<Vec<_>>>()?;
    let progression =
        backup.progression.iter().map(validated_track).collect::<AppResult<Vec<_>>>()?;

    let islands = backup.islands.iter().map(validated_island).collect::<AppResult<Vec<_>>>()?;
    let harvests =
        backup.island_harvests.iter().map(validated_harvest).collect::<AppResult<Vec<_>>>()?;

    let favorites =
        backup.world_favorites.iter().map(validated_favorite).collect::<AppResult<Vec<_>>>()?;
    let guides = backup.guides.iter().map(validated_guide).collect::<AppResult<Vec<_>>>()?;

    let now = now_utc();
    let mut tx = pool.begin().await?;
    world_repo::clear_favorites(&mut tx).await?;
    guide_repo::delete_all(&mut tx).await?;
    island_repo::delete_all(&mut tx).await?;
    build_repo::delete_all(&mut tx).await?;
    progression_repo::delete_all(&mut tx).await?;
    net_worth_repo::delete_all(&mut tx).await?;
    goal_repo::delete_all(&mut tx).await?;
    profile_repo::delete_all(&mut tx).await?;
    for key in keys::ALL {
        settings_repo::delete(&mut tx, key).await?;
    }
    for profile in &profiles {
        profile_repo::insert(&mut tx, profile).await?;
    }
    for goal in &goals {
        goal_repo::insert(&mut tx, goal).await?;
    }
    for entry in &net_worth {
        net_worth_repo::insert(&mut tx, entry).await?;
    }
    for (build, input) in &builds {
        build_repo::insert(
            &mut tx,
            NewBuild {
                id: &build.id,
                input,
                favorite: build.favorite,
                created_at: &build.created_at,
                updated_at: &build.updated_at,
            },
        )
        .await?;
    }
    for track in &progression {
        progression_repo::insert_track(&mut tx, track).await?;
        for entry in &track.entries {
            progression_repo::insert_entry(&mut tx, entry).await?;
        }
    }
    for island in &islands {
        island_repo::save(&mut tx, island).await?;
    }
    for harvest in &harvests {
        island_repo::insert_harvest(&mut tx, harvest).await?;
    }
    for favorite in &favorites {
        world_repo::upsert_favorite(&mut tx, favorite).await?;
    }
    // Links to builds are kept as they are: the builds come from the same file.
    for guide in &guides {
        guide_repo::save(&mut tx, guide).await?;
    }
    if let Some(language) = backup.settings.language {
        settings_repo::set(&mut tx, keys::LANGUAGE, &language, &now).await?;
    }
    settings_repo::set(&mut tx, keys::DEFAULT_REGION, &backup.settings.default_region, &now)
        .await?;
    settings_repo::set(&mut tx, keys::ACTIVE_PROFILE_ID, &backup.settings.active_profile_id, &now)
        .await?;
    let fees = backup
        .settings
        .market_fees
        .validated()
        .map_err(|e| AppError::InvalidBackup(format!("market fees: {e}")))?;
    settings_repo::set(&mut tx, keys::MARKET_FEES, &fees, &now).await?;
    settings_repo::set(&mut tx, keys::CAPTURE_ENABLED, &backup.settings.capture_enabled, &now)
        .await?;
    for (position, entry) in layout.iter().enumerate() {
        dashboard_repo::upsert(&mut tx, &entry.key, position as i64, entry.enabled, &now).await?;
    }
    tx.commit().await?;

    log::info!("backup restored ({} profiles, {} goals)", profiles.len(), goals.len());
    Ok(BackupSummary {
        profiles: profiles.len(),
        goals: goals.len(),
        net_worth_entries: net_worth.len(),
        builds: builds.len(),
        progression_tracks: progression.len(),
        islands: islands.len(),
        guides: guides.len(),
    })
}

/// Favourite zones are re-checked with the domain rules; the date must be a valid instant.
fn validated_favorite(f: &ZoneFavorite) -> AppResult<ZoneFavorite> {
    let valid = FavoriteInput { zone_id: f.zone_id.clone(), note: f.note.clone() }
        .validated()
        .map_err(|e| AppError::InvalidBackup(format!("favourite zone: {e}")))?;
    if chrono::DateTime::parse_from_rfc3339(&f.created_at).is_err() {
        return Err(AppError::InvalidBackup("favourite zone: invalid date".into()));
    }
    Ok(ZoneFavorite { zone_id: valid.zone_id, note: valid.note, created_at: f.created_at.clone() })
}

/// Guides are re-checked with the domain rules; dates must be valid instants.
fn validated_guide(g: &Guide) -> AppResult<Guide> {
    let invalid = |e: AppError| AppError::InvalidBackup(format!("guide {}: {e}", g.id));
    let valid = GuideInput {
        title: g.title.clone(),
        activity: g.activity,
        summary: g.summary.clone(),
        body: g.body.clone(),
        checklist: g.checklist.clone(),
        tags: g.tags.clone(),
        build_ids: g.build_ids.clone(),
        zone_ids: g.zone_ids.clone(),
        source: g.source.clone(),
        verified_on: g.verified_on.clone(),
    }
    .validated(chrono::Utc::now().date_naive())
    .map_err(invalid)?;
    if g.id.trim().is_empty()
        || chrono::DateTime::parse_from_rfc3339(&g.created_at).is_err()
        || chrono::DateTime::parse_from_rfc3339(&g.updated_at).is_err()
    {
        return Err(AppError::InvalidBackup(format!("guide {}: invalid id or date", g.id)));
    }
    Ok(Guide {
        title: valid.title,
        activity: valid.activity,
        summary: valid.summary,
        body: valid.body,
        checklist: valid.checklist,
        tags: valid.tags,
        build_ids: valid.build_ids,
        zone_ids: valid.zone_ids,
        source: valid.source,
        verified_on: valid.verified_on,
        ..g.clone()
    })
}

/// Islands are re-checked with the domain rules (plots keep their ids).
fn validated_island(i: &Island) -> AppResult<Island> {
    let input = IslandInput {
        name: i.name.clone(),
        kind: i.kind,
        level: i.level,
        notes: i.notes.clone(),
        plots: i
            .plots
            .iter()
            .map(|p| PlotInput {
                id: Some(p.id.clone()),
                building: p.building,
                crop_item_id: p.crop_item_id.clone(),
                planted_on: p.planted_on.clone(),
                notes: p.notes.clone(),
            })
            .collect(),
    };
    let valid = input
        .validated(String::new)
        .map_err(|e| AppError::InvalidBackup(format!("island: {e}")))?;
    if valid.plots.iter().any(|p| p.id.is_empty()) {
        return Err(AppError::InvalidBackup("island plot without id".into()));
    }
    Ok(Island {
        name: valid.name,
        kind: valid.kind,
        level: valid.level,
        notes: valid.notes,
        plots: valid.plots,
        ..i.clone()
    })
}

fn validated_harvest(h: &Harvest) -> AppResult<Harvest> {
    let valid = HarvestInput {
        harvested_on: h.harvested_on.clone(),
        plot_id: h.plot_id.clone(),
        item_id: h.item_id.clone(),
        quantity: h.quantity,
    }
    .validated()
    .map_err(|e| AppError::InvalidBackup(format!("harvest: {e}")))?;
    Ok(Harvest {
        harvested_on: valid.harvested_on,
        plot_id: valid.plot_id,
        item_id: valid.item_id,
        quantity: valid.quantity,
        ..h.clone()
    })
}

/// Builds are checked with the domain rules only: the catalogue may not be downloaded yet.
fn validated_build(b: &Build) -> AppResult<(Build, BuildInput)> {
    let input = BuildInput {
        name: b.name.clone(),
        content: b.content,
        group_size: b.group_size,
        notes: b.notes.clone(),
        tags: b.tags.clone(),
        slots: b
            .slots
            .iter()
            .map(|s| BuildSlotInput {
                slot: s.slot,
                item_id: s.item_id.clone(),
                quality: s.quality,
            })
            .collect(),
    }
    .validated()
    .map_err(|e| AppError::InvalidBackup(format!("build {}: {e}", b.id)))?;
    Ok((b.clone(), input))
}

fn validated_track(t: &ProgressionTrack) -> AppResult<ProgressionTrack> {
    let invalid = |e: AppError| AppError::InvalidBackup(format!("progression {}: {e}", t.id));
    let input = TrackInput {
        name: t.name.clone(),
        kind: t.kind,
        target_level: t.target_level,
        notes: t.notes.clone(),
    }
    .validated()
    .map_err(invalid)?;
    let mut entries = Vec::with_capacity(t.entries.len());
    for e in &t.entries {
        let v =
            EntryInput { recorded_on: e.recorded_on.clone(), level: e.level, note: e.note.clone() }
                .validated()
                .map_err(invalid)?;
        entries.push(crate::domain::progression::ProgressEntry {
            recorded_on: v.recorded_on,
            level: v.level,
            note: v.note,
            ..e.clone()
        });
    }
    Ok(ProgressionTrack {
        name: input.name,
        kind: input.kind,
        target_level: input.target_level,
        notes: input.notes,
        entries,
        ..t.clone()
    })
}

fn validated_profile(p: &Profile) -> AppResult<Profile> {
    let input = ProfileInput {
        character_name: p.character_name.clone(),
        region: p.region,
        external_character_id: p.external_character_id.clone(),
        guild_name: p.guild_name.clone(),
        notes: p.notes.clone(),
    }
    .validated()
    .map_err(|e| AppError::InvalidBackup(format!("profile {}: {e}", p.id)))?;
    Ok(Profile {
        character_name: input.character_name,
        external_character_id: input.external_character_id,
        guild_name: input.guild_name,
        notes: input.notes,
        ..p.clone()
    })
}

fn validated_net_worth(e: &NetWorthEntry) -> AppResult<NetWorthEntry> {
    let input = NetWorthInput {
        recorded_on: e.recorded_on.clone(),
        liquid_silver: e.liquid_silver,
        assets_estimate: e.assets_estimate,
        note: e.note.clone(),
    }
    .validated()
    .map_err(|err| AppError::InvalidBackup(format!("net worth entry {}: {err}", e.id)))?;
    Ok(NetWorthEntry {
        recorded_on: input.recorded_on,
        liquid_silver: input.liquid_silver,
        assets_estimate: input.assets_estimate,
        note: input.note,
        ..e.clone()
    })
}

fn validated_goal(g: &Goal) -> AppResult<Goal> {
    let input = GoalInput {
        title: g.title.clone(),
        description: g.description.clone(),
        category: g.category,
        progress_current: g.progress_current,
        progress_target: g.progress_target,
        due_date: g.due_date.clone(),
    }
    .validated()
    .map_err(|e| AppError::InvalidBackup(format!("goal {}: {e}", g.id)))?;
    Ok(Goal {
        title: input.title,
        description: input.description,
        progress_current: input.progress_current,
        progress_target: input.progress_target,
        due_date: input.due_date,
        ..g.clone()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{
            build_service, goal_service, net_worth_service, profile_service,
            progression_service::{self, NewTrackInput},
            settings_service, test_support,
        },
        domain::{
            build::{BuildContent, GroupSize},
            goal::{GoalCategory, GoalStatus},
            item::EquipmentSlot,
            progression::TrackKind,
            settings::{Language, SettingsPatch},
        },
    };

    async fn seeded() -> SqlitePool {
        let pool = test_support::pool().await;
        let p = test_support::profile(&pool, "Alpha").await;
        let g = goal_service::create(
            &pool,
            &p.id,
            GoalInput {
                title: "T8".into(),
                description: None,
                category: GoalCategory::Progression,
                progress_current: None,
                progress_target: None,
                due_date: Some("2027-01-15".into()),
            },
        )
        .await
        .unwrap();
        goal_service::set_status(&pool, &g.id, GoalStatus::Completed).await.unwrap();
        net_worth_service::create(
            &pool,
            &p.id,
            NetWorthInput {
                recorded_on: "2026-12-09".into(),
                liquid_silver: 3_000_000,
                assets_estimate: Some(10_000_000),
                note: None,
            },
        )
        .await
        .unwrap();
        settings_service::update(
            &pool,
            SettingsPatch { language: Some(Language::English), ..Default::default() },
        )
        .await
        .unwrap();
        let b = build_service::create(
            &pool,
            BuildInput {
                name: "Arc corrompu".into(),
                content: BuildContent::Pvp,
                group_size: Some(GroupSize::Solo),
                notes: None,
                tags: vec!["Solo".into()],
                // No catalogue in this database: the item is kept as an unknown id.
                slots: vec![BuildSlotInput {
                    slot: EquipmentSlot::MainHand,
                    item_id: "T4_2H_BOW".into(),
                    quality: 3,
                }],
            },
        )
        .await
        .unwrap();
        build_service::set_favorite(&pool, &b.id, true).await.unwrap();
        progression_service::create_track(
            &pool,
            &p.id,
            NewTrackInput {
                track: TrackInput {
                    name: "Arc long".into(),
                    kind: TrackKind::Specialization,
                    target_level: Some(100),
                    notes: None,
                },
                initial: Some(EntryInput {
                    recorded_on: "2026-12-01".into(),
                    level: 40,
                    note: None,
                }),
            },
        )
        .await
        .unwrap();
        let island = crate::application::island_service::create(
            &pool,
            &p.id,
            IslandInput {
                name: "Île".into(),
                kind: crate::domain::island::IslandKind::Personal,
                level: Some(3),
                notes: None,
                plots: vec![PlotInput {
                    id: None,
                    building: crate::domain::island::Building::Farm,
                    crop_item_id: Some("T4_FARM_CARROT_SEED".into()),
                    planted_on: Some("2026-12-08".into()),
                    notes: None,
                }],
            },
        )
        .await
        .unwrap();
        crate::application::island_service::add_harvest(
            &pool,
            &island.id,
            HarvestInput {
                harvested_on: "2026-12-09".into(),
                plot_id: Some(island.plots[0].plot.id.clone()),
                item_id: "T4_CARROT".into(),
                quantity: 54,
            },
        )
        .await
        .unwrap();
        crate::application::world_service::save_favorite(
            &pool,
            FavoriteInput { zone_id: "0342".into(), note: "T7 hide".into() },
        )
        .await
        .unwrap();
        let guide = crate::application::guide_service::create(
            &pool,
            GuideInput {
                title: "Donjons solo".into(),
                activity: crate::domain::guide::Activity::SoloDungeon,
                summary: None,
                body: Some("# Préparation".into()),
                checklist: vec!["Réparer".into()],
                tags: vec![],
                build_ids: vec![b.id.clone()],
                zone_ids: vec!["0342".into()],
                source: None,
                verified_on: Some("2026-12-01".into()),
            },
        )
        .await
        .unwrap();
        crate::application::guide_service::set_favorite(&pool, &guide.id, true).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn export_then_restore_round_trips() {
        let source = seeded().await;
        let backup = build(&source, "0.1.0").await.unwrap();

        let target = test_support::pool().await;
        test_support::profile(&target, "To be replaced").await;
        let summary = restore(&target, backup.clone()).await.unwrap();
        assert_eq!(
            summary,
            BackupSummary {
                profiles: 1,
                goals: 1,
                net_worth_entries: 1,
                builds: 1,
                progression_tracks: 1,
                islands: 1,
                guides: 1
            }
        );

        let restored = build(&target, "0.1.0").await.unwrap();
        assert_eq!(restored.profiles, backup.profiles);
        assert_eq!(restored.goals, backup.goals);
        assert_eq!(restored.net_worth, backup.net_worth);
        assert_eq!(restored.settings, backup.settings);
        assert_eq!(restored.builds, backup.builds);
        assert!(restored.builds[0].favorite);
        assert_eq!(restored.progression, backup.progression);
        assert_eq!(restored.progression[0].entries.len(), 1);
        assert_eq!(restored.world_favorites, backup.world_favorites);
        assert_eq!(restored.world_favorites.len(), 1);
        assert_eq!(restored.guides, backup.guides);
        assert!(restored.guides[0].favorite);
        assert_eq!(restored.guides[0].build_ids, vec![restored.builds[0].id.clone()]);
    }

    #[tokio::test]
    async fn invalid_backup_changes_nothing() {
        let source = seeded().await;
        let mut backup = build(&source, "0.1.0").await.unwrap();
        backup.goals[0].profile_id = "ghost".into();

        let target = test_support::pool().await;
        let keep = test_support::profile(&target, "Keep me").await;
        assert!(restore(&target, backup).await.is_err());
        let profiles = profile_service::list(&target).await.unwrap();
        assert_eq!(profiles, vec![keep]);
    }

    #[tokio::test]
    async fn file_round_trip() {
        let source = seeded().await;
        let dir = std::env::temp_dir().join(format!("basile-backup-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("backup.json");
        export_to_file(&source, &path, "0.1.0").await.unwrap();

        let target = test_support::pool().await;
        let summary = import_from_file(&target, &path).await.unwrap();
        assert_eq!(summary.profiles, 1);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn version_1_backups_are_still_accepted() {
        let source = seeded().await;
        let backup = build(&source, "0.1.0").await.unwrap();
        let mut json = serde_json::to_value(&backup).unwrap();
        json["version"] = 1.into();
        json.as_object_mut().unwrap().remove("netWorth");
        json.as_object_mut().unwrap().remove("builds");
        json.as_object_mut().unwrap().remove("progression");
        json["settings"].as_object_mut().unwrap().remove("marketFees");
        let v1: Backup = serde_json::from_value(json).unwrap();

        let target = test_support::pool().await;
        let summary = restore(&target, v1).await.unwrap();
        assert_eq!(
            (summary.net_worth_entries, summary.builds, summary.progression_tracks),
            (0, 0, 0)
        );
        assert_eq!(
            settings_service::get(&target).await.unwrap().market_fees,
            crate::domain::market::MarketFees::default()
        );
    }
}
