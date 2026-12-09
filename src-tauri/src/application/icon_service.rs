//! Item icons: served from a disk cache, downloaded once from the official render service.
//! Icons do not change between game updates often; a cached icon is kept until the user
//! clears the cache. Absent icons and network failures are remembered briefly so that a
//! screen full of items never turns into a burst of doomed requests.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};

use serde::Serialize;
use sqlx::SqlitePool;

use super::ports::IconSource;
use crate::{
    domain::{item::ItemId, market::check_quality, time::now_utc},
    error::{AppError, AppResult},
    infrastructure::database::data_source_repo,
};

/// An item the service does not know is not asked again before this delay.
const MISSING_TTL: Duration = Duration::from_secs(60 * 60);
/// After a network failure (offline, rate limit), no request for this long.
const OFFLINE_PAUSE: Duration = Duration::from_secs(60);
/// The data source status is written at most this often (not once per icon).
const STATUS_INTERVAL: Duration = Duration::from_secs(5 * 60);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IconCacheStats {
    pub files: u64,
    pub bytes: u64,
}

pub struct IconCache {
    dir: PathBuf,
    missing: Mutex<HashMap<String, Instant>>,
    paused_until: Mutex<Option<Instant>>,
    last_status: Mutex<Option<Instant>>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    // A poisoned lock only means another request panicked: the data is still usable.
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

impl IconCache {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            missing: Mutex::new(HashMap::new()),
            paused_until: Mutex::new(None),
            last_status: Mutex::new(None),
        }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// File name from a validated id (`[A-Z0-9_@]` only): no path traversal possible.
    fn path_for(&self, item: &ItemId, quality: u8) -> PathBuf {
        self.dir.join(format!("{}-q{quality}.png", item.full))
    }

    /// The icon as PNG bytes; `None` when the game has no icon for this item.
    pub async fn get<S: IconSource>(
        &self,
        pool: &SqlitePool,
        source: &S,
        item_id: &str,
        quality: u8,
    ) -> AppResult<Option<Vec<u8>>> {
        let item = ItemId::parse(item_id)?;
        let quality = check_quality(quality)?;
        let path = self.path_for(&item, quality);
        if let Ok(bytes) = tokio::fs::read(&path).await
            && !bytes.is_empty()
        {
            return Ok(Some(bytes));
        }

        let key = format!("{}-q{quality}", item.full);
        if lock(&self.missing).get(&key).is_some_and(|at| at.elapsed() < MISSING_TTL) {
            return Ok(None);
        }
        if let Some(until) = *lock(&self.paused_until)
            && until > Instant::now()
        {
            return Err(AppError::Network("icon downloads paused after a failure".into()));
        }

        match source.item_icon(&item, quality).await {
            Ok(Some(bytes)) => {
                self.store(&path, &bytes).await;
                self.record(pool, source.source_id(), Ok(())).await;
                Ok(Some(bytes))
            }
            Ok(None) => {
                lock(&self.missing).insert(key, Instant::now());
                Ok(None)
            }
            Err(err) => {
                if matches!(err, AppError::Network(_) | AppError::RateLimited { .. }) {
                    *lock(&self.paused_until) = Some(Instant::now() + OFFLINE_PAUSE);
                }
                log::warn!("icon download failed for {}: {err}", item.full);
                self.record(pool, source.source_id(), Err(&err)).await;
                Err(err)
            }
        }
    }

    /// Writes through a temporary file so a crash never leaves a truncated icon.
    async fn store(&self, path: &Path, bytes: &[u8]) {
        let tmp = path.with_extension("png.tmp");
        let result = async {
            tokio::fs::create_dir_all(&self.dir).await?;
            tokio::fs::write(&tmp, bytes).await?;
            tokio::fs::rename(&tmp, path).await
        }
        .await;
        // Caching is best effort: the icon is still shown this time.
        if let Err(err) = result {
            log::warn!("cannot cache icon {}: {err}", path.display());
        }
    }

    async fn record(&self, pool: &SqlitePool, source_id: &str, outcome: Result<(), &AppError>) {
        {
            let mut last = lock(&self.last_status);
            if outcome.is_ok() && last.is_some_and(|at| at.elapsed() < STATUS_INTERVAL) {
                return;
            }
            *last = Some(Instant::now());
        }
        let Ok(mut conn) = pool.acquire().await else { return };
        let now = now_utc();
        let _ = match outcome {
            Ok(()) => data_source_repo::record_success(&mut conn, source_id, &now).await,
            Err(err) => {
                data_source_repo::record_failure(&mut conn, source_id, &err.to_string(), &now).await
            }
        };
    }

    pub async fn stats(&self) -> AppResult<IconCacheStats> {
        let mut stats = IconCacheStats { files: 0, bytes: 0 };
        let mut entries = match tokio::fs::read_dir(&self.dir).await {
            Ok(entries) => entries,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(stats),
            Err(err) => return Err(err.into()),
        };
        while let Some(entry) = entries.next_entry().await? {
            let meta = entry.metadata().await?;
            if meta.is_file() && entry.path().extension().is_some_and(|e| e == "png") {
                stats.files += 1;
                stats.bytes += meta.len();
            }
        }
        Ok(stats)
    }

    /// Deletes every cached icon; they are downloaded again when shown.
    pub async fn clear(&self) -> AppResult<IconCacheStats> {
        let before = self.stats().await?;
        match tokio::fs::remove_dir_all(&self.dir).await {
            Ok(()) => {}
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
            Err(err) => return Err(err.into()),
        }
        lock(&self.missing).clear();
        *lock(&self.paused_until) = None;
        log::info!("icon cache cleared ({} files)", before.files);
        Ok(before)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

    use super::*;
    use crate::application::test_support;

    struct FakeRender {
        requests: AtomicUsize,
        offline: AtomicBool,
    }

    impl IconSource for FakeRender {
        fn source_id(&self) -> &'static str {
            "albion_render"
        }
        async fn item_icon(&self, item: &ItemId, _quality: u8) -> AppResult<Option<Vec<u8>>> {
            self.requests.fetch_add(1, Ordering::SeqCst);
            if self.offline.load(Ordering::SeqCst) {
                return Err(AppError::Network("offline".into()));
            }
            Ok((item.base != "T4_UNKNOWN").then(|| b"\x89PNG\r\n\x1a\nicon".to_vec()))
        }
    }

    fn temp_dir() -> PathBuf {
        std::env::temp_dir().join(format!("basile-icons-{}", uuid::Uuid::new_v4()))
    }

    #[tokio::test]
    async fn downloads_once_then_serves_from_disk() {
        let pool = test_support::pool().await;
        let cache = IconCache::new(temp_dir());
        let source = FakeRender { requests: AtomicUsize::new(0), offline: AtomicBool::new(false) };

        let first = cache.get(&pool, &source, "T4_BAG@1", 2).await.unwrap();
        assert!(first.is_some());
        // Offline now: the cached copy still works, without any request.
        source.offline.store(true, Ordering::SeqCst);
        assert_eq!(cache.get(&pool, &source, "T4_BAG@1", 2).await.unwrap(), first);
        assert_eq!(source.requests.load(Ordering::SeqCst), 1);
        assert!(cache.path_for(&ItemId::parse("T4_BAG@1").unwrap(), 2).exists());

        let stats = cache.stats().await.unwrap();
        assert_eq!(stats.files, 1);
        assert_eq!(cache.clear().await.unwrap(), stats);
        assert_eq!(cache.stats().await.unwrap().files, 0);
    }

    #[tokio::test]
    async fn remembers_missing_icons_and_pauses_after_failures() {
        let pool = test_support::pool().await;
        let cache = IconCache::new(temp_dir());
        let source = FakeRender { requests: AtomicUsize::new(0), offline: AtomicBool::new(false) };

        assert_eq!(cache.get(&pool, &source, "T4_UNKNOWN", 1).await.unwrap(), None);
        assert_eq!(cache.get(&pool, &source, "T4_UNKNOWN", 1).await.unwrap(), None);
        assert_eq!(source.requests.load(Ordering::SeqCst), 1, "absent icon asked once");

        source.offline.store(true, Ordering::SeqCst);
        assert!(cache.get(&pool, &source, "T4_CAPE", 1).await.is_err());
        assert!(cache.get(&pool, &source, "T4_BAG", 1).await.is_err());
        assert_eq!(source.requests.load(Ordering::SeqCst), 2, "paused after the failure");

        let mut conn = pool.acquire().await.unwrap();
        let sources = data_source_repo::list(&mut conn).await.unwrap();
        let render = sources.iter().find(|s| s.id == "albion_render").unwrap();
        assert!(render.is_official);
        assert!(render.last_error.as_deref().unwrap().contains("offline"));
    }

    #[tokio::test]
    async fn rejects_unsafe_ids_and_qualities() {
        let pool = test_support::pool().await;
        let cache = IconCache::new(temp_dir());
        let source = FakeRender { requests: AtomicUsize::new(0), offline: AtomicBool::new(false) };
        assert!(matches!(
            cache.get(&pool, &source, "../../evil", 1).await,
            Err(AppError::Validation { .. })
        ));
        assert!(cache.get(&pool, &source, "T4_BAG", 9).await.is_err());
        assert_eq!(source.requests.load(Ordering::SeqCst), 0);
    }
}
