//! Local export / import of the user's data as a versioned JSON file.
//! Import replaces all personal data in a single transaction: either everything
//! is restored or nothing changes.

use std::path::Path;

use sqlx::SqlitePool;

use crate::{
    domain::{
        backup::{BACKUP_FORMAT, BACKUP_VERSION, Backup, BackupSummary},
        dashboard::{WidgetLayoutEntry, validate_layout},
        goal::{Goal, GoalInput},
        profile::{Profile, ProfileInput},
        settings::keys,
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{dashboard_repo, goal_repo, profile_repo, settings_repo},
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
    let layout: Vec<WidgetLayoutEntry> = backup
        .dashboard_widgets
        .iter()
        .map(|w| WidgetLayoutEntry { key: w.key.clone(), enabled: w.enabled })
        .collect();
    validate_layout(&layout)
        .map_err(|_| AppError::InvalidBackup("invalid dashboard layout".into()))?;

    // Re-apply domain validation to every record: a hand-edited file cannot
    // bypass the rules enforced by the UI.
    let profiles = backup.profiles.iter().map(validated_profile).collect::<AppResult<Vec<_>>>()?;
    let goals = backup.goals.iter().map(validated_goal).collect::<AppResult<Vec<_>>>()?;

    let now = now_utc();
    let mut tx = pool.begin().await?;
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
    if let Some(language) = backup.settings.language {
        settings_repo::set(&mut tx, keys::LANGUAGE, &language, &now).await?;
    }
    settings_repo::set(&mut tx, keys::DEFAULT_REGION, &backup.settings.default_region, &now)
        .await?;
    settings_repo::set(&mut tx, keys::ACTIVE_PROFILE_ID, &backup.settings.active_profile_id, &now)
        .await?;
    for (position, entry) in layout.iter().enumerate() {
        dashboard_repo::upsert(&mut tx, &entry.key, position as i64, entry.enabled, &now).await?;
    }
    tx.commit().await?;

    log::info!("backup restored ({} profiles, {} goals)", profiles.len(), goals.len());
    Ok(BackupSummary { profiles: profiles.len(), goals: goals.len() })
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
        application::{goal_service, profile_service, settings_service, test_support},
        domain::{
            goal::{GoalCategory, GoalStatus},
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
        settings_service::update(
            &pool,
            SettingsPatch { language: Some(Language::English), default_region: None },
        )
        .await
        .unwrap();
        pool
    }

    #[tokio::test]
    async fn export_then_restore_round_trips() {
        let source = seeded().await;
        let backup = build(&source, "0.1.0").await.unwrap();

        let target = test_support::pool().await;
        test_support::profile(&target, "To be replaced").await;
        let summary = restore(&target, backup.clone()).await.unwrap();
        assert_eq!(summary, BackupSummary { profiles: 1, goals: 1 });

        let restored = build(&target, "0.1.0").await.unwrap();
        assert_eq!(restored.profiles, backup.profiles);
        assert_eq!(restored.goals, backup.goals);
        assert_eq!(restored.settings, backup.settings);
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
}
