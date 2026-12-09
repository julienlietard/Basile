//! Character data without typing: names found in the game's local settings, profile and
//! lifetime statistics from the official gameinfo API, kept as dated snapshots.

use std::path::Path;

use sqlx::SqlitePool;
use uuid::Uuid;

use super::ports::CharacterSource;
use crate::{
    domain::{
        character::{
            CharacterOverview, CharacterSnapshot, DetectedCharacter, GameCharacterHit,
            is_character_name,
        },
        profile::Region,
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::{
        database::{character_repo, data_source_repo, profile_repo},
        local::game_files,
    },
};

const PROFILE_NOT_FOUND: AppError = AppError::NotFound { entity: "profile" };
/// The name does not exist on the profile's server.
pub const CHARACTER_NOT_FOUND: AppError = AppError::NotFound { entity: "game_character" };

pub async fn overview(pool: &SqlitePool, profile_id: &str) -> AppResult<CharacterOverview> {
    let mut conn = pool.acquire().await?;
    let profile = profile_repo::find(&mut conn, profile_id).await?.ok_or(PROFILE_NOT_FOUND)?;
    let snapshots = character_repo::list_for_profile(&mut conn, profile_id).await?;
    Ok(CharacterOverview {
        profile_id: profile.id,
        synced_at: snapshots.last().map(|s| s.retrieved_at.clone()),
        game_id: profile.external_character_id,
        snapshots,
    })
}

pub async fn search<S: CharacterSource>(
    source: &S,
    region: Region,
    name: &str,
) -> AppResult<Vec<GameCharacterHit>> {
    source.search(region, name.trim()).await
}

/// The hit whose name is exactly the profile's (case-insensitive; exact case preferred).
fn exact_match<'a>(hits: &'a [GameCharacterHit], name: &str) -> Option<&'a GameCharacterHit> {
    hits.iter()
        .find(|h| h.name == name)
        .or_else(|| hits.iter().find(|h| h.name.eq_ignore_ascii_case(name)))
}

async fn record_failure(pool: &SqlitePool, source_id: &str, err: &AppError) {
    if let Ok(mut conn) = pool.acquire().await {
        let _ =
            data_source_repo::record_failure(&mut conn, source_id, &err.to_string(), &now_utc())
                .await;
    }
}

/// Links the profile to its official character (by exact name on its server) and stores a
/// snapshot when the published data changed. A failure changes nothing locally.
pub async fn sync<S: CharacterSource>(
    pool: &SqlitePool,
    source: &S,
    profile_id: &str,
) -> AppResult<CharacterOverview> {
    let profile = {
        let mut conn = pool.acquire().await?;
        profile_repo::find(&mut conn, profile_id).await?.ok_or(PROFILE_NOT_FOUND)?
    };
    let name = profile.character_name.trim().to_owned();
    if !is_character_name(&name) {
        return Err(AppError::validation("characterName", "invalid_game_name"));
    }

    let fetched = async {
        // A stored id is reused, unless the character it pointed to no longer exists.
        if let Some(id) = profile.external_character_id.as_deref()
            && let Some(found) = source.character(profile.region, id).await?
            && found.name.eq_ignore_ascii_case(&name)
        {
            return Ok(found);
        }
        let hits = source.search(profile.region, &name).await?;
        let hit = exact_match(&hits, &name).ok_or(CHARACTER_NOT_FOUND)?;
        source.character(profile.region, &hit.game_id).await?.ok_or(CHARACTER_NOT_FOUND)
    }
    .await;
    let character = match fetched {
        Ok(c) => c,
        Err(err) => {
            if !matches!(err, AppError::NotFound { .. } | AppError::Validation { .. }) {
                log::warn!("character sync failed for profile {profile_id}: {err}");
                record_failure(pool, source.source_id(), &err).await;
            }
            return Err(err);
        }
    };

    let now = now_utc();
    let mut tx = pool.begin().await?;
    profile_repo::link_game_character(
        &mut tx,
        profile_id,
        &character.game_id,
        character.guild_name.as_deref(),
        source.source_id(),
        &now,
    )
    .await?;
    let snapshots = character_repo::list_for_profile(&mut tx, profile_id).await?;
    let unchanged = snapshots.last().is_some_and(|last| {
        last.game_id == character.game_id
            && last.stats == character.stats
            && last.guild_name == character.guild_name
            && last.alliance_name == character.alliance_name
    });
    if unchanged {
        if let Some(last) = snapshots.last() {
            character_repo::touch(&mut tx, &last.id, &now).await?;
        }
    } else {
        character_repo::insert(
            &mut tx,
            &CharacterSnapshot {
                id: Uuid::new_v4().to_string(),
                profile_id: profile_id.to_owned(),
                game_id: character.game_id.clone(),
                provider: source.source_id().to_owned(),
                guild_name: character.guild_name.clone(),
                alliance_name: character.alliance_name.clone(),
                stats: character.stats.clone(),
                source_time: character.source_time.clone(),
                retrieved_at: now.clone(),
            },
        )
        .await?;
    }
    data_source_repo::record_success(&mut tx, source.source_id(), &now).await?;
    tx.commit().await?;
    overview(pool, profile_id).await
}

/// Character names found in the game's settings on this PC, with the matching profile if any.
pub async fn detected(pool: &SqlitePool, dir: Option<&Path>) -> AppResult<Vec<DetectedCharacter>> {
    let names = match dir {
        Some(dir) => {
            let dir = dir.to_owned();
            tokio::task::spawn_blocking(move || game_files::character_names(&dir))
                .await
                .unwrap_or_default()
        }
        None => Vec::new(),
    };
    let mut conn = pool.acquire().await?;
    let profiles = profile_repo::list(&mut conn).await?;
    let seen = character_repo::seen(&mut conn).await?;
    // Seen playing first (most recent first), then the names from the settings files.
    let mut all: Vec<(String, Option<String>)> =
        seen.into_iter().map(|(name, at)| (name, Some(at))).collect();
    for name in names {
        if !all.iter().any(|(n, _)| n.eq_ignore_ascii_case(&name)) {
            all.push((name, None));
        }
    }
    Ok(all
        .into_iter()
        .map(|(name, seen_in_game_at)| DetectedCharacter {
            profile_id: profiles
                .iter()
                .find(|p| p.character_name.trim().eq_ignore_ascii_case(&name))
                .map(|p| p.id.clone()),
            name,
            seen_in_game_at,
        })
        .collect())
}

#[cfg(test)]
pub(crate) mod fakes {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

    use super::*;
    use crate::{
        domain::character::GameCharacter,
        infrastructure::integrations::gameinfo::{parse_player, parse_search},
    };

    /// Serves the recorded official answers: "Basilus" exists on every server.
    pub struct FixtureGameinfo {
        pub offline: AtomicBool,
        pub calls: AtomicUsize,
        /// Added to the kill fame to simulate a change between two syncs.
        pub kill_fame_bonus: AtomicUsize,
    }

    impl FixtureGameinfo {
        pub fn new() -> Self {
            Self {
                offline: AtomicBool::new(false),
                calls: AtomicUsize::new(0),
                kill_fame_bonus: AtomicUsize::new(0),
            }
        }
        fn guard(&self) -> AppResult<()> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            if self.offline.load(Ordering::SeqCst) {
                Err(AppError::Network("offline".into()))
            } else {
                Ok(())
            }
        }
    }

    impl CharacterSource for FixtureGameinfo {
        fn source_id(&self) -> &'static str {
            "albion_gameinfo"
        }
        async fn search(&self, _region: Region, _name: &str) -> AppResult<Vec<GameCharacterHit>> {
            self.guard()?;
            parse_search(include_bytes!("../../fixtures/gameinfo_search.json"))
        }
        async fn character(
            &self,
            _region: Region,
            game_id: &str,
        ) -> AppResult<Option<GameCharacter>> {
            self.guard()?;
            if game_id != "TestPlayerId0000000000" {
                return Ok(None);
            }
            let mut c = parse_player(include_bytes!("../../fixtures/gameinfo_player.json"))?;
            let bonus = self.kill_fame_bonus.load(Ordering::SeqCst) as i64;
            c.stats.kill_fame = c.stats.kill_fame.map(|k| k + bonus);
            Ok(Some(c))
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::{fakes::FixtureGameinfo, *};
    use crate::{
        application::{profile_service, test_support},
        domain::profile::ProfileInput,
    };

    #[tokio::test]
    async fn links_by_exact_name_and_keeps_history_without_duplicates() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "basilus").await;
        let source = FixtureGameinfo::new();

        let first = sync(&pool, &source, &profile.id).await.unwrap();
        assert_eq!(first.game_id.as_deref(), Some("TestPlayerId0000000000"), "not Basilus2");
        assert_eq!(first.snapshots.len(), 1);
        assert_eq!(first.snapshots[0].stats.pve_total, Some(40_782_325));
        let linked = profile_service::list(&pool).await.unwrap().remove(0);
        assert_eq!(linked.data_origin, "albion_gameinfo");

        // Same data: no new snapshot, only the sync time moves. The stored id is reused.
        let calls = source.calls.load(Ordering::SeqCst);
        let again = sync(&pool, &source, &profile.id).await.unwrap();
        assert_eq!(again.snapshots.len(), 1);
        assert_eq!(source.calls.load(Ordering::SeqCst), calls + 1, "no search when id known");

        source.kill_fame_bonus.store(500, Ordering::SeqCst);
        let changed = sync(&pool, &source, &profile.id).await.unwrap();
        assert_eq!(changed.snapshots.len(), 2);
        assert_eq!(changed.snapshots[1].stats.kill_fame, Some(233_837 + 500));
    }

    #[tokio::test]
    async fn unknown_names_and_failures_change_nothing() {
        let pool = test_support::pool().await;
        let source = FixtureGameinfo::new();
        let nobody = test_support::profile(&pool, "Nobody").await;
        assert!(matches!(
            sync(&pool, &source, &nobody.id).await,
            Err(AppError::NotFound { entity: "game_character" })
        ));
        let spaced = profile_service::create(
            &pool,
            ProfileInput {
                character_name: "Not a name".into(),
                region: Region::Europe,
                external_character_id: None,
                guild_name: None,
                notes: None,
            },
        )
        .await
        .unwrap();
        assert!(matches!(sync(&pool, &source, &spaced.id).await, Err(AppError::Validation { .. })));

        let basilus = test_support::profile(&pool, "Basilus").await;
        source.offline.store(true, Ordering::SeqCst);
        assert!(matches!(sync(&pool, &source, &basilus.id).await, Err(AppError::Network(_))));
        assert!(overview(&pool, &basilus.id).await.unwrap().snapshots.is_empty());
    }

    #[tokio::test]
    async fn detects_local_names_and_matches_profiles() {
        let pool = test_support::pool().await;
        let profile = test_support::profile(&pool, "Basilus").await;
        let dir = std::env::temp_dir().join(format!("basile-detect-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("p.profile"), r#"{"A|basilus":1,"B|NewAlt":2}"#).unwrap();
        let found = detected(&pool, Some(&dir)).await.unwrap();
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].profile_id.as_deref(), Some(profile.id.as_str()));
        assert_eq!(found[1].profile_id, None);
        assert!(detected(&pool, None).await.unwrap().is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }
}
