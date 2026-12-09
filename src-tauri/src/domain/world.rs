//! The open world: zones of the Royal Continent and the Outlands, how they connect, and the
//! safest way from one to another. From the game files (community extraction), never invented.

use std::{
    cmp::Ordering,
    collections::{BinaryHeap, HashMap},
};

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

pub const NOTE_MAX: usize = 500;

/// PvP rules of a zone, as the game colours it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ZonePvp {
    /// Cities: no PvP.
    City,
    /// Blue zones: PvP only between factions.
    Safe,
    /// Yellow zones: PvP allowed, not lethal.
    Yellow,
    /// Red zones: lethal PvP allowed.
    Red,
    /// Black zones (Outlands): lethal PvP forced.
    Black,
}

impl ZonePvp {
    pub fn key(self) -> &'static str {
        match self {
            Self::City => "city",
            Self::Safe => "safe",
            Self::Yellow => "yellow",
            Self::Red => "red",
            Self::Black => "black",
        }
    }

    pub fn parse(key: &str) -> Option<Self> {
        [Self::City, Self::Safe, Self::Yellow, Self::Red, Self::Black]
            .into_iter()
            .find(|p| p.key() == key)
    }

    /// From the game's archetype (`worldsettings`: GREEN, YELLOW, RED, BLACK, CITY-…).
    pub fn from_archetype(archetype: &str) -> Option<Self> {
        if archetype.starts_with("CITY") {
            return Some(Self::City);
        }
        match archetype {
            "GREEN" => Some(Self::Safe),
            "YELLOW" => Some(Self::Yellow),
            "RED" | "ORANGE" => Some(Self::Red),
            "BLACK" => Some(Self::Black),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ZoneRegion {
    Royal,
    Outlands,
}

impl ZoneRegion {
    pub fn key(self) -> &'static str {
        match self {
            Self::Royal => "royal",
            Self::Outlands => "outlands",
        }
    }

    pub fn parse(key: &str) -> Option<Self> {
        match key {
            "royal" => Some(Self::Royal),
            "outlands" => Some(Self::Outlands),
            _ => None,
        }
    }
}

/// Biomes, from the two letters of the zone file (`SW`, `FR`, `HL`, `MN`, `ST`).
pub const BIOMES: [(&str, &str); 5] =
    [("SW", "swamp"), ("FR", "forest"), ("HL", "highland"), ("MN", "mountain"), ("ST", "steppe")];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapZone {
    pub zone_id: String,
    pub name: String,
    pub pvp: ZonePvp,
    pub region: ZoneRegion,
    pub tier: Option<u8>,
    pub biome: Option<String>,
    /// Position on the game's world map (its own units).
    pub x: f64,
    pub y: f64,
    /// Static dungeon entrances in the zone.
    pub dungeons: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LinkKind {
    /// A road between two neighbouring zones.
    Road,
    /// The portal between a royal city and its portal town in the Outlands.
    Portal,
}

impl LinkKind {
    pub fn key(self) -> &'static str {
        match self {
            Self::Road => "road",
            Self::Portal => "portal",
        }
    }

    pub fn parse(key: &str) -> Option<Self> {
        match key {
            "road" => Some(Self::Road),
            "portal" => Some(Self::Portal),
            _ => None,
        }
    }
}

/// A two-way connection, stored once (`a` < `b`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapLink {
    pub a: String,
    pub b: String,
    pub kind: LinkKind,
}

impl MapLink {
    pub fn new(x: &str, y: &str, kind: LinkKind) -> Self {
        let (a, b) = if x <= y { (x, y) } else { (y, x) };
        Self { a: a.to_owned(), b: b.to_owned(), kind }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct WorldData {
    pub zones: Vec<MapZone>,
    pub links: Vec<MapLink>,
}

/// Which zones a route keeps out of when another way exists.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Avoid {
    Nothing,
    /// Black zones (full loot, forced PvP).
    Black,
    /// Red and black zones: no lethal PvP when it can be helped.
    Lethal,
}

/// Cost of entering a zone: one per zone crossed, a heavy surcharge for what is avoided, so
/// a dangerous zone is only used when there is no other way.
fn step_cost(pvp: ZonePvp, avoid: Avoid) -> u32 {
    const DETOUR: u32 = 1_000;
    let avoided = match avoid {
        Avoid::Nothing => false,
        Avoid::Black => pvp == ZonePvp::Black,
        Avoid::Lethal => matches!(pvp, ZonePvp::Red | ZonePvp::Black),
    };
    if avoided { 1 + DETOUR } else { 1 }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouteStep {
    pub zone_id: String,
    pub name: String,
    pub pvp: ZonePvp,
    pub tier: Option<u8>,
    /// How this zone is reached from the previous one (`None` for the start).
    pub via: Option<LinkKind>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Route {
    pub steps: Vec<RouteStep>,
    /// Zones crossed after the start (the length of the trip).
    pub jumps: usize,
    /// Red and black zones on the way, start excluded.
    pub red_zones: usize,
    pub black_zones: usize,
}

#[derive(Eq, PartialEq)]
struct Visit {
    cost: u32,
    jumps: u32,
    index: usize,
}

impl Ord for Visit {
    fn cmp(&self, other: &Self) -> Ordering {
        other
            .cost
            .cmp(&self.cost)
            .then_with(|| other.jumps.cmp(&self.jumps))
            .then_with(|| other.index.cmp(&self.index))
    }
}

impl PartialOrd for Visit {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// Cheapest way from one zone to another (Dijkstra); `None` when they are not connected.
pub fn route(data: &WorldData, from: &str, to: &str, avoid: Avoid) -> AppResult<Option<Route>> {
    let index: HashMap<&str, usize> =
        data.zones.iter().enumerate().map(|(i, z)| (z.zone_id.as_str(), i)).collect();
    let start = *index.get(from).ok_or(AppError::NotFound { entity: "zone" })?;
    let goal = *index.get(to).ok_or(AppError::NotFound { entity: "zone" })?;

    let mut neighbours: Vec<Vec<(usize, LinkKind)>> = vec![Vec::new(); data.zones.len()];
    for link in &data.links {
        if let (Some(&a), Some(&b)) = (index.get(link.a.as_str()), index.get(link.b.as_str())) {
            neighbours[a].push((b, link.kind));
            neighbours[b].push((a, link.kind));
        }
    }
    for list in &mut neighbours {
        list.sort_by_key(|(i, _)| *i);
    }

    let mut best = vec![u32::MAX; data.zones.len()];
    let mut previous: Vec<Option<(usize, LinkKind)>> = vec![None; data.zones.len()];
    let mut queue = BinaryHeap::new();
    best[start] = 0;
    queue.push(Visit { cost: 0, jumps: 0, index: start });
    while let Some(Visit { cost, jumps, index: at }) = queue.pop() {
        if at == goal {
            break;
        }
        if cost > best[at] {
            continue;
        }
        for &(next, kind) in &neighbours[at] {
            let next_cost = cost + step_cost(data.zones[next].pvp, avoid);
            if next_cost < best[next] {
                best[next] = next_cost;
                previous[next] = Some((at, kind));
                queue.push(Visit { cost: next_cost, jumps: jumps + 1, index: next });
            }
        }
    }
    if best[goal] == u32::MAX {
        return Ok(None);
    }

    let mut chain = vec![(goal, None)];
    let mut at = goal;
    while let Some((before, kind)) = previous[at] {
        chain.last_mut().expect("chain starts with the goal").1 = Some(kind);
        chain.push((before, None));
        at = before;
    }
    chain.reverse();
    let steps: Vec<RouteStep> = chain
        .into_iter()
        .map(|(i, via)| {
            let z = &data.zones[i];
            RouteStep {
                zone_id: z.zone_id.clone(),
                name: z.name.clone(),
                pvp: z.pvp,
                tier: z.tier,
                via,
            }
        })
        .collect();
    let crossed = &steps[1..];
    Ok(Some(Route {
        jumps: crossed.len(),
        red_zones: crossed.iter().filter(|s| s.pvp == ZonePvp::Red).count(),
        black_zones: crossed.iter().filter(|s| s.pvp == ZonePvp::Black).count(),
        steps,
    }))
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoneFavorite {
    pub zone_id: String,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteInput {
    pub zone_id: String,
    #[serde(default)]
    pub note: String,
}

impl FavoriteInput {
    pub fn validated(self) -> AppResult<Self> {
        let zone_id = self.zone_id.trim().to_owned();
        let ok = !zone_id.is_empty()
            && zone_id.len() <= 64
            && zone_id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'));
        if !ok {
            return Err(AppError::validation("zoneId", "invalid"));
        }
        let note = self.note.trim().to_owned();
        if note.chars().count() > NOTE_MAX {
            return Err(AppError::validation("note", "too_long"));
        }
        Ok(Self { zone_id, note })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldView {
    pub zones: Vec<MapZone>,
    pub links: Vec<MapLink>,
    pub favorites: Vec<ZoneFavorite>,
    pub imported_at: Option<String>,
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn zone(id: &str, pvp: ZonePvp) -> MapZone {
        MapZone {
            zone_id: id.into(),
            name: format!("Zone {id}"),
            pvp,
            region: ZoneRegion::Royal,
            tier: Some(4),
            biome: Some("swamp".into()),
            x: 0.0,
            y: 0.0,
            dungeons: 0,
        }
    }

    /// A ─ R ─ B (short, through a red zone) and A ─ Y1 ─ Y2 ─ B (longer, yellow).
    pub fn sample() -> WorldData {
        WorldData {
            zones: vec![
                zone("A", ZonePvp::City),
                zone("R", ZonePvp::Red),
                zone("Y1", ZonePvp::Yellow),
                zone("Y2", ZonePvp::Yellow),
                zone("B", ZonePvp::City),
                zone("X", ZonePvp::Black),
                zone("LONE", ZonePvp::Safe),
            ],
            links: vec![
                MapLink::new("A", "R", LinkKind::Road),
                MapLink::new("R", "B", LinkKind::Road),
                MapLink::new("A", "Y1", LinkKind::Road),
                MapLink::new("Y1", "Y2", LinkKind::Road),
                MapLink::new("Y2", "B", LinkKind::Road),
                MapLink::new("B", "X", LinkKind::Portal),
            ],
        }
    }

    fn names(route: &Route) -> Vec<&str> {
        route.steps.iter().map(|s| s.zone_id.as_str()).collect()
    }

    #[test]
    fn shortest_unless_avoided() {
        let data = sample();
        let direct = route(&data, "A", "B", Avoid::Nothing).unwrap().unwrap();
        assert_eq!(names(&direct), vec!["A", "R", "B"]);
        assert_eq!((direct.jumps, direct.red_zones), (2, 1));
        assert_eq!(direct.steps[0].via, None);
        assert_eq!(direct.steps[1].via, Some(LinkKind::Road));

        let safe = route(&data, "A", "B", Avoid::Lethal).unwrap().unwrap();
        assert_eq!(names(&safe), vec!["A", "Y1", "Y2", "B"]);
        assert_eq!(safe.red_zones, 0);

        // Black only: the red zone stays acceptable.
        assert_eq!(
            names(&route(&data, "A", "B", Avoid::Black).unwrap().unwrap()),
            vec!["A", "R", "B"]
        );
    }

    #[test]
    fn crosses_danger_when_there_is_no_other_way() {
        let data = sample();
        let r = route(&data, "A", "X", Avoid::Lethal).unwrap().unwrap();
        assert_eq!(names(&r), vec!["A", "Y1", "Y2", "B", "X"]);
        assert_eq!(r.black_zones, 1, "the destination itself counts");
        assert_eq!(r.steps[4].via, Some(LinkKind::Portal));
        assert!(route(&data, "A", "LONE", Avoid::Nothing).unwrap().is_none());
        assert!(route(&data, "A", "NOPE", Avoid::Nothing).is_err());
        let same = route(&data, "A", "A", Avoid::Nothing).unwrap().unwrap();
        assert_eq!(same.jumps, 0);
    }

    #[test]
    fn classifies_archetypes_and_validates_favorites() {
        assert_eq!(ZonePvp::from_archetype("CITY-GREEN-01"), Some(ZonePvp::City));
        assert_eq!(ZonePvp::from_archetype("GREEN"), Some(ZonePvp::Safe));
        assert_eq!(ZonePvp::from_archetype("BLACK"), Some(ZonePvp::Black));
        assert_eq!(ZonePvp::from_archetype("TUNNEL"), None);
        assert_eq!(MapLink::new("B", "A", LinkKind::Road), MapLink::new("A", "B", LinkKind::Road));

        let ok =
            FavoriteInput { zone_id: " 0342 ".into(), note: " farm ".into() }.validated().unwrap();
        assert_eq!((ok.zone_id.as_str(), ok.note.as_str()), ("0342", "farm"));
        assert!(FavoriteInput { zone_id: "../x".into(), note: String::new() }.validated().is_err());
        assert!(
            FavoriteInput { zone_id: "1".into(), note: "x".repeat(NOTE_MAX + 1) }
                .validated()
                .is_err()
        );
    }
}
