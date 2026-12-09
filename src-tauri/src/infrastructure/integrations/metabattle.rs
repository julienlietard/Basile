//! MetaBattle Albion wiki (community): build guides read through the public MediaWiki API.
//! Only the structured part of each guide is kept (activities, roles, equipment, spells), never
//! its prose: Basile links to the guide for the explanations.

use std::{collections::HashMap, time::Duration};

use reqwest::Client;
use serde::Deserialize;

use super::http::{self, Throttle};
use crate::{
    application::ports::GuideSource,
    domain::{
        item::EquipmentSlot,
        meta::{GuideItemRef, GuideKind, GuideSlot, MetaGuide},
    },
    error::{AppError, AppResult},
};

pub const METABATTLE_SOURCE_ID: &str = "metabattle";
const API: &str = "https://metabattle.com/albion/api.php";
const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_BODY: usize = 8 * 1024 * 1024;
const MIN_INTERVAL: Duration = Duration::from_secs(1);
/// 50 guides per request: about 110 guides today, the loop stops well before this.
const MAX_REQUESTS: usize = 12;

pub struct MetabattleClient {
    client: Client,
    throttle: Throttle,
    api: String,
}

impl MetabattleClient {
    pub fn new(user_agent: &str) -> AppResult<Self> {
        Ok(Self {
            client: http::build_client(user_agent, TIMEOUT)?,
            throttle: Throttle::new(MIN_INTERVAL),
            api: API.to_owned(),
        })
    }

    #[cfg(test)]
    pub fn for_test(base: &str) -> Self {
        Self {
            client: http::build_client("Basile-test", Duration::from_secs(5)).unwrap(),
            throttle: Throttle::new(Duration::from_millis(1)),
            api: format!("{base}/albion/api.php"),
        }
    }

    /// Every page using the build template, with its wikitext, categories and address.
    pub async fn fetch_all(&self) -> AppResult<Vec<MetaGuide>> {
        let mut guides = Vec::new();
        let mut next: Vec<(String, String)> = Vec::new();
        for _ in 0..MAX_REQUESTS {
            let mut query: Vec<(&str, String)> = vec![
                ("action", "query".into()),
                ("format", "json".into()),
                ("formatversion", "2".into()),
                ("generator", "embeddedin".into()),
                ("geititle", "Template:Build".into()),
                ("geinamespace", "0".into()),
                ("geilimit", "50".into()),
                ("prop", "revisions|categories|info".into()),
                ("rvprop", "content|timestamp".into()),
                ("rvslots", "main".into()),
                ("cllimit", "max".into()),
                ("inprop", "url".into()),
            ];
            for (key, value) in &next {
                query.push((key.as_str(), value.clone()));
            }
            let response = http::get(&self.client, &self.throttle, &self.api, &query).await?;
            let page = parse_response(&http::read_bytes(response, MAX_BODY).await?)?;
            guides.extend(page.guides);
            match page.next {
                Some(params) => next = params,
                None => return Ok(guides),
            }
        }
        Err(AppError::Provider("too many guide pages".into()))
    }
}

impl GuideSource for MetabattleClient {
    fn source_id(&self) -> &'static str {
        METABATTLE_SOURCE_ID
    }

    async fn guides(&self) -> AppResult<Vec<MetaGuide>> {
        self.fetch_all().await
    }
}

#[derive(Deserialize)]
struct RawResponse {
    #[serde(default, rename = "continue")]
    next: Option<HashMap<String, serde_json::Value>>,
    #[serde(default)]
    query: Option<RawQuery>,
}

#[derive(Deserialize)]
struct RawQuery {
    #[serde(default)]
    pages: Vec<RawPage>,
}

#[derive(Deserialize)]
struct RawPage {
    pageid: i64,
    title: String,
    #[serde(default)]
    fullurl: Option<String>,
    #[serde(default)]
    categories: Vec<RawCategory>,
    #[serde(default)]
    revisions: Vec<RawRevision>,
}

#[derive(Deserialize)]
struct RawCategory {
    title: String,
}

#[derive(Deserialize)]
struct RawRevision {
    timestamp: String,
    #[serde(default)]
    slots: Option<RawSlots>,
    /// Legacy layout, without `rvslots`.
    #[serde(default)]
    content: Option<String>,
}

#[derive(Deserialize)]
struct RawSlots {
    main: RawContent,
}

#[derive(Deserialize)]
struct RawContent {
    #[serde(default)]
    content: Option<String>,
}

pub struct GuidePage {
    pub guides: Vec<MetaGuide>,
    /// Parameters of the next request, when there is one.
    pub next: Option<Vec<(String, String)>>,
}

pub fn parse_response(body: &[u8]) -> AppResult<GuidePage> {
    let raw: RawResponse = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected wiki payload: {e}")))?;
    let next = raw.next.map(|params| {
        params
            .into_iter()
            .filter_map(|(k, v)| v.as_str().map(|s| (k, s.to_owned())))
            .collect::<Vec<_>>()
    });
    let guides =
        raw.query.map(|q| q.pages).unwrap_or_default().into_iter().filter_map(guide_from).collect();
    Ok(GuidePage { guides, next: next.filter(|p| !p.is_empty()) })
}

fn guide_from(page: RawPage) -> Option<MetaGuide> {
    let revision = page.revisions.into_iter().next()?;
    let text = revision.slots.and_then(|s| s.main.content).or(revision.content)?;
    let updated_at = chrono::DateTime::parse_from_rfc3339(revision.timestamp.trim())
        .ok()?
        .to_utc()
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    let slots = parse_equipment(&text);
    if !slots.iter().any(|s| s.slot == EquipmentSlot::MainHand) {
        return None;
    }
    let categories: Vec<String> = page
        .categories
        .into_iter()
        .map(|c| c.title.trim_start_matches("Category:").trim().to_owned())
        .collect();
    let activities = activities_of(&categories);
    let roles = roles_of(&categories);
    let kind = kind_of(&page.title, &activities);
    let url =
        page.fullurl.filter(|u| u.starts_with("https://metabattle.com/")).unwrap_or_else(|| {
            format!("https://metabattle.com/albion/{}", page.title.replace(' ', "_"))
        });
    Some(MetaGuide {
        page_id: page.pageid,
        title: page.title,
        url,
        kind,
        activities,
        roles,
        slots,
        updated_at,
    })
}

fn activities_of(categories: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for category in categories {
        let key = match category.as_str() {
            "Open World builds" => "open_world",
            "Dungeon builds" | "Solo Dungeon builds" | "Group Dungeon builds" => "dungeon",
            "Corrupt Dungeon builds" => "corrupted",
            "Mist builds" | "Solo Mist builds" => "mists",
            "Depth builds" => "depths",
            c if c.starts_with("Hellgate") => "hellgate",
            "ZvZ builds" => "zvz",
            "Ganking builds" => "ganking",
            "Gathering builds" => "gathering",
            c if c.starts_with("Crystal") => "crystal",
            _ => continue,
        };
        if !out.iter().any(|k| k == key) {
            out.push(key.to_owned());
        }
    }
    out
}

fn roles_of(categories: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for category in categories {
        let key = match category.as_str() {
            "Tank builds" => "tank",
            "Healer builds" => "healer",
            "Support builds" => "support",
            "Melee DPS builds" => "melee",
            "Range DPS builds" => "ranged",
            _ => continue,
        };
        if !out.iter().any(|k| k == key) {
            out.push(key.to_owned());
        }
    }
    out
}

/// The title says it ("… PvE Build"); otherwise gathering is PvE and the rest PvP.
fn kind_of(title: &str, activities: &[String]) -> GuideKind {
    let upper = title.to_uppercase();
    if upper.contains("PVE") {
        GuideKind::Pve
    } else if upper.contains("PVP") {
        GuideKind::Pvp
    } else if activities.iter().any(|a| a == "gathering") {
        GuideKind::Pve
    } else {
        GuideKind::Pvp
    }
}

/// Parameters of the first `{{name …}}` template: `key = value`, keys lower-cased.
/// Nested templates and links are kept whole inside values.
pub fn template_params(text: &str, name: &str) -> Option<Vec<(String, String)>> {
    let open = format!("{{{{{name}");
    let mut from = 0;
    let start = loop {
        let at = text[from..].find(&open)? + from;
        let after = text[at + open.len()..].chars().next();
        if matches!(after, Some('|' | '\n' | '\r' | ' ' | '}')) {
            break at + open.len();
        }
        from = at + open.len();
    };
    let bytes = text.as_bytes();
    let mut depth = 1usize;
    let mut i = start;
    let mut parts: Vec<String> = Vec::new();
    let mut current = String::new();
    while i < bytes.len() {
        if text[i..].starts_with("{{") || text[i..].starts_with("[[") {
            depth += 1;
            current.push_str(&text[i..i + 2]);
            i += 2;
            continue;
        }
        if text[i..].starts_with("}}") || text[i..].starts_with("]]") {
            depth -= 1;
            if depth == 0 {
                parts.push(current);
                break;
            }
            current.push_str(&text[i..i + 2]);
            i += 2;
            continue;
        }
        let c = text[i..].chars().next()?;
        if c == '|' && depth == 1 {
            parts.push(std::mem::take(&mut current));
        } else {
            current.push(c);
        }
        i += c.len_utf8();
    }
    Some(
        parts
            .into_iter()
            .filter_map(|part| {
                let (key, value) = part.split_once('=')?;
                Some((key.trim().to_lowercase(), value.trim().to_owned()))
            })
            .collect(),
    )
}

/// `{{Item|Elder's Muisak|45}}` → `Elder's Muisak`; `[[Page|Label]]` → `Label`.
fn plain(value: &str) -> String {
    let v = value.trim();
    if let Some(inner) = v.strip_prefix("{{").and_then(|r| r.strip_suffix("}}")) {
        let mut parts = inner.split('|');
        let _template = parts.next();
        return parts.next().unwrap_or("").trim().to_owned();
    }
    if let Some(inner) = v.strip_prefix("[[").and_then(|r| r.strip_suffix("]]")) {
        return inner.rsplit('|').next().unwrap_or("").trim().to_owned();
    }
    v.to_owned()
}

fn list(value: &str) -> Vec<String> {
    value.split(',').map(plain).filter(|s| !s.is_empty() && s.len() <= 80).collect()
}

fn item_ref(name: String) -> GuideItemRef {
    GuideItemRef { name, item_id: None, item: None }
}

const SLOT_KEYS: [(&str, EquipmentSlot); 8] = [
    ("main hand weapon", EquipmentSlot::MainHand),
    ("off hand weapon", EquipmentSlot::OffHand),
    ("head", EquipmentSlot::Head),
    ("armor", EquipmentSlot::Armor),
    ("shoes", EquipmentSlot::Shoes),
    ("cape", EquipmentSlot::Cape),
    ("potion", EquipmentSlot::Potion),
    ("food", EquipmentSlot::Food),
];

/// The `{{Build equipment}}` block. Misspelt keys ("cape alterantives") still count.
pub fn parse_equipment(text: &str) -> Vec<GuideSlot> {
    let Some(params) = template_params(text, "Build equipment") else {
        return Vec::new();
    };
    let mut slots = Vec::new();
    for (prefix, slot) in SLOT_KEYS {
        let Some(name) = params.iter().find(|(k, _)| k == prefix).map(|(_, v)| plain(v)) else {
            continue;
        };
        if name.is_empty() || name.len() > 80 {
            continue;
        }
        let rest = |want: &str| -> Vec<String> {
            params
                .iter()
                .filter(|(k, _)| {
                    k.strip_prefix(prefix)
                        .map(|tail| tail.trim().starts_with(want))
                        .unwrap_or(false)
                })
                .flat_map(|(_, v)| list(v))
                .collect()
        };
        slots.push(GuideSlot {
            slot,
            item: item_ref(name),
            alternatives: rest("alt").into_iter().map(item_ref).collect(),
            skills: rest("skill"),
        });
    }
    slots
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::infrastructure::integrations::http::test_server;

    const PAGE_1: &[u8] = include_bytes!("../../../fixtures/metabattle_page1.json");
    const PAGE_2: &[u8] = include_bytes!("../../../fixtures/metabattle_page2.json");

    #[test]
    fn reads_the_equipment_block() {
        let text = "{{Build\n| mode = Open World\n}}\n{{Build equipment\n\
            | main hand weapon = Elder's Arcane Staff\n\
            | main hand weapon skills = Chain Missile, Enigma Blade\n\
            | off hand weapon = {{Item|Elder's Muisak|45}}\n\
            | cape = Elder's Thetford Cape\n| cape alterantives = Elder's Lymhurst Cape, Elder's Cape\n\
            | potion = Major Healing Potion\n}}\n==Usage==";
        let slots = parse_equipment(text);
        assert_eq!(slots.len(), 4);
        assert_eq!(slots[0].slot, EquipmentSlot::MainHand);
        assert_eq!(slots[0].item.name, "Elder's Arcane Staff");
        assert_eq!(slots[0].skills, vec!["Chain Missile", "Enigma Blade"]);
        assert_eq!(slots[1].item.name, "Elder's Muisak");
        assert_eq!(slots[2].alternatives.len(), 2, "misspelt key still read");
        assert!(slots[2].skills.is_empty());
        assert!(parse_equipment("{{Build\n| mode = x\n}}").is_empty());
    }

    #[test]
    fn parses_pages_with_categories() {
        let page = parse_response(PAGE_1).unwrap();
        assert_eq!(page.guides.len(), 2, "a page without equipment is skipped");
        let g = &page.guides[0];
        assert_eq!(g.page_id, 7683);
        assert_eq!(g.kind, GuideKind::Pve);
        assert_eq!(g.activities, vec!["dungeon"]);
        assert_eq!(g.roles, vec!["melee"]);
        assert_eq!(g.updated_at, "2025-07-14T10:00:00Z");
        assert_eq!(g.url, "https://metabattle.com/albion/Battleaxe_Dungeon_PvE_Build");
        assert_eq!(page.guides[1].kind, GuideKind::Pvp);
        assert_eq!(page.guides[1].activities, vec!["mists", "open_world"]);
        let next = page.next.unwrap();
        assert!(next.contains(&("geicontinue".to_owned(), "0|7710".to_owned())));
        assert!(parse_response(PAGE_2).unwrap().next.is_none());
    }

    /// `cargo test live_metabattle -- --ignored --nocapture`
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_metabattle() {
        let client = MetabattleClient::new("Basile-dev-check").unwrap();
        let guides = client.fetch_all().await.unwrap();
        let pve = guides.iter().filter(|g| g.kind == GuideKind::Pve).count();
        println!("{} guides, {pve} PvE", guides.len());
        for g in guides.iter().take(3) {
            println!("{} {:?} {:?} {} slots", g.title, g.activities, g.roles, g.slots.len());
        }
        assert!(guides.len() > 50);
    }

    #[tokio::test]
    async fn follows_continuation() {
        let (base, server) = test_server::serve(vec![
            test_server::response("200 OK", &[], PAGE_1),
            test_server::response("200 OK", &[], PAGE_2),
        ])
        .await;
        let client = MetabattleClient::for_test(&base);
        let guides = client.fetch_all().await.unwrap();
        assert_eq!(guides.len(), 3);
        let requests = server.await.unwrap();
        assert!(requests[1].contains("geicontinue=0%7C7710"), "{}", requests[1]);
    }
}
