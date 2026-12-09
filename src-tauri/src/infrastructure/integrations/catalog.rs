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
    domain::{
        crafting::{Ingredient, Recipe},
        item::{CatalogData, CatalogItem, EquipmentSlot, ItemId, WorldZone},
    },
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
        let game_items = http::read_bytes(response, MAX_BODY).await?;
        let equipment = parse_equipment(&game_items)?;
        let recipes = parse_recipes(&game_items)?;
        apply_equipment(&mut items, &equipment);
        let response = http::get(&self.client, &self.throttle, WORLD_URL, &[]).await?;
        let zones = parse_zones(&http::read_bytes(response, MAX_BODY).await?)?;
        Ok(CatalogData { items, zones, recipes })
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

/// Catalogue id of a game item: the name, plus `@level` when enchanted.
fn catalog_id(name: &str, level: i64) -> String {
    if level > 0 { format!("{name}@{level}") } else { name.to_owned() }
}

/// A numeric attribute (`"@count": "16"`), whole or decimal.
fn attr(node: &serde_json::Value, key: &str) -> Option<i64> {
    let raw = node.get(key)?.as_str()?.trim();
    raw.parse::<i64>().ok().or_else(|| raw.parse::<f64>().ok().map(|v| v.round() as i64))
}

/// A field that the XML-to-JSON dump writes as one object or as a list of them.
fn nodes(node: Option<&serde_json::Value>) -> Vec<&serde_json::Value> {
    match node {
        Some(serde_json::Value::Array(list)) => list.iter().collect(),
        Some(value @ serde_json::Value::Object(_)) => vec![value],
        _ => Vec::new(),
    }
}

/// One recipe, unless it asks for something other than items (a currency, a faction standing):
/// those are shop exchanges, not crafting.
fn recipe_from(
    requirements: &serde_json::Value,
    item_id: &str,
    values: &HashMap<String, i64>,
) -> Option<Recipe> {
    let special = ["currency", "@gold", "playerfactionstanding", "standing"];
    if special.iter().any(|key| requirements.get(key).is_some()) {
        return None;
    }
    let mut ingredients = Vec::new();
    for resource in nodes(requirements.get("craftresource")) {
        let name = resource.get("@uniquename")?.as_str()?;
        let count = attr(resource, "@count").filter(|c| *c > 0)?;
        ingredients.push(Ingredient {
            item_id: catalog_id(name, attr(resource, "@enchantmentlevel").unwrap_or(0)),
            count,
            returnable: attr(resource, "@maxreturnamount") != Some(0),
        });
    }
    if ingredients.is_empty() {
        return None;
    }
    let item_value = ingredients
        .iter()
        .map(|i| values.get(&i.item_id).map(|v| v * i.count))
        .sum::<Option<i64>>();
    Some(Recipe {
        item_id: item_id.to_owned(),
        variant: 0,
        amount: attr(requirements, "@amountcrafted").unwrap_or(1).max(1),
        silver: attr(requirements, "@silver").unwrap_or(0).max(0),
        focus: attr(requirements, "@craftingfocus").filter(|f| *f > 0),
        item_value,
        ingredients,
    })
}

/// Every crafting and refining recipe of the raw game item dump (`items.json`), enchanted
/// variants included, alternatives numbered per item; identical alternatives are merged.
pub fn parse_recipes(body: &[u8]) -> AppResult<Vec<Recipe>> {
    let raw: serde_json::Value = serde_json::from_slice(body)
        .map_err(|e| AppError::Provider(format!("unexpected item data payload: {e}")))?;
    let groups = raw
        .get("items")
        .and_then(serde_json::Value::as_object)
        .ok_or_else(|| AppError::Provider("item data has no items".into()))?;
    let items: Vec<&serde_json::Value> = groups
        .iter()
        .filter(|(key, _)| !key.starts_with('@'))
        .flat_map(|(_, group)| nodes(Some(group)))
        .collect();

    let mut values = HashMap::new();
    for item in &items {
        let Some(name) = item.get("@uniquename").and_then(serde_json::Value::as_str) else {
            continue;
        };
        if let Some(value) = attr(item, "@itemvalue").filter(|v| *v > 0) {
            values.insert(catalog_id(name, attr(item, "@enchantmentlevel").unwrap_or(0)), value);
        }
    }

    let mut recipes: Vec<Recipe> = Vec::new();
    let mut push = |recipe: Recipe| {
        let same_item = recipes.iter().filter(|r| r.item_id == recipe.item_id);
        if same_item.clone().any(|r| r.ingredients == recipe.ingredients) {
            return;
        }
        let variant = same_item.count() as u32;
        recipes.push(Recipe { variant, ..recipe });
    };
    for item in &items {
        let Some(name) = item.get("@uniquename").and_then(serde_json::Value::as_str) else {
            continue;
        };
        let id = catalog_id(name, attr(item, "@enchantmentlevel").unwrap_or(0));
        for requirements in nodes(item.get("craftingrequirements")) {
            if let Some(recipe) = recipe_from(requirements, &id, &values) {
                push(recipe);
            }
        }
        let enchantments = item.get("enchantments").and_then(|e| e.get("enchantment"));
        for enchantment in nodes(enchantments) {
            let Some(level) = attr(enchantment, "@enchantmentlevel").filter(|l| *l > 0) else {
                continue;
            };
            let id = catalog_id(name, level);
            for requirements in nodes(enchantment.get("craftingrequirements")) {
                if let Some(recipe) = recipe_from(requirements, &id, &values) {
                    push(recipe);
                }
            }
        }
    }
    if recipes.is_empty() {
        return Err(AppError::Provider("item data contains no recipe".into()));
    }
    Ok(recipes)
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
    fn recipes_are_read_as_the_game_lists_them() {
        let recipes =
            parse_recipes(include_bytes!("../../../fixtures/catalog_recipes.json")).unwrap();
        let of = |id: &str| recipes.iter().filter(|r| r.item_id == id).collect::<Vec<_>>();

        // Refining, with its alternative using a faction token.
        let planks = of("T4_PLANKS");
        assert_eq!(planks.len(), 2);
        assert_eq!((planks[0].variant, planks[1].variant), (0, 1));
        assert_eq!(planks[0].ingredients[0].count, 2);
        assert_eq!(planks[0].item_value, Some(2 * 8 + 8));
        assert_eq!(planks[1].item_value, None, "the token has no item value");
        // Enchanted refined resource: its own id, enchanted raw resource, flat lower planks.
        let enchanted = of("T4_PLANKS_LEVEL1@1");
        assert_eq!(enchanted[0].ingredients[0].item_id, "T4_WOOD_LEVEL1@1");
        assert_eq!(enchanted[0].ingredients[1].item_id, "T3_PLANKS");
        // Equipment and its enchanted recipe.
        assert_eq!(of("T4_BAG")[0].focus, Some(858));
        assert_eq!(of("T4_BAG@1")[0].ingredients[1].item_id, "T4_LEATHER_LEVEL1@1");
        // Artefact never returned; the duplicate "swap" recipe merged.
        let crossbow = of("T4_2H_CROSSBOWLARGE_MORGANA");
        assert_eq!(crossbow.len(), 1);
        assert!(!crossbow[0].ingredients[1].returnable);
        assert!(crossbow[0].ingredients[0].returnable);
        // Several items per craft; exchanges against a currency are not recipes.
        assert_eq!(of("T4_POTION_HEAL")[0].amount, 5);
        assert!(of("T4_MAIN_SWORD_KEEPER").is_empty());
        assert!(parse_recipes(br#"{"items":{}}"#).is_err());
    }

    /// Development check on a downloaded `items.json`: `BASILE_ITEMS_JSON=<file> cargo test
    /// real_recipes -- --ignored --nocapture`.
    #[test]
    #[ignore = "needs a downloaded game item dump"]
    fn real_recipes() {
        let path = std::env::var("BASILE_ITEMS_JSON").expect("BASILE_ITEMS_JSON");
        let recipes = parse_recipes(&std::fs::read(path).unwrap()).unwrap();
        let items: std::collections::HashSet<_> = recipes.iter().map(|r| &r.item_id).collect();
        println!("{} recipes for {} items", recipes.len(), items.len());
        for id in ["T4_PLANKS", "T6_PLANKS_LEVEL2@2", "T6_2H_CROSSBOW@1", "T4_POTION_HEAL"] {
            for r in recipes.iter().filter(|r| r.item_id == id) {
                println!(
                    "{id} #{} x{} focus {:?} value {:?}: {:?}",
                    r.variant,
                    r.amount,
                    r.focus,
                    r.item_value,
                    r.ingredients
                        .iter()
                        .map(|i| format!(
                            "{}x{}{}",
                            i.count,
                            i.item_id,
                            if i.returnable { "" } else { " (no return)" }
                        ))
                        .collect::<Vec<_>>()
                );
            }
        }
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
