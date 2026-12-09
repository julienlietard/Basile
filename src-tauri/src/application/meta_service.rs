//! Meta builds: collects recent kills from the official killboard and ranks what wins; keeps a
//! local copy of the community guides. Both are read on demand and stored locally.

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Duration, SecondsFormat, Utc};
use sqlx::{SqliteConnection, SqlitePool};
use uuid::Uuid;

use super::ports::{GuideSource, KillboardSource};
use crate::{
    domain::{
        item::{CatalogItem, EquipmentSlot},
        meta::{
            CollectReport, KEEP_DAYS, MAX_RESULTS, MetaBuild, MetaBuildDetail, MetaChoice,
            MetaGrouping, MetaGuidesView, MetaItem, MetaPvpView, MetaQuery, MetaSizeStat, MetaSort,
            SizeBucket, base_item, wilson_score,
        },
        profile::Region,
        settings,
        time::now_utc,
    },
    error::{AppError, AppResult},
    infrastructure::{
        database::{
            catalog_repo, data_source_repo,
            meta_repo::{self, Consumable, Scope, SignatureStat},
            profile_repo, settings_repo,
        },
        integrations::killboard::{MAX_OFFSET, PAGE_SIZE},
    },
};

fn stamp(at: DateTime<Utc>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn since(now: DateTime<Utc>, days: i64) -> String {
    stamp(now - Duration::days(days))
}

/// Reads the most recent kills of a server until it meets kills already stored (or reaches
/// the oldest page the service gives), then forgets kills older than [`KEEP_DAYS`].
pub async fn collect<S: KillboardSource>(
    pool: &SqlitePool,
    source: &S,
    region: Region,
    now: DateTime<Utc>,
) -> AppResult<CollectReport> {
    let run_id = Uuid::new_v4().to_string();
    let first_time = {
        let mut conn = pool.acquire().await?;
        data_source_repo::start_sync_run(&mut conn, &run_id, source.source_id(), &now_utc())
            .await?;
        data_source_repo::last_success_at(&mut conn, source.source_id()).await?.is_none()
    };

    let mut new_kills = 0i64;
    let mut offset = 0i64;
    while offset <= MAX_OFFSET {
        let page = match source.recent_kills(region, offset).await {
            Ok(page) => page,
            // A later page failing still leaves the kills already read: they are kept.
            Err(err) if new_kills > 0 => {
                log::warn!("killboard page {offset} not read: {err}");
                break;
            }
            Err(err) => {
                let message = err.to_string();
                let at = now_utc();
                let mut conn = pool.acquire().await?;
                data_source_repo::finish_sync_run(&mut conn, &run_id, &at, Err(&message)).await?;
                data_source_repo::record_failure(&mut conn, source.source_id(), &message, &at)
                    .await?;
                return Err(err);
            }
        };
        if page.is_empty() {
            break;
        }
        let mut tx = pool.begin().await?;
        let mut fresh = 0i64;
        for event in &page {
            if meta_repo::insert_kill(&mut tx, region, event).await? {
                fresh += 1;
            }
        }
        tx.commit().await?;
        new_kills += fresh;
        if fresh == 0 {
            break;
        }
        offset += PAGE_SIZE;
    }

    let at = now_utc();
    let mut tx = pool.begin().await?;
    meta_repo::purge(&mut tx, &since(now, KEEP_DAYS)).await?;
    data_source_repo::record_success(&mut tx, source.source_id(), &at).await?;
    data_source_repo::finish_sync_run(&mut tx, &run_id, &at, Ok(new_kills)).await?;
    // The first collection turns the hourly collection on (it can be turned off on the page).
    if first_time {
        data_source_repo::set_enabled(&mut tx, source.source_id(), true, &at).await?;
    }
    let kill_count = meta_repo::span(&mut tx, region, &since(now, KEEP_DAYS)).await?.kills;
    tx.commit().await?;
    log::info!("killboard: {new_kills} new kills ({region:?})");
    Ok(CollectReport { new_kills, kill_count })
}

/// Hourly collection while Basile is open, for the active profile's server.
pub async fn collect_if_enabled<S: KillboardSource>(
    pool: &SqlitePool,
    source: &S,
) -> AppResult<()> {
    let region = {
        let mut conn = pool.acquire().await?;
        if !data_source_repo::is_enabled(&mut conn, source.source_id()).await? {
            return Ok(());
        }
        active_region(&mut conn).await?
    };
    collect(pool, source, region, Utc::now()).await.map(|_| ())
}

async fn active_region(conn: &mut SqliteConnection) -> AppResult<Region> {
    let id: Option<Option<String>> =
        settings_repo::get(&mut *conn, settings::keys::ACTIVE_PROFILE_ID).await?;
    let Some(id) = id.flatten() else {
        return Ok(Region::Europe);
    };
    Ok(profile_repo::find(conn, &id).await?.map(|p| p.region).unwrap_or(Region::Europe))
}

pub async fn set_auto_collect(pool: &SqlitePool, source_id: &str, enabled: bool) -> AppResult<()> {
    let mut conn = pool.acquire().await?;
    data_source_repo::set_enabled(&mut conn, source_id, enabled, &now_utc()).await
}

/// Catalogue lookups shared by one query (the same items come back in many builds).
struct Items<'c> {
    conn: &'c mut SqliteConnection,
    cache: HashMap<String, Option<CatalogItem>>,
}

impl Items<'_> {
    async fn find(&mut self, id: &str) -> AppResult<Option<CatalogItem>> {
        if let Some(hit) = self.cache.get(id) {
            return Ok(hit.clone());
        }
        let item = catalog_repo::find(&mut *self.conn, id).await?;
        self.cache.insert(id.to_owned(), item.clone());
        Ok(item)
    }

    /// A worn item at the build's usual tier; another tier when that one does not exist.
    async fn worn(&mut self, base: &str, tier: u8) -> AppResult<(String, Option<CatalogItem>)> {
        for t in std::iter::once(tier).chain((4..=8).rev()) {
            let id = format!("T{t}_{base}");
            if let Some(item) = self.find(&id).await? {
                return Ok((id, Some(item)));
            }
        }
        Ok((format!("T{tier}_{base}"), None))
    }
}

const SIGNATURE_SLOTS: [EquipmentSlot; 6] = [
    EquipmentSlot::MainHand,
    EquipmentSlot::OffHand,
    EquipmentSlot::Head,
    EquipmentSlot::Armor,
    EquipmentSlot::Shoes,
    EquipmentSlot::Cape,
];

async fn items_of(
    items: &mut Items<'_>,
    signature: &str,
    tier: Option<f64>,
) -> AppResult<Vec<MetaItem>> {
    let tier = tier.map(|t| t.round().clamp(1.0, 8.0) as u8).unwrap_or(8);
    let mut out = Vec::new();
    for (slot, base) in SIGNATURE_SLOTS.into_iter().zip(signature.split('|')) {
        if base.is_empty() {
            continue;
        }
        let (item_id, item) = items.worn(base, tier).await?;
        out.push(MetaItem { slot, item_id, item });
    }
    Ok(out)
}

/// A ranked entry before its items are looked up.
struct Ranked {
    key: String,
    signature: String,
    wins: i64,
    games: i64,
    item_power: Option<f64>,
    tier: Option<f64>,
    last_seen: String,
    variants: i64,
}

fn weighted(acc: &mut (f64, i64), value: Option<f64>, games: i64) {
    if let Some(v) = value {
        acc.0 += v * games as f64;
        acc.1 += games;
    }
}

fn by_weapon(stats: Vec<SignatureStat>) -> Vec<Ranked> {
    struct Acc {
        wins: i64,
        games: i64,
        ip: (f64, i64),
        tier: (f64, i64),
        last_seen: String,
        best: (i64, String),
        variants: i64,
    }
    let mut groups: HashMap<String, Acc> = HashMap::new();
    for s in stats {
        let acc = groups.entry(s.weapon.clone()).or_insert_with(|| Acc {
            wins: 0,
            games: 0,
            ip: (0.0, 0),
            tier: (0.0, 0),
            last_seen: String::new(),
            best: (0, String::new()),
            variants: 0,
        });
        acc.wins += s.wins;
        acc.games += s.games;
        weighted(&mut acc.ip, s.item_power, s.games);
        weighted(&mut acc.tier, s.tier, s.games);
        if s.last_seen > acc.last_seen {
            acc.last_seen = s.last_seen.clone();
        }
        if s.games > acc.best.0 || (s.games == acc.best.0 && s.signature < acc.best.1) {
            acc.best = (s.games, s.signature.clone());
        }
        acc.variants += 1;
    }
    let mean = |(sum, n): (f64, i64)| (n > 0).then(|| sum / n as f64);
    groups
        .into_iter()
        .map(|(weapon, a)| Ranked {
            key: weapon,
            signature: a.best.1,
            wins: a.wins,
            games: a.games,
            item_power: mean(a.ip),
            tier: mean(a.tier),
            last_seen: a.last_seen,
            variants: a.variants,
        })
        .collect()
}

fn by_build(stats: Vec<SignatureStat>) -> Vec<Ranked> {
    stats
        .into_iter()
        .map(|s| Ranked {
            key: s.signature.clone(),
            signature: s.signature,
            wins: s.wins,
            games: s.games,
            item_power: s.item_power,
            tier: s.tier,
            last_seen: s.last_seen,
            variants: 1,
        })
        .collect()
}

fn sort(ranked: &mut [Ranked], how: MetaSort) {
    let rate = |r: &Ranked| r.wins as f64 / r.games.max(1) as f64;
    ranked.sort_by(|a, b| {
        let primary = match how {
            MetaSort::Score => {
                wilson_score(b.wins, b.games).total_cmp(&wilson_score(a.wins, a.games))
            }
            MetaSort::Popular => b.games.cmp(&a.games),
            MetaSort::WinRate => rate(b).total_cmp(&rate(a)),
        };
        primary.then(b.games.cmp(&a.games)).then(a.key.cmp(&b.key))
    });
}

/// Base items (no tier) matching every word of the search, word by word.
async fn search_sets(conn: &mut SqliteConnection, search: &str) -> AppResult<Vec<HashSet<String>>> {
    let mut sets = Vec::new();
    for word in search.split_whitespace().take(4) {
        let bases = catalog_repo::base_ids_matching(&mut *conn, word).await?;
        let mut set: HashSet<String> = bases.iter().map(|b| base_item(b)).collect();
        // Ids typed by hand (`2H_FIRESTAFF`) still match without a catalogue.
        set.insert(word.to_uppercase());
        sets.push(set);
    }
    Ok(sets)
}

fn matches(signature: &str, sets: &[HashSet<String>]) -> bool {
    sets.iter().all(|set| {
        signature.split('|').any(|base| {
            !base.is_empty()
                && (set.contains(base)
                    || set.iter().any(|w| w.len() >= 3 && base.contains(w.as_str())))
        })
    })
}

async fn to_builds(items: &mut Items<'_>, ranked: Vec<Ranked>) -> AppResult<Vec<MetaBuild>> {
    let mut out = Vec::with_capacity(ranked.len());
    for r in ranked {
        out.push(MetaBuild {
            items: items_of(items, &r.signature, r.tier).await?,
            key: r.key,
            wins: r.wins,
            losses: r.games - r.wins,
            win_rate: r.wins as f64 / r.games.max(1) as f64,
            score: wilson_score(r.wins, r.games),
            average_item_power: r.item_power,
            last_seen_at: r.last_seen,
            variants: r.variants,
        });
    }
    Ok(out)
}

pub async fn pvp(
    pool: &SqlitePool,
    source_id: &str,
    query: MetaQuery,
    now: DateTime<Utc>,
) -> AppResult<MetaPvpView> {
    let query = query.validated()?;
    let from = since(now, query.days);
    let mut conn = pool.acquire().await?;
    let mut stats = meta_repo::signature_stats(&mut conn, query.region, &from, query.size).await?;
    if let Some(search) = query.search.as_deref() {
        let sets = search_sets(&mut conn, search).await?;
        stats.retain(|s| matches(&s.signature, &sets));
    }
    let mut ranked = match query.grouping {
        MetaGrouping::Build => by_build(stats),
        MetaGrouping::Weapon => by_weapon(stats),
    };
    ranked.retain(|r| r.games >= query.min_games);
    sort(&mut ranked, query.sort);
    ranked.truncate(MAX_RESULTS);

    let span = meta_repo::span(&mut conn, query.region, &from).await?;
    let last_collected_at = data_source_repo::last_success_at(&mut conn, source_id).await?;
    let auto_collect = data_source_repo::is_enabled(&mut conn, source_id).await?;
    let mut items = Items { conn: &mut conn, cache: HashMap::new() };
    let builds = to_builds(&mut items, ranked).await?;
    Ok(MetaPvpView {
        builds,
        kill_count: span.kills,
        oldest_at: span.oldest,
        newest_at: span.newest,
        last_collected_at,
        auto_collect,
    })
}

async fn choices(items: &mut Items<'_>, rows: Vec<(String, i64)>) -> AppResult<Vec<MetaChoice>> {
    let mut out = Vec::with_capacity(rows.len());
    for (item_id, count) in rows {
        let item = items.find(&item_id).await?;
        out.push(MetaChoice { item_id, item, count });
    }
    Ok(out)
}

pub async fn detail(
    pool: &SqlitePool,
    query: MetaQuery,
    key: &str,
    now: DateTime<Utc>,
) -> AppResult<MetaBuildDetail> {
    let query = query.validated()?;
    if key.is_empty() || key.len() > 600 {
        return Err(AppError::validation("key", "invalid"));
    }
    let from = since(now, query.days);
    let scope = match query.grouping {
        MetaGrouping::Build => Scope::Signature(key),
        MetaGrouping::Weapon => Scope::Weapon(key),
    };
    let mut conn = pool.acquire().await?;
    let sizes = meta_repo::size_stats(&mut conn, query.region, &from, scope)
        .await?
        .into_iter()
        .filter_map(|row| {
            Some(MetaSizeStat {
                size: SizeBucket::parse(&row.size_bucket)?,
                wins: row.wins,
                losses: row.games - row.wins,
            })
        })
        .collect();
    let mut top = Vec::new();
    for what in [Consumable::Food, Consumable::Potion, Consumable::Mount] {
        top.push(
            meta_repo::top_choices(&mut conn, query.region, &from, query.size, scope, what).await?,
        );
    }
    let sets = match query.grouping {
        MetaGrouping::Build => Vec::new(),
        MetaGrouping::Weapon => {
            let mut stats =
                meta_repo::signature_stats(&mut conn, query.region, &from, query.size).await?;
            stats.retain(|s| s.weapon == key);
            let mut ranked = by_build(stats);
            sort(&mut ranked, MetaSort::Popular);
            ranked.truncate(6);
            ranked
        }
    };
    let mut items = Items { conn: &mut conn, cache: HashMap::new() };
    let mut top = top.into_iter();
    let foods = choices(&mut items, top.next().unwrap_or_default()).await?;
    let potions = choices(&mut items, top.next().unwrap_or_default()).await?;
    let mounts = choices(&mut items, top.next().unwrap_or_default()).await?;
    let sets = to_builds(&mut items, sets).await?;
    Ok(MetaBuildDetail { key: key.to_owned(), sizes, foods, potions, mounts, sets })
}

// ----- Guides -----

/// Downloads every guide and replaces the local copy; on failure the copy is kept.
pub async fn refresh_guides<S: GuideSource>(
    pool: &SqlitePool,
    source: &S,
) -> AppResult<MetaGuidesView> {
    let run_id = Uuid::new_v4().to_string();
    {
        let mut conn = pool.acquire().await?;
        data_source_repo::start_sync_run(&mut conn, &run_id, source.source_id(), &now_utc())
            .await?;
    }
    let fetched = match source.guides().await {
        Ok(guides) if guides.is_empty() => Err(AppError::Provider("no guide found".into())),
        other => other,
    };
    let guides = match fetched {
        Ok(guides) => guides,
        Err(err) => {
            let message = err.to_string();
            let at = now_utc();
            let mut conn = pool.acquire().await?;
            data_source_repo::finish_sync_run(&mut conn, &run_id, &at, Err(&message)).await?;
            data_source_repo::record_failure(&mut conn, source.source_id(), &message, &at).await?;
            return Err(err);
        }
    };
    let at = now_utc();
    let mut tx = pool.begin().await?;
    meta_repo::replace_guides(&mut tx, &guides, &at).await?;
    data_source_repo::set_enabled(&mut tx, source.source_id(), true, &at).await?;
    data_source_repo::record_success(&mut tx, source.source_id(), &at).await?;
    data_source_repo::finish_sync_run(&mut tx, &run_id, &at, Ok(guides.len() as i64)).await?;
    tx.commit().await?;
    log::info!("meta guides: {} stored", guides.len());
    guides_view(pool).await
}

/// Stored guides, their items resolved against the current catalogue.
pub async fn guides_view(pool: &SqlitePool) -> AppResult<MetaGuidesView> {
    let mut conn = pool.acquire().await?;
    let mut guides = meta_repo::guides(&mut conn).await?;
    let fetched_at = meta_repo::guides_fetched_at(&mut conn).await?;
    if !guides.is_empty() {
        let names = catalog_repo::by_english_name(&mut conn).await?;
        for guide in &mut guides {
            for slot in &mut guide.slots {
                for r in std::iter::once(&mut slot.item).chain(slot.alternatives.iter_mut()) {
                    let hit = names.get(&r.name.trim().to_lowercase()).cloned();
                    r.item_id = hit.as_ref().map(|i| i.item_id.clone());
                    r.item = hit;
                }
            }
        }
    }
    Ok(MetaGuidesView { guides, fetched_at })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        application::{catalog_service, test_support},
        domain::meta::{GuideItemRef, GuideKind, GuideSlot, KillEvent, KillLoadout, MetaGuide},
    };
    use std::sync::Mutex;

    fn loadout(main: &str, head: &str, food: Option<&str>) -> KillLoadout {
        KillLoadout {
            main_hand: Some(main.into()),
            head: Some(head.into()),
            food: food.map(Into::into),
            item_power: Some(1200.0),
            ..Default::default()
        }
    }

    fn kill(
        id: i64,
        at: &str,
        participants: i64,
        winner: KillLoadout,
        victim: KillLoadout,
    ) -> KillEvent {
        KillEvent {
            event_id: id,
            occurred_at: at.into(),
            participants,
            winners: vec![winner],
            victim,
        }
    }

    /// Pages served in order; an empty page once they run out.
    struct FakeKillboard {
        pages: Mutex<Vec<AppResult<Vec<KillEvent>>>>,
        offsets: Mutex<Vec<i64>>,
    }

    impl FakeKillboard {
        fn new(pages: Vec<AppResult<Vec<KillEvent>>>) -> Self {
            Self { pages: Mutex::new(pages), offsets: Mutex::new(Vec::new()) }
        }
    }

    impl KillboardSource for FakeKillboard {
        fn source_id(&self) -> &'static str {
            "albion_killboard"
        }
        async fn recent_kills(&self, _region: Region, offset: i64) -> AppResult<Vec<KillEvent>> {
            self.offsets.lock().unwrap().push(offset);
            let mut pages = self.pages.lock().unwrap();
            if pages.is_empty() { Ok(Vec::new()) } else { pages.remove(0) }
        }
    }

    fn now() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2026-12-09T20:00:00Z").unwrap().to_utc()
    }

    fn query(grouping: MetaGrouping, sort: MetaSort) -> MetaQuery {
        MetaQuery {
            region: Region::Europe,
            days: 7,
            size: None,
            grouping,
            sort,
            search: None,
            min_games: 1,
        }
    }

    const SPEAR: &str = "T8_MAIN_SPEAR";
    const FIRE: &str = "T6_2H_FIRESTAFF@1";

    fn sample() -> Vec<KillEvent> {
        let at = "2026-12-09T19:00:00.000Z";
        vec![
            kill(
                1,
                at,
                1,
                loadout(SPEAR, "T8_HEAD_LEATHER_SET1", Some("T8_MEAL_STEW")),
                loadout(FIRE, "T6_HEAD_CLOTH_SET1", None),
            ),
            kill(
                2,
                at,
                1,
                loadout(SPEAR, "T7_HEAD_LEATHER_SET1", Some("T8_MEAL_STEW")),
                loadout(FIRE, "T6_HEAD_CLOTH_SET1", None),
            ),
            kill(
                3,
                at,
                3,
                loadout(FIRE, "T6_HEAD_CLOTH_SET1", Some("T6_MEAL_SOUP")),
                loadout(SPEAR, "T8_HEAD_LEATHER_SET2", None),
            ),
            kill(
                4,
                "2026-11-01T00:00:00.000Z",
                1,
                loadout(FIRE, "T6_HEAD_CLOTH_SET1", None),
                loadout(SPEAR, "T8_HEAD_LEATHER_SET1", None),
            ),
        ]
    }

    #[tokio::test]
    async fn collects_until_known_kills_and_ranks() {
        let pool = test_support::pool().await;
        let events = sample();
        let source = FakeKillboard::new(vec![Ok(events[..2].to_vec()), Ok(events[2..].to_vec())]);
        let report = collect(&pool, &source, Region::Europe, now()).await.unwrap();
        assert_eq!(report.new_kills, 4);
        assert_eq!(report.kill_count, 3, "the kill older than 30 days is forgotten");
        assert_eq!(*source.offsets.lock().unwrap(), vec![0, 51, 102]);

        // Second run: the first page is already known, nothing else is requested.
        let again = FakeKillboard::new(vec![Ok(events[..2].to_vec())]);
        assert_eq!(collect(&pool, &again, Region::Europe, now()).await.unwrap().new_kills, 0);
        assert_eq!(*again.offsets.lock().unwrap(), vec![0]);

        let view =
            pvp(&pool, "albion_killboard", query(MetaGrouping::Build, MetaSort::Popular), now())
                .await
                .unwrap();
        assert_eq!(view.kill_count, 3);
        assert!(view.auto_collect, "the first collection turns the hourly one on");
        assert!(view.last_collected_at.is_some());
        let spear =
            view.builds.iter().find(|b| b.key == "MAIN_SPEAR||HEAD_LEATHER_SET1|||").unwrap();
        assert_eq!((spear.wins, spear.losses), (2, 0), "tiers 7 and 8 are the same set");
        assert_eq!(spear.items[0].item_id, "T8_MAIN_SPEAR");
        assert_eq!(spear.items[0].slot, EquipmentSlot::MainHand);
        let fire = &view.builds[0];
        assert_eq!(fire.key, "2H_FIRESTAFF||HEAD_CLOTH_SET1|||");
        assert_eq!((fire.wins, fire.losses), (1, 2));

        let weapons =
            pvp(&pool, "albion_killboard", query(MetaGrouping::Weapon, MetaSort::WinRate), now())
                .await
                .unwrap();
        assert_eq!(weapons.builds[0].key, "MAIN_SPEAR");
        assert_eq!((weapons.builds[0].wins, weapons.builds[0].losses), (2, 1));
        assert_eq!(weapons.builds[0].variants, 2);

        let mut solo = query(MetaGrouping::Weapon, MetaSort::Popular);
        solo.size = Some(SizeBucket::Small);
        let small = pvp(&pool, "albion_killboard", solo, now()).await.unwrap();
        assert_eq!(small.builds.len(), 2, "kill 3 only");

        let mut searched = query(MetaGrouping::Build, MetaSort::Score);
        searched.search = Some("spear".into());
        let found = pvp(&pool, "albion_killboard", searched.clone(), now()).await.unwrap();
        assert!(found.builds.iter().all(|b| b.key.starts_with("MAIN_SPEAR")));
        assert_eq!(found.builds.len(), 2);

        searched.min_games = 2;
        let strict = pvp(&pool, "albion_killboard", searched, now()).await.unwrap();
        assert_eq!(strict.builds.len(), 1);

        let detail =
            detail(&pool, query(MetaGrouping::Weapon, MetaSort::Score), "MAIN_SPEAR", now())
                .await
                .unwrap();
        assert_eq!(detail.foods[0].item_id, "T8_MEAL_STEW");
        assert_eq!(detail.foods[0].count, 2);
        assert_eq!(detail.sets.len(), 2);
        assert_eq!(detail.sizes.len(), 2);
    }

    #[tokio::test]
    async fn a_failing_first_page_is_recorded() {
        let pool = test_support::pool().await;
        let source = FakeKillboard::new(vec![Err(AppError::Network("offline".into()))]);
        assert!(collect(&pool, &source, Region::Europe, now()).await.is_err());
        {
            let mut conn = pool.acquire().await.unwrap();
            assert!(!data_source_repo::is_enabled(&mut conn, "albion_killboard").await.unwrap());
        }

        // A later page failing keeps what was read.
        let events = sample();
        let partial = FakeKillboard::new(vec![
            Ok(events[..2].to_vec()),
            Err(AppError::Network("offline".into())),
        ]);
        let report = collect(&pool, &partial, Region::Europe, now()).await.unwrap();
        assert_eq!(report.new_kills, 2);
    }

    /// The search reads the catalogue: with items in it, every row goes through the LIKE.
    #[tokio::test]
    async fn searches_with_a_catalogue() {
        let pool = test_support::pool().await;
        catalog_service::import(&pool, &catalog_service::fakes::FixtureCatalog { fail: false })
            .await
            .unwrap();
        let source = FakeKillboard::new(vec![Ok(sample())]);
        collect(&pool, &source, Region::Europe, now()).await.unwrap();
        let mut q = query(MetaGrouping::Build, MetaSort::Score);
        q.search = Some("épée spear".into());
        assert!(pvp(&pool, "albion_killboard", q, now()).await.is_ok());
        let mut conn = pool.acquire().await.unwrap();
        assert!(!catalog_repo::base_ids_matching(&mut conn, "t4").await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn rejects_bad_queries() {
        let pool = test_support::pool().await;
        let mut q = query(MetaGrouping::Build, MetaSort::Score);
        q.days = 0;
        assert!(pvp(&pool, "albion_killboard", q.clone(), now()).await.is_err());
        q.days = 7;
        q.min_games = 0;
        assert!(pvp(&pool, "albion_killboard", q, now()).await.is_err());
    }

    struct FakeGuides(Vec<MetaGuide>);

    impl GuideSource for FakeGuides {
        fn source_id(&self) -> &'static str {
            "metabattle"
        }
        async fn guides(&self) -> AppResult<Vec<MetaGuide>> {
            Ok(self.0.clone())
        }
    }

    fn named(name: &str) -> GuideItemRef {
        GuideItemRef { name: name.into(), item_id: None, item: None }
    }

    #[tokio::test]
    async fn stores_guides_and_resolves_names() {
        let pool = test_support::pool().await;
        catalog_service::import(&pool, &catalog_service::fakes::FixtureCatalog { fail: false })
            .await
            .unwrap();
        let names = {
            let mut conn = pool.acquire().await.unwrap();
            catalog_repo::by_english_name(&mut conn).await.unwrap()
        };
        let (known, _) =
            names.iter().find(|(_, i)| i.slot == Some(EquipmentSlot::MainHand)).unwrap();
        let known = known.clone();

        assert!(refresh_guides(&pool, &FakeGuides(Vec::new())).await.is_err(), "nothing is wiped");

        let guide = MetaGuide {
            page_id: 1,
            title: "Test PvE Build".into(),
            url: "https://metabattle.com/albion/Test".into(),
            kind: GuideKind::Pve,
            activities: vec!["dungeon".into()],
            roles: vec!["melee".into()],
            slots: vec![GuideSlot {
                slot: EquipmentSlot::MainHand,
                item: named(&known.to_uppercase()),
                alternatives: vec![named("Not An Item")],
                skills: vec!["Strike".into()],
            }],
            updated_at: "2025-07-14T10:00:00Z".into(),
        };
        let view = refresh_guides(&pool, &FakeGuides(vec![guide])).await.unwrap();
        assert!(view.fetched_at.is_some());
        let g = &view.guides[0];
        assert_eq!(g.activities, vec!["dungeon"]);
        assert!(g.slots[0].item.item.is_some(), "matched case-insensitively");
        assert!(g.slots[0].item.item_id.is_some());
        assert!(g.slots[0].alternatives[0].item.is_none());
        assert_eq!(g.slots[0].skills, vec!["Strike"]);
    }
}
