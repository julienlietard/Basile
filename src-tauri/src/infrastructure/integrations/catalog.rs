//! Item catalogue adapter: `formatted/items.json` (names) and `items.json` (slots, item power)
//! from the community ao-data/ao-bin-dumps repository. Downloaded on the user's request, never
//! bundled (the repository has no licence; kept by the owner's decision, see DATA_SOURCES.md).

use std::{collections::HashMap, fmt, marker::PhantomData, time::Duration};

use reqwest::Client;
use serde::{
    Deserialize, Deserializer,
    de::{MapAccess, SeqAccess, Visitor, value::MapAccessDeserializer},
};

use super::http::{self, Throttle};
use crate::{
    application::ports::CatalogSource,
    domain::item::{CatalogData, CatalogItem, EquipmentSlot, ItemId, WorldZone},
    error::{AppError, AppResult},
};

pub const CATALOG_SOURCE_ID: &str = "ao_bin_dumps";
pub const CATALOG_URL: &str =
    "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.json";
pub const EQUIPMENT_URL: &str =
    "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/items.json";
const TIMEOUT: Duration = Duration::from_secs(180);
/// The files are about 24 MB and 18 MB; anything far larger is rejected.
const MAX_BODY: usize = 96 * 1024 * 1024;

pub struct CatalogDownloader {
    client: Client,
    throttle: Throttle,
    url: String,
    equipment_url: String,
}

impl CatalogDownloader {
    pub fn new(user_agent: &str) -> AppResult<Self> {
        Ok(Self {
            client: http::build_client(user_agent, TIMEOUT)?,
            throttle: Throttle::new(Duration::from_secs(1)),
            url: CATALOG_URL.to_owned(),
            equipment_url: EQUIPMENT_URL.to_owned(),
        })
    }
}

impl CatalogSource for CatalogDownloader {
    fn source_id(&self) -> &'static str {
        CATALOG_SOURCE_ID
    }

    fn source_url(&self) -> &str {
        &self.url
    }

    async fn fetch(&self) -> AppResult<CatalogData> {
        let response = http::get(&self.client, &self.throttle, &self.url, &[]).await?;
        let mut items = parse_catalog(&http::read_bytes(response, MAX_BODY).await?)?;
        let response = http::get(&self.client, &self.throttle, &self.equipment_url, &[]).await?;
        let equipment = parse_equipment(&http::read_bytes(response, MAX_BODY).await?)?;
        apply_equipment(&mut items, &equipment);
        let response = http::get(&self.client, &self.throttle, WORLD_URL, &[]).await?;
        let zones = parse_zones(&http::read_bytes(response, MAX_BODY).await?)?;
        Ok(CatalogData { items, zones })
    }
}

/// Area names: `formatted/world.json`, a list of `{ Index, UniqueName }` (about 90 KB).
pub const WORLD_URL: &str =
    "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/world.json";

#[derive(Deserialize)]
struct RawZone {
    #[serde(rename = "Index")]
    index: String,
    #[serde(rename = "UniqueName")]
    name: String,
}

pub fn parse_zones(body: &[u8]) -> AppResult<Vec<WorldZone>> {
    let raw: Vec<RawZone> = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected world payload: {e}")))?;
    let zones: Vec<WorldZone> = raw
        .into_iter()
        .filter(|z| !z.index.trim().is_empty() && !z.name.trim().is_empty())
        .map(|z| WorldZone { zone_id: z.index.trim().to_owned(), name: z.name.trim().to_owned() })
        .collect();
    if zones.is_empty() {
        return Err(AppError::Provider("world list contains no area".into()));
    }
    Ok(zones)
}

#[derive(Deserialize)]
struct RawItem {
    #[serde(rename = "UniqueName")]
    unique_name: String,
    #[serde(rename = "LocalizedNames", default)]
    localized_names: Option<HashMap<String, String>>,
    #[serde(rename = "Index", default)]
    index: Option<String>,
}

fn name(names: &HashMap<String, String>, locale: &str) -> Option<String> {
    names.get(locale).map(|n| n.trim()).filter(|n| !n.is_empty()).map(str::to_owned)
}

/// Keeps items with a valid identifier and at least one FR or EN name; first occurrence wins.
pub fn parse_catalog(body: &[u8]) -> AppResult<Vec<CatalogItem>> {
    let raw: Vec<RawItem> = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected catalogue payload: {e}")))?;
    let mut seen = std::collections::HashSet::new();
    let mut items = Vec::with_capacity(raw.len());
    for entry in raw {
        let Some(names) = entry.localized_names else { continue };
        let Ok(id) = ItemId::parse(&entry.unique_name) else { continue };
        let (name_en, name_fr) = (name(&names, "EN-US"), name(&names, "FR-FR"));
        if (name_en.is_none() && name_fr.is_none()) || !seen.insert(id.full.clone()) {
            continue;
        }
        items.push(CatalogItem {
            item_id: id.full,
            base_id: id.base,
            tier: id.tier,
            enchantment: id.enchantment,
            name_en,
            name_fr,
            slot: None,
            two_handed: false,
            item_power: None,
            game_index: entry.index.as_deref().and_then(|i| i.trim().parse().ok()),
        });
    }
    if items.is_empty() {
        return Err(AppError::Provider("catalogue contains no usable item".into()));
    }
    Ok(items)
}

/// Equipment facts for one base item (`@uniquename` without enchantment).
#[derive(Debug, Clone, PartialEq)]
pub struct EquipmentInfo {
    pub slot: EquipmentSlot,
    pub two_handed: bool,
    /// Item power by enchantment level 0–4.
    pub item_power: [Option<i64>; 5],
}

/// Shop categories that hold equipment a player can put in a build. Vanity items and the like
/// share slot types with real gear and are left out.
const BUILD_CATEGORIES: [&str; 10] = [
    "weapons",
    "offhands",
    "head",
    "armors",
    "shoes",
    "capes",
    "bags",
    "mounts",
    "consumables",
    "gathering",
];

/// The game data is converted from XML: a list with one element is a single object.
fn one_or_many<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    struct OneOrMany<T>(PhantomData<T>);
    impl<'de, T: Deserialize<'de>> Visitor<'de> for OneOrMany<T> {
        type Value = Vec<T>;
        fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
            f.write_str("an object or a list of objects")
        }
        fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Vec<T>, A::Error> {
            let mut out = Vec::new();
            while let Some(value) = seq.next_element()? {
                out.push(value);
            }
            Ok(out)
        }
        fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<Vec<T>, M::Error> {
            Ok(vec![T::deserialize(MapAccessDeserializer::new(map))?])
        }
    }
    deserializer.deserialize_any(OneOrMany(PhantomData))
}

#[derive(Deserialize)]
struct RawGameItems {
    items: RawGameItemGroups,
}

#[derive(Deserialize)]
struct RawGameItemGroups {
    #[serde(default, deserialize_with = "one_or_many")]
    equipmentitem: Vec<RawGameItem>,
    #[serde(default, deserialize_with = "one_or_many")]
    weapon: Vec<RawGameItem>,
    #[serde(default, deserialize_with = "one_or_many")]
    transformationweapon: Vec<RawGameItem>,
    #[serde(default, deserialize_with = "one_or_many")]
    mount: Vec<RawGameItem>,
    #[serde(default, deserialize_with = "one_or_many")]
    consumableitem: Vec<RawGameItem>,
}

#[derive(Deserialize)]
struct RawGameItem {
    #[serde(rename = "@uniquename")]
    unique_name: String,
    #[serde(rename = "@slottype")]
    slot_type: Option<String>,
    #[serde(rename = "@shopcategory")]
    shop_category: Option<String>,
    #[serde(rename = "@twohanded")]
    two_handed: Option<String>,
    #[serde(rename = "@itempower")]
    item_power: Option<String>,
    enchantments: Option<RawEnchantments>,
}

#[derive(Deserialize)]
struct RawEnchantments {
    #[serde(default, deserialize_with = "one_or_many")]
    enchantment: Vec<RawEnchantment>,
}

#[derive(Deserialize)]
struct RawEnchantment {
    #[serde(rename = "@enchantmentlevel")]
    level: String,
    #[serde(rename = "@itempower")]
    item_power: Option<String>,
}

fn positive(raw: Option<&str>) -> Option<i64> {
    raw.and_then(|v| v.trim().parse::<i64>().ok()).filter(|v| *v > 0)
}

/// Reads slot, two-handedness and item power from the raw game item dump.
pub fn parse_equipment(body: &[u8]) -> AppResult<HashMap<String, EquipmentInfo>> {
    let raw: RawGameItems = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected item data payload: {e}")))?;
    let groups = raw.items;
    let mut out = HashMap::new();
    for item in groups
        .equipmentitem
        .into_iter()
        .chain(groups.weapon)
        .chain(groups.transformationweapon)
        .chain(groups.mount)
        .chain(groups.consumableitem)
    {
        let Some(slot) = item.slot_type.as_deref().and_then(EquipmentSlot::from_game) else {
            continue;
        };
        if !item.shop_category.as_deref().is_some_and(|c| BUILD_CATEGORIES.contains(&c)) {
            continue;
        }
        let mut item_power = [None; 5];
        item_power[0] = positive(item.item_power.as_deref());
        for e in item.enchantments.map(|e| e.enchantment).unwrap_or_default() {
            if let Ok(level @ 1..=4) = e.level.trim().parse::<usize>() {
                item_power[level] = positive(e.item_power.as_deref());
            }
        }
        out.entry(item.unique_name).or_insert(EquipmentInfo {
            slot,
            two_handed: item.two_handed.as_deref() == Some("true"),
            item_power,
        });
    }
    if out.is_empty() {
        return Err(AppError::Provider("item data contains no equipment".into()));
    }
    Ok(out)
}

/// Annotates catalogue entries (every enchantment level) with their equipment facts.
pub fn apply_equipment(items: &mut [CatalogItem], equipment: &HashMap<String, EquipmentInfo>) {
    for item in items {
        if let Some(info) = equipment.get(&item.base_id) {
            item.slot = Some(info.slot);
            item.two_handed = info.two_handed;
            item.item_power = info.item_power[usize::from(item.enchantment.min(4))];
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FIXTURE: &[u8] = include_bytes!("../../../fixtures/catalog_items.json");
    const EQUIPMENT: &[u8] = include_bytes!("../../../fixtures/catalog_equipment.json");

    #[test]
    fn equipment_data_sets_slots_and_item_power() {
        let mut items = parse_catalog(FIXTURE).unwrap();
        let equipment = parse_equipment(EQUIPMENT).unwrap();
        assert!(!equipment.contains_key("UNIQUE_OFF_VANITY_WEDDING_DRESS"), "vanity excluded");
        assert!(!equipment.contains_key("T3_FIBER"));
        apply_equipment(&mut items, &equipment);

        let find = |id: &str| items.iter().find(|i| i.item_id == id).unwrap();
        let bow = find("T8_2H_BOW@3");
        assert_eq!(
            (bow.slot, bow.two_handed, bow.item_power),
            (Some(EquipmentSlot::MainHand), true, Some(1400))
        );
        let sword = find("T4_MAIN_SWORD@1");
        assert_eq!(
            (sword.slot, sword.two_handed, sword.item_power),
            (Some(EquipmentSlot::MainHand), false, Some(800))
        );
        // A single object (not a list) in the XML-converted data is accepted.
        assert_eq!(find("T4_MOUNT_HORSE").slot, Some(EquipmentSlot::Mount));
        let stew = find("T4_MEAL_STEW");
        assert_eq!((stew.slot, stew.item_power), (Some(EquipmentSlot::Food), None));
        assert_eq!(find("T4_POTION_HEAL").slot, Some(EquipmentSlot::Potion));
        assert_eq!(find("T3_FIBER").slot, None);
        assert_eq!(find("UNIQUE_OFF_VANITY_WEDDING_DRESS").slot, None);
    }

    #[test]
    fn malformed_equipment_data_is_an_error() {
        assert!(parse_equipment(b"{}").is_err());
        assert!(parse_equipment(br#"{"items":{"weapon":[]}}"#).is_err());
    }

    #[test]
    fn parses_fixture_and_skips_unnamed_items() {
        let items = parse_catalog(FIXTURE).unwrap();
        let ids: Vec<&str> = items.iter().map(|i| i.item_id.as_str()).collect();
        assert!(ids.contains(&"T4_BAG@1"));
        assert!(!ids.contains(&"QUESTITEM_TUTORIAL_HERETIC_PLANS"));

        let bag = items.iter().find(|i| i.item_id == "T4_BAG@1").unwrap();
        assert_eq!(bag.base_id, "T4_BAG");
        assert_eq!((bag.tier, bag.enchantment), (Some(4), 1));
        assert_eq!(bag.name_fr.as_deref(), Some("Sac de l'adepte"));
        assert_eq!(bag.name_en.as_deref(), Some("Adept's Bag"));
    }

    #[test]
    fn empty_or_invalid_catalogue_is_an_error() {
        assert!(parse_catalog(b"[]").is_err());
        assert!(parse_catalog(b"{}").is_err());
    }

    /// Manual check against GitHub (downloads ~42 MB): `cargo test live_ -- --ignored`.
    #[tokio::test]
    #[ignore = "calls the Internet"]
    async fn live_catalog_download() {
        let source = CatalogDownloader::new("Basile-dev-check").unwrap();
        let started = std::time::Instant::now();
        let data = source.fetch().await.unwrap();
        let items = &data.items;
        let equipped = items.iter().filter(|i| i.slot.is_some()).count();
        let indexed = items.iter().filter(|i| i.game_index.is_some()).count();
        println!(
            "{} items ({equipped} equipment, {indexed} numbered), {} areas in {:?}",
            items.len(),
            data.zones.len(),
            started.elapsed()
        );
        assert!(items.len() > 10_000);
        assert!(equipped > 3_000);
        assert!(indexed > 10_000);
        assert!(data.zones.iter().any(|z| z.zone_id == "3007"));
    }
}
