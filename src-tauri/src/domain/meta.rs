//! Meta builds: what players actually wear and win with (official killboard), and the builds
//! community guides recommend (MetaBattle). Statistics, never opinions presented as facts.

use serde::{Deserialize, Serialize};

use super::{
    item::{CatalogItem, EquipmentSlot},
    profile::Region,
};
use crate::error::{AppError, AppResult};

/// Kill statistics older than this are deleted: the meta moves with every patch.
pub const KEEP_DAYS: i64 = 30;
/// Results returned by one query: the interface shows the head of the ranking.
pub const MAX_RESULTS: usize = 120;

/// Size of the attacking group in a kill: "solo" fights read very differently from zergs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SizeBucket {
    Solo,
    Small,
    Medium,
    Large,
}

impl SizeBucket {
    pub const ALL: [Self; 4] = [Self::Solo, Self::Small, Self::Medium, Self::Large];

    /// 1 attacker, 2 to 5, 6 to 20, more than 20.
    pub fn of(participants: i64) -> Self {
        match participants {
            ..=1 => Self::Solo,
            2..=5 => Self::Small,
            6..=20 => Self::Medium,
            _ => Self::Large,
        }
    }

    pub fn key(self) -> &'static str {
        match self {
            Self::Solo => "solo",
            Self::Small => "small",
            Self::Medium => "medium",
            Self::Large => "large",
        }
    }

    pub fn parse(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|b| b.key() == key)
    }
}

/// `T6_HEAD_LEATHER_SET2@1` → `HEAD_LEATHER_SET2`: the item whatever its tier and enchantment.
pub fn base_item(id: &str) -> String {
    let id = id.split('@').next().unwrap_or(id);
    let rest = id
        .strip_prefix('T')
        .and_then(|r| r.split_once('_'))
        .filter(|(digits, _)| !digits.is_empty() && digits.chars().all(|c| c.is_ascii_digit()))
        .map(|(_, rest)| rest);
    rest.unwrap_or(id).to_owned()
}

/// `T6_HEAD_LEATHER_SET2@1` → 6.
pub fn tier_of(id: &str) -> Option<u8> {
    let rest = id.strip_prefix('T')?;
    let (digits, _) = rest.split_once('_')?;
    digits.parse().ok().filter(|t| (1..=8).contains(t))
}

/// What one player wore in a kill (full game ids: tier and enchantment included).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct KillLoadout {
    pub main_hand: Option<String>,
    pub off_hand: Option<String>,
    pub head: Option<String>,
    pub armor: Option<String>,
    pub shoes: Option<String>,
    pub cape: Option<String>,
    pub mount: Option<String>,
    pub potion: Option<String>,
    pub food: Option<String>,
    pub item_power: Option<f64>,
}

impl KillLoadout {
    /// The six worn slots, as base items; `None` without a weapon (nothing to learn from).
    pub fn signature(&self) -> Option<String> {
        let main = self.main_hand.as_deref()?;
        let part = |slot: &Option<String>| slot.as_deref().map(base_item).unwrap_or_default();
        Some(
            [
                base_item(main),
                part(&self.off_hand),
                part(&self.head),
                part(&self.armor),
                part(&self.shoes),
                part(&self.cape),
            ]
            .join("|"),
        )
    }
}

/// One kill from the killboard. Player names and guilds are not kept.
#[derive(Debug, Clone, PartialEq)]
pub struct KillEvent {
    pub event_id: i64,
    pub occurred_at: String,
    pub participants: i64,
    /// Everyone credited with the kill (the killer included).
    pub winners: Vec<KillLoadout>,
    pub victim: KillLoadout,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MetaSort {
    /// Win rate corrected for the number of fights (Wilson lower bound).
    Score,
    Popular,
    WinRate,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MetaGrouping {
    /// The whole worn set.
    Build,
    /// The weapon alone, shown with its most played set.
    Weapon,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaQuery {
    pub region: Region,
    pub days: i64,
    pub size: Option<SizeBucket>,
    pub grouping: MetaGrouping,
    pub sort: MetaSort,
    #[serde(default)]
    pub search: Option<String>,
    /// Fights below which a build is not ranked (too few to say anything).
    pub min_games: i64,
}

impl MetaQuery {
    pub fn validated(mut self) -> AppResult<Self> {
        if !(1..=KEEP_DAYS).contains(&self.days) {
            return Err(AppError::validation("days", "out_of_range"));
        }
        if !(1..=1000).contains(&self.min_games) {
            return Err(AppError::validation("minGames", "out_of_range"));
        }
        self.search = self
            .search
            .map(|s| super::item::fold_for_search(s.trim()))
            .filter(|s| !s.is_empty() && s.chars().count() <= 64);
        Ok(self)
    }
}

/// Lower bound of the 95 % confidence interval of a win rate: 3 wins out of 3 ranks below
/// 300 out of 400, which is what "the best build" should mean.
pub fn wilson_score(wins: i64, games: i64) -> f64 {
    if games <= 0 {
        return 0.0;
    }
    let n = games as f64;
    let p = wins as f64 / n;
    let z = 1.96_f64;
    let z2 = z * z;
    (p + z2 / (2.0 * n) - z * ((p * (1.0 - p) + z2 / (4.0 * n)) / n).sqrt()) / (1.0 + z2 / n)
}

/// An item of a build, with its catalogue entry when the catalogue knows it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaItem {
    pub slot: EquipmentSlot,
    pub item_id: String,
    pub item: Option<CatalogItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaBuild {
    /// Signature (build) or weapon base id (weapon): the key of the detail query.
    pub key: String,
    pub items: Vec<MetaItem>,
    pub wins: i64,
    pub losses: i64,
    pub win_rate: f64,
    pub score: f64,
    pub average_item_power: Option<f64>,
    pub last_seen_at: String,
    /// Different sets seen with this weapon (weapon grouping), 1 otherwise.
    pub variants: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaPvpView {
    pub builds: Vec<MetaBuild>,
    /// Kills in the period, all group sizes and builds included.
    pub kill_count: i64,
    pub oldest_at: Option<String>,
    pub newest_at: Option<String>,
    pub last_collected_at: Option<String>,
    pub auto_collect: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaChoice {
    pub item_id: String,
    pub item: Option<CatalogItem>,
    pub count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaSizeStat {
    pub size: SizeBucket,
    pub wins: i64,
    pub losses: i64,
}

/// What players pair with a build: consumables, mounts, the fights it shows up in.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaBuildDetail {
    pub key: String,
    pub sizes: Vec<MetaSizeStat>,
    pub foods: Vec<MetaChoice>,
    pub potions: Vec<MetaChoice>,
    pub mounts: Vec<MetaChoice>,
    /// Other sets played with the same weapon (weapon grouping only).
    pub sets: Vec<MetaBuild>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectReport {
    pub new_kills: i64,
    pub kill_count: i64,
}

// ----- Community guides (MetaBattle) -----

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GuideKind {
    Pve,
    Pvp,
}

impl GuideKind {
    pub fn key(self) -> &'static str {
        match self {
            Self::Pve => "pve",
            Self::Pvp => "pvp",
        }
    }

    pub fn parse(key: &str) -> Option<Self> {
        match key {
            "pve" => Some(Self::Pve),
            "pvp" => Some(Self::Pvp),
            _ => None,
        }
    }
}

/// An item as the guide names it (English game name), resolved against the catalogue on read.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuideItemRef {
    pub name: String,
    #[serde(default)]
    pub item_id: Option<String>,
    #[serde(default)]
    pub item: Option<CatalogItem>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuideSlot {
    pub slot: EquipmentSlot,
    pub item: GuideItemRef,
    #[serde(default)]
    pub alternatives: Vec<GuideItemRef>,
    /// Spell names as the guide writes them (English).
    #[serde(default)]
    pub skills: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaGuide {
    pub page_id: i64,
    pub title: String,
    pub url: String,
    pub kind: GuideKind,
    pub activities: Vec<String>,
    pub roles: Vec<String>,
    pub slots: Vec<GuideSlot>,
    /// Last edit of the guide on the wiki.
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaGuidesView {
    pub guides: Vec<MetaGuide>,
    pub fetched_at: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_and_tier() {
        assert_eq!(base_item("T6_HEAD_LEATHER_SET2@1"), "HEAD_LEATHER_SET2");
        assert_eq!(base_item("T8_2H_ARCANESTAFF"), "2H_ARCANESTAFF");
        assert_eq!(base_item("UNIQUE_MOUNT_X"), "UNIQUE_MOUNT_X");
        assert_eq!(tier_of("T6_HEAD_LEATHER_SET2@1"), Some(6));
        assert_eq!(tier_of("UNIQUE_MOUNT_X"), None);
    }

    #[test]
    fn signature_ignores_tier_and_needs_a_weapon() {
        let a = KillLoadout {
            main_hand: Some("T5_MAIN_SPEAR@2".into()),
            head: Some("T6_HEAD_LEATHER_SET2@1".into()),
            ..Default::default()
        };
        let b = KillLoadout {
            main_hand: Some("T8_MAIN_SPEAR".into()),
            head: Some("T4_HEAD_LEATHER_SET2".into()),
            food: Some("T8_MEAL_STEW".into()),
            ..Default::default()
        };
        assert_eq!(a.signature(), b.signature());
        assert_eq!(a.signature().unwrap(), "MAIN_SPEAR||HEAD_LEATHER_SET2|||");
        assert_eq!(KillLoadout::default().signature(), None);
    }

    #[test]
    fn size_buckets() {
        assert_eq!(SizeBucket::of(1), SizeBucket::Solo);
        assert_eq!(SizeBucket::of(5), SizeBucket::Small);
        assert_eq!(SizeBucket::of(20), SizeBucket::Medium);
        assert_eq!(SizeBucket::of(21), SizeBucket::Large);
    }

    #[test]
    fn wilson_prefers_evidence() {
        assert!(wilson_score(300, 400) > wilson_score(3, 3));
        assert_eq!(wilson_score(0, 0), 0.0);
        assert!(wilson_score(10, 10) < 1.0);
    }
}
