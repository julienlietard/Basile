//! World reference from the game files (ao-data/ao-bin-dumps, community extraction):
//! `cluster/world.json` (every zone, its file, map position and exits) and `worldsettings.json`
//! (PvP archetype of each zone type). Only zones drawn on the world map are kept.

use std::{
    collections::{BTreeSet, HashMap},
    time::Duration,
};

use reqwest::Client;
use serde_json::Value;

use super::http::{self, Throttle};
use crate::{
    application::ports::WorldSource,
    domain::world::{BIOMES, LinkKind, MapLink, MapZone, WorldData, ZonePvp, ZoneRegion},
    error::{AppError, AppResult},
};

pub const WORLD_SOURCE_ID: &str = "ao_bin_dumps_world";
const WORLD_URL: &str =
    "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/world.json";
const SETTINGS_URL: &str =
    "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/worldsettings.json";
const TIMEOUT: Duration = Duration::from_secs(120);
/// About 20 MB today.
const MAX_WORLD: usize = 64 * 1024 * 1024;
const MAX_SETTINGS: usize = 8 * 1024 * 1024;

pub struct WorldMapDownloader {
    client: Client,
    throttle: Throttle,
    urls: (String, String),
}

impl WorldMapDownloader {
    pub fn new(user_agent: &str) -> AppResult<Self> {
        Ok(Self {
            client: http::build_client(user_agent, TIMEOUT)?,
            throttle: Throttle::new(Duration::from_millis(200)),
            urls: (WORLD_URL.to_owned(), SETTINGS_URL.to_owned()),
        })
    }

    #[cfg(test)]
    pub fn for_test(base: &str) -> Self {
        Self {
            client: http::build_client("Basile-test", Duration::from_secs(5)).unwrap(),
            throttle: Throttle::new(Duration::from_millis(1)),
            urls: (format!("{base}/world.json"), format!("{base}/worldsettings.json")),
        }
    }

    pub async fn download(&self) -> AppResult<WorldData> {
        let world = http::get(&self.client, &self.throttle, &self.urls.0, &[]).await?;
        let world = http::read_bytes(world, MAX_WORLD).await?;
        let settings = http::get(&self.client, &self.throttle, &self.urls.1, &[]).await?;
        let settings = http::read_bytes(settings, MAX_SETTINGS).await?;
        parse_world(&world, &settings)
    }
}

impl WorldSource for WorldMapDownloader {
    fn source_id(&self) -> &'static str {
        WORLD_SOURCE_ID
    }

    async fn fetch(&self) -> AppResult<WorldData> {
        self.download().await
    }
}

/// XML turned into JSON: a single child is an object, several are an array.
fn list(value: Option<&Value>) -> Vec<&Value> {
    match value {
        Some(Value::Array(items)) => items.iter().collect(),
        Some(v @ Value::Object(_)) => vec![v],
        _ => Vec::new(),
    }
}

fn text<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value.get(key)?.as_str().map(str::trim).filter(|s| !s.is_empty())
}

fn bad(what: &str) -> AppError {
    AppError::Provider(format!("unexpected world data: {what}"))
}

/// Zone type → PvP archetype (`GREEN`, `YELLOW`, `RED`, `BLACK`, `CITY-…`).
fn archetypes(settings: &Value) -> HashMap<String, String> {
    let types = settings.pointer("/AO-WorldSettings/clustertypes/clustertype");
    list(types)
        .into_iter()
        .filter_map(|t| Some((text(t, "@name")?.to_owned(), text(t, "@archetype")?.to_owned())))
        .collect()
}

/// `0342_WRL_SW_AUTO_T7_UND_OUT_Q2.cluster.xml`: biome, tier and region, when present.
fn from_file(file: &str) -> (Option<String>, Option<u8>, Option<ZoneRegion>) {
    let stem = file.trim_end_matches(".cluster.xml");
    let parts: Vec<&str> = stem.split('_').collect();
    let biome = parts
        .get(2)
        .and_then(|code| BIOMES.iter().find(|(c, _)| c == code).map(|(_, key)| (*key).to_owned()));
    let tier = parts
        .iter()
        .find_map(|p| p.strip_prefix('T').and_then(|t| t.parse::<u8>().ok()))
        .filter(|t| (1..=8).contains(t));
    let region = if parts.contains(&"OUT") {
        Some(ZoneRegion::Outlands)
    } else if parts.contains(&"ROY") {
        Some(ZoneRegion::Royal)
    } else {
        None
    };
    (biome, tier, region)
}

fn position(raw: &str) -> Option<(f64, f64)> {
    let mut parts = raw.split_whitespace().map(|p| p.parse::<f64>().ok());
    let (x, y) = (parts.next()??, parts.next()??);
    (x.is_finite() && y.is_finite()).then_some((x, y))
}

pub fn parse_world(world: &[u8], settings: &[u8]) -> AppResult<WorldData> {
    let world: Value = serde_json::from_slice(world).map_err(|e| bad(&e.to_string()))?;
    let settings: Value = serde_json::from_slice(settings).map_err(|e| bad(&e.to_string()))?;
    let archetypes = archetypes(&settings);
    if archetypes.is_empty() {
        return Err(bad("no zone type"));
    }
    let clusters = list(world.pointer("/world/clusters/cluster"));

    let mut zones = Vec::new();
    let mut exits: Vec<(String, Vec<String>)> = Vec::new();
    for c in &clusters {
        let (Some(id), Some(name), Some(kind), Some(file), Some((x, y))) = (
            text(c, "@id"),
            text(c, "@displayname"),
            text(c, "@type"),
            text(c, "@file"),
            text(c, "@worldmapposition").and_then(position),
        ) else {
            continue;
        };
        // The tutorial island is drawn on the map but cannot be reached again.
        if text(c, "@enabled") == Some("false") || file.contains("_TUT_") {
            continue;
        }
        let Some(pvp) = archetypes.get(kind).and_then(|a| ZonePvp::from_archetype(a)) else {
            continue;
        };
        let (biome, tier, region) = from_file(file);
        // Outlands cities (rests, portal towns) carry no region in their file name; Caerleon,
        // the royal black-market city, is the one "BLACK_ROYAL" city of the continent.
        let outlands_city = kind.contains("BLACK") && !kind.contains("BLACK_ROYAL");
        let region =
            region.unwrap_or(if outlands_city { ZoneRegion::Outlands } else { ZoneRegion::Royal });
        let zone_exits = list(c.pointer("/exits/exit"));
        let dungeons = zone_exits
            .iter()
            .filter(|e| text(e, "@targettype").is_some_and(|t| t.starts_with("Dungeon")))
            .count() as i64;
        let targets = zone_exits
            .iter()
            .filter(|e| text(e, "@targettype") == Some("Cluster"))
            .filter_map(|e| text(e, "@targetid")?.rsplit_once('@').map(|(_, t)| t.to_owned()))
            .collect();
        exits.push((id.to_owned(), targets));
        zones.push(MapZone {
            zone_id: id.to_owned(),
            name: name.to_owned(),
            pvp,
            region,
            tier: if pvp == ZonePvp::City { None } else { tier },
            biome,
            x,
            y,
            dungeons,
        });
    }
    if zones.len() < 50 {
        return Err(bad("too few zones on the world map"));
    }

    let known: BTreeSet<&str> = zones.iter().map(|z| z.zone_id.as_str()).collect();
    let mut links: BTreeSet<(String, String, &'static str)> = BTreeSet::new();
    for (from, targets) in &exits {
        for to in targets {
            if from != to && known.contains(to.as_str()) {
                let l = MapLink::new(from, to, LinkKind::Road);
                links.insert((l.a, l.b, "road"));
            }
        }
    }
    // Each royal city has a portal to the Outlands town named after it ("Martlock Portal").
    let by_name: HashMap<&str, &MapZone> = zones.iter().map(|z| (z.name.as_str(), z)).collect();
    for city in zones.iter().filter(|z| z.pvp == ZonePvp::City && z.region == ZoneRegion::Royal) {
        if let Some(portal) = by_name.get(format!("{} Portal", city.name).as_str()) {
            let l = MapLink::new(&city.zone_id, &portal.zone_id, LinkKind::Portal);
            links.insert((l.a, l.b, "portal"));
        }
    }
    let links = links
        .into_iter()
        .map(|(a, b, kind)| MapLink { a, b, kind: LinkKind::parse(kind).unwrap_or(LinkKind::Road) })
        .collect();
    Ok(WorldData { zones, links })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::integrations::http::test_server;

    const WORLD: &[u8] = include_bytes!("../../../fixtures/world_clusters.json");
    const SETTINGS: &[u8] = include_bytes!("../../../fixtures/world_settings.json");

    #[test]
    fn reads_zones_links_and_portals() {
        let data = parse_world(WORLD, SETTINGS).unwrap();
        let zone = |id: &str| data.zones.iter().find(|z| z.zone_id == id).unwrap();
        assert!(data.zones.iter().all(|z| z.zone_id != "TUT1"), "tutorial left out");
        assert!(data.zones.iter().all(|z| z.zone_id != "DNG1"), "not on the map");

        let marsh = zone("0342");
        assert_eq!(marsh.name, "Wetgrave Marsh");
        assert_eq!(marsh.pvp, ZonePvp::Black);
        assert_eq!(marsh.region, ZoneRegion::Outlands);
        assert_eq!(marsh.tier, Some(7));
        assert_eq!(marsh.biome.as_deref(), Some("swamp"));
        assert_eq!((marsh.x, marsh.y), (175.49, 130.86));
        assert_eq!(marsh.dungeons, 1);

        let city = zone("3004");
        assert_eq!(city.pvp, ZonePvp::City);
        assert_eq!(city.region, ZoneRegion::Royal);
        assert_eq!(city.tier, None, "a city has no tier");
        assert_eq!(zone("3301").region, ZoneRegion::Outlands);
        assert_eq!(zone("3003").region, ZoneRegion::Royal, "Caerleon");
        assert_eq!(zone("2000").pvp, ZonePvp::Yellow);

        assert!(data.links.contains(&MapLink::new("3004", "2000", LinkKind::Road)));
        assert!(data.links.contains(&MapLink::new("3004", "3301", LinkKind::Portal)));
        assert_eq!(
            data.links.iter().filter(|l| l.a == "0342" || l.b == "0342").count(),
            1,
            "listed on both sides, stored once; unknown targets dropped"
        );
        assert!(parse_world(b"{}", SETTINGS).is_err());
        assert!(parse_world(WORLD, b"{}").is_err());
    }

    #[tokio::test]
    async fn downloads_both_files() {
        let (base, server) = test_server::serve(vec![
            test_server::response("200 OK", &[], WORLD),
            test_server::response("200 OK", &[], SETTINGS),
        ])
        .await;
        let data = WorldMapDownloader::for_test(&base).download().await.unwrap();
        assert!(data.zones.len() >= 50);
        let requests = server.await.unwrap();
        assert!(requests[0].starts_with("GET /world.json "));
        assert!(requests[1].starts_with("GET /worldsettings.json "));
    }

    /// `cargo test live_world -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_world() {
        let data = WorldMapDownloader::new("Basile-dev-check").unwrap().download().await.unwrap();
        let portals = data.links.iter().filter(|l| l.kind == LinkKind::Portal).count();
        println!("{} zones, {} links, {portals} portals", data.zones.len(), data.links.len());
        assert!(data.zones.len() > 300);
    }
}
