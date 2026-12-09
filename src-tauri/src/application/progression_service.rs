//! Manual progression per character: tracks and their level history.

use serde::Deserialize;
use sqlx::SqlitePool;
use uuid::Uuid;

use crate::{
    domain::{
        progression::{EntryInput, ProgressEntry, ProgressionTrack, TrackInput},
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::database::{profile_repo, progression_repo},
};

const TRACK_NOT_FOUND: AppError = AppError::NotFound { entity: "progression_track" };
const ENTRY_NOT_FOUND: AppError = AppError::NotFound { entity: "progression_entry" };

/// Creation can record the current level right away, in the same transaction.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTrackInput {
    #[serde(flatten)]
    pub track: TrackInput,
    #[serde(default)]
    pub initial: Option<EntryInput>,
}

pub async fn list(pool: &SqlitePool, profile_id: &str) -> AppResult<Vec<ProgressionTrack>> {
    let mut conn = pool.acquire().await?;
    progression_repo::list_for_profile(&mut conn, profile_id).await
}

fn new_entry(track_id: &str, input: EntryInput, now: &str) -> ProgressEntry {
    ProgressEntry {
        id: Uuid::new_v4().to_string(),
        track_id: track_id.to_owned(),
        recorded_on: input.recorded_on,
        level: input.level,
        note: input.note,
        created_at: now.to_owned(),
    }
}

pub async fn create_track(
    pool: &SqlitePool,
    profile_id: &str,
    input: NewTrackInput,
) -> AppResult<ProgressionTrack> {
    let track = input.track.validated()?;
    let initial = input.initial.map(EntryInput::validated).transpose()?;
    let mut tx = pool.begin().await?;
    if profile_repo::find(&mut tx, profile_id).await?.is_none() {
        return Err(AppError::NotFound { entity: "profile" });
    }
    let now = now_utc();
    let created = ProgressionTrack {
        id: Uuid::new_v4().to_string(),
        profile_id: profile_id.to_owned(),
        name: track.name,
        kind: track.kind,
        target_level: track.target_level,
        notes: track.notes,
        entries: Vec::new(),
        created_at: now.clone(),
        updated_at: now.clone(),
    };
    progression_repo::insert_track(&mut tx, &created).await?;
    if let Some(entry) = initial {
        progression_repo::insert_entry(&mut tx, &new_entry(&created.id, entry, &now)).await?;
    }
    let saved = progression_repo::find(&mut tx, &created.id).await?.ok_or(TRACK_NOT_FOUND)?;
    tx.commit().await?;
    Ok(saved)
}

pub async fn update_track(
    pool: &SqlitePool,
    id: &str,
    input: TrackInput,
) -> AppResult<ProgressionTrack> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if !progression_repo::update_track(&mut tx, id, &input, &now_utc()).await? {
        return Err(TRACK_NOT_FOUND);
    }
    let saved = progression_repo::find(&mut tx, id).await?.ok_or(TRACK_NOT_FOUND)?;
    tx.commit().await?;
    Ok(saved)
}

pub async fn delete_track(pool: &SqlitePool, id: &str) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    if progression_repo::delete_track(&mut conn, id).await? { Ok(()) } else { Err(TRACK_NOT_FOUND) }
}

pub async fn add_entry(
    pool: &SqlitePool,
    track_id: &str,
    input: EntryInput,
) -> AppResult<ProgressionTrack> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    if progression_repo::find(&mut tx, track_id).await?.is_none() {
        return Err(TRACK_NOT_FOUND);
    }
    let now = now_utc();
    progression_repo::insert_entry(&mut tx, &new_entry(track_id, input, &now)).await?;
    progression_repo::touch_track(&mut tx, track_id, &now).await?;
    let saved = progression_repo::find(&mut tx, track_id).await?.ok_or(TRACK_NOT_FOUND)?;
    tx.commit().await?;
    Ok(saved)
}

pub async fn delete_entry(pool: &SqlitePool, id: &str) -> AppResult<ProgressionTrack> {
    let mut tx = pool.begin().await?;
    let entry = progression_repo::find_entry(&mut tx, id).await?.ok_or(ENTRY_NOT_FOUND)?;
    progression_repo::delete_entry(&mut tx, id).await?;
    progression_repo::touch_track(&mut tx, &entry.track_id, &now_utc()).await?;
    let saved = progression_repo::find(&mut tx, &entry.track_id).await?.ok_or(TRACK_NOT_FOUND)?;
    tx.commit().await?;
    Ok(saved)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{profile_service, test_support},
        domain::progression::TrackKind,
    };

    fn track(name: &str) -> TrackInput {
        TrackInput {
            name: name.into(),
            kind: TrackKind::Specialization,
            target_level: Some(100),
            notes: None,
        }
    }

    fn entry(date: &str, level: u8) -> EntryInput {
        EntryInput { recorded_on: date.into(), level, note: None }
    }

    #[tokio::test]
    async fn tracks_record_history_in_date_order() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "Basilus").await;

        let created = create_track(
            &pool,
            &profile.id,
            NewTrackInput { track: track("Arc long"), initial: Some(entry("2026-12-01", 20)) },
        )
        .await
        .unwrap();
        assert_eq!(created.entries.len(), 1);

        // Entered out of order: history stays chronological.
        add_entry(&pool, &created.id, entry("2026-12-09", 35)).await.unwrap();
        let t = add_entry(&pool, &created.id, entry("2026-12-05", 28)).await.unwrap();
        let levels: Vec<u8> = t.entries.iter().map(|e| e.level).collect();
        assert_eq!(levels, vec![20, 28, 35]);

        let t = delete_entry(&pool, &t.entries[1].id).await.unwrap();
        assert_eq!(t.entries.len(), 2);

        let renamed = update_track(&pool, &t.id, track("Arc long (Spécialiste)")).await.unwrap();
        assert_eq!(renamed.name, "Arc long (Spécialiste)");
        assert_eq!(renamed.entries.len(), 2, "editing a track keeps its history");

        assert_eq!(list(&pool, &profile.id).await.unwrap().len(), 1);
        delete_track(&pool, &t.id).await.unwrap();
        assert!(list(&pool, &profile.id).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn errors_and_cascade() {
        let pool = test_support::pool().await;
        let missing =
            create_track(&pool, "nope", NewTrackInput { track: track("x"), initial: None }).await;
        assert!(matches!(missing, Err(AppError::NotFound { entity: "profile" })));
        assert!(matches!(
            add_entry(&pool, "nope", entry("2026-12-01", 1)).await,
            Err(AppError::NotFound { .. })
        ));

        let profile = test_support::profile(&pool, "Basilus").await;
        let bad = NewTrackInput { track: track("x"), initial: Some(entry("2026-12-01", 200)) };
        assert!(matches!(
            create_track(&pool, &profile.id, bad).await,
            Err(AppError::Validation { .. })
        ));
        assert!(list(&pool, &profile.id).await.unwrap().is_empty(), "nothing half-created");

        let t =
            create_track(&pool, &profile.id, NewTrackInput { track: track("x"), initial: None })
                .await
                .unwrap();
        profile_service::delete(&pool, &profile.id).await.unwrap();
        let mut conn = pool.acquire().await.unwrap();
        assert!(progression_repo::find(&mut conn, &t.id).await.unwrap().is_none());
    }
}
