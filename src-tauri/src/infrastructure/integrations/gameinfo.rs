//! Official gameinfo API (Sandbox Interactive): public character data.
//! Europe `gameinfo-ams`, Americas `gameinfo`, Asia `gameinfo-sgp`. See docs/DATA_SOURCES.md.

use std::time::Duration;

use reqwest::Client;
use serde::Deserialize;

use super::{
    http::{self, Throttle},
    killboard,
};
use crate::{
    application::ports::{CharacterSource, KillboardSource},
    domain::{
        character::{CharacterStats, GameCharacter, GameCharacterHit, is_character_name},
        meta::KillEvent,
        profile::Region,
    },
    error::{AppError, AppResult},
};

pub const GAMEINFO_SOURCE_ID: &str = "albion_gameinfo";
pub const KILLBOARD_SOURCE_ID: &str = "albion_killboard";
const TIMEOUT: Duration = Duration::from_secs(20);
const MAX_BODY: usize = 2 * 1024 * 1024;
/// One page of kills is about 1 MB once decompressed (60 KB on the wire).
const MAX_EVENTS_BODY: usize = 16 * 1024 * 1024;
/// Polite pace: the service publishes no limit; one call per second is plenty for a profile.
const MIN_INTERVAL: Duration = Duration::from_secs(1);

pub fn host_for(region: Region) -> &'static str {
    match region {
        Region::Europe => "https://gameinfo-ams.albiononline.com",
        Region::Americas => "https://gameinfo.albiononline.com",
        Region::Asia => "https://gameinfo-sgp.albiononline.com",
    }
}

pub struct GameinfoClient {
    client: Client,
    throttle: Throttle,
    base: Option<String>,
}

impl GameinfoClient {
    pub fn new(user_agent: &str) -> AppResult<Self> {
        Ok(Self {
            client: http::build_client(user_agent, TIMEOUT)?,
            throttle: Throttle::new(MIN_INTERVAL),
            base: None,
        })
    }

    #[cfg(test)]
    pub fn for_test(base: &str) -> Self {
        Self {
            client: http::build_client("Basile-test", Duration::from_secs(5)).unwrap(),
            throttle: Throttle::new(Duration::from_millis(1)),
            base: Some(base.to_owned()),
        }
    }

    fn url(&self, region: Region, path: &str) -> String {
        format!("{}/api/gameinfo{path}", self.base.as_deref().unwrap_or(host_for(region)))
    }
}

fn non_empty(value: Option<String>) -> Option<String> {
    value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty())
}

#[derive(Deserialize)]
struct RawSearch {
    #[serde(default)]
    players: Vec<RawHit>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct RawHit {
    id: String,
    name: String,
    guild_name: Option<String>,
    alliance_name: Option<String>,
    kill_fame: Option<i64>,
}

pub fn parse_search(body: &[u8]) -> AppResult<Vec<GameCharacterHit>> {
    let raw: RawSearch = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected search payload: {e}")))?;
    Ok(raw
        .players
        .into_iter()
        .map(|p| GameCharacterHit {
            game_id: p.id,
            name: p.name,
            guild_name: non_empty(p.guild_name),
            alliance_name: non_empty(p.alliance_name),
            kill_fame: p.kill_fame.unwrap_or(0),
        })
        .collect())
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct RawZones {
    total: Option<i64>,
    royal: Option<i64>,
    outlands: Option<i64>,
    avalon: Option<i64>,
    hellgate: Option<i64>,
    corrupted_dungeon: Option<i64>,
    mists: Option<i64>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct RawGathering {
    fiber: RawZones,
    hide: RawZones,
    ore: RawZones,
    rock: RawZones,
    wood: RawZones,
    all: RawZones,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "PascalCase", default)]
struct RawLifetime {
    #[serde(rename = "PvE")]
    pve: RawZones,
    gathering: RawGathering,
    crafting: RawZones,
    crystal_league: Option<i64>,
    fishing_fame: Option<i64>,
    farming_fame: Option<i64>,
    timestamp: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct RawPlayer {
    id: String,
    name: String,
    guild_id: Option<String>,
    guild_name: Option<String>,
    alliance_id: Option<String>,
    alliance_name: Option<String>,
    alliance_tag: Option<String>,
    kill_fame: Option<i64>,
    death_fame: Option<i64>,
    fame_ratio: Option<f64>,
    #[serde(default)]
    lifetime_statistics: RawLifetime,
}

/// The API's timestamps have up to 7 decimals and a `Z`: normalised to milliseconds UTC.
fn normalise_time(raw: Option<String>) -> Option<String> {
    let raw = raw?;
    chrono::DateTime::parse_from_rfc3339(raw.trim())
        .ok()
        .map(|t| t.to_utc().to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
}

pub fn parse_player(body: &[u8]) -> AppResult<GameCharacter> {
    let p: RawPlayer = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected player payload: {e}")))?;
    let l = p.lifetime_statistics;
    Ok(GameCharacter {
        game_id: p.id,
        name: p.name,
        guild_id: non_empty(p.guild_id),
        guild_name: non_empty(p.guild_name),
        alliance_id: non_empty(p.alliance_id),
        alliance_name: non_empty(p.alliance_name),
        alliance_tag: non_empty(p.alliance_tag),
        stats: CharacterStats {
            kill_fame: p.kill_fame,
            death_fame: p.death_fame,
            fame_ratio: p.fame_ratio,
            pve_total: l.pve.total,
            pve_royal: l.pve.royal,
            pve_outlands: l.pve.outlands,
            pve_avalon: l.pve.avalon,
            pve_hellgate: l.pve.hellgate,
            pve_corrupted: l.pve.corrupted_dungeon,
            pve_mists: l.pve.mists,
            gathering_total: l.gathering.all.total,
            gathering_fiber: l.gathering.fiber.total,
            gathering_hide: l.gathering.hide.total,
            gathering_ore: l.gathering.ore.total,
            gathering_rock: l.gathering.rock.total,
            gathering_wood: l.gathering.wood.total,
            crafting_total: l.crafting.total,
            fishing_fame: l.fishing_fame,
            farming_fame: l.farming_fame,
            crystal_league: l.crystal_league,
        },
        source_time: normalise_time(l.timestamp),
    })
}

/// Game ids are URL-safe base64 (22 characters): anything else is refused before any request.
fn check_game_id(id: &str) -> AppResult<&str> {
    let ok = (10..=40).contains(&id.len())
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok { Ok(id) } else { Err(AppError::validation("gameId", "invalid")) }
}

impl CharacterSource for GameinfoClient {
    fn source_id(&self) -> &'static str {
        GAMEINFO_SOURCE_ID
    }

    async fn search(&self, region: Region, name: &str) -> AppResult<Vec<GameCharacterHit>> {
        if !is_character_name(name) {
            return Err(AppError::validation("characterName", "invalid_game_name"));
        }
        let url = self.url(region, "/search");
        let response =
            http::get(&self.client, &self.throttle, &url, &[("q", name.to_owned())]).await?;
        parse_search(&http::read_bytes(response, MAX_BODY).await?)
    }

    async fn character(&self, region: Region, game_id: &str) -> AppResult<Option<GameCharacter>> {
        let url = self.url(region, &format!("/players/{}", check_game_id(game_id)?));
        match http::get_optional(&self.client, &self.throttle, &url, &[]).await? {
            None => Ok(None),
            Some(response) => parse_player(&http::read_bytes(response, MAX_BODY).await?).map(Some),
        }
    }
}

impl KillboardSource for GameinfoClient {
    fn source_id(&self) -> &'static str {
        KILLBOARD_SOURCE_ID
    }

    async fn recent_kills(&self, region: Region, offset: i64) -> AppResult<Vec<KillEvent>> {
        if !(0..=killboard::MAX_OFFSET).contains(&offset) {
            return Err(AppError::validation("offset", "out_of_range"));
        }
        let url = self.url(region, "/events");
        let query = [("limit", killboard::PAGE_SIZE.to_string()), ("offset", offset.to_string())];
        let response = http::get(&self.client, &self.throttle, &url, &query).await?;
        killboard::parse_events(&http::read_bytes(response, MAX_EVENTS_BODY).await?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::integrations::http::test_server;

    const SEARCH: &[u8] = include_bytes!("../../../fixtures/gameinfo_search.json");
    const PLAYER: &[u8] = include_bytes!("../../../fixtures/gameinfo_player.json");

    #[test]
    fn parses_search_and_player() {
        let hits = parse_search(SEARCH).unwrap();
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].name, "Basilus");
        assert_eq!(hits[0].guild_name, None, "empty guild is unknown, not \"\"");

        let p = parse_player(PLAYER).unwrap();
        assert_eq!(p.game_id, "TestPlayerId0000000000");
        assert_eq!(p.stats.kill_fame, Some(233_837));
        assert_eq!(p.stats.pve_total, Some(40_782_325));
        assert_eq!(p.stats.gathering_ore, Some(2_080));
        assert_eq!(p.stats.farming_fame, Some(103_200));
        assert_eq!(p.source_time.as_deref(), Some("2026-12-09T00:38:51.904Z"));
        assert!(parse_player(b"{}").is_err());
    }

    #[tokio::test]
    async fn requests_search_and_player_and_maps_404() {
        let (base, server) = test_server::serve(vec![
            test_server::response("200 OK", &[], SEARCH),
            test_server::response("200 OK", &[], PLAYER),
            test_server::response("404 Not Found", &[], b""),
        ])
        .await;
        let client = GameinfoClient::for_test(&base);
        assert_eq!(client.search(Region::Europe, "Basilus").await.unwrap().len(), 2);
        assert!(
            client.character(Region::Europe, "TestPlayerId0000000000").await.unwrap().is_some()
        );
        assert!(
            client.character(Region::Europe, "TestPlayerId0000000000").await.unwrap().is_none()
        );
        let requests = server.await.unwrap();
        assert!(requests[0].starts_with("GET /api/gameinfo/search?q=Basilus "), "{}", requests[0]);
        assert!(requests[1].starts_with("GET /api/gameinfo/players/TestPlayerId0000000000 "));

        assert!(matches!(
            client.search(Region::Europe, "a b").await,
            Err(AppError::Validation { .. })
        ));
        assert!(matches!(
            client.character(Region::Europe, "../../x").await,
            Err(AppError::Validation { .. })
        ));
    }

    /// Manual check against the real service: `cargo test live_gameinfo -- --ignored`.
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_gameinfo() {
        let client = GameinfoClient::new("Basile-dev-check").unwrap();
        let hits = client.search(Region::Europe, "Arthur").await.unwrap();
        println!("{} hits", hits.len());
    }

    /// `cargo test live_killboard -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_killboard() {
        let client = GameinfoClient::new("Basile-dev-check").unwrap();
        let kills = client.recent_kills(Region::Europe, 0).await.unwrap();
        let with_weapon = kills.iter().filter(|k| k.victim.signature().is_some()).count();
        println!("{} kills, {with_weapon} victims with a weapon", kills.len());
        println!("{:?}", kills.first().map(|k| (&k.occurred_at, k.participants, k.winners.len())));
        assert!(!kills.is_empty());
    }
}
