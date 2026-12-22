use serde::Deserialize;
use std::collections::HashMap;
use std::sync::LazyLock;

const TABLES_JSON: &str = include_str!(concat!(env!("OUT_DIR"), "/tables.json"));

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TilePacking {
    pub biome_scale: String,
    pub reward_extracted_flag: String,
}

#[derive(Deserialize)]
pub struct Limits {
    #[serde(rename = "rosterDefault")]
    pub roster_default: i64,
    pub roster: i64,
    #[serde(rename = "queryDefault")]
    pub query_default: usize,
    pub query: usize,
    #[serde(rename = "snapshotRows")]
    pub snapshot_rows: usize,
    #[serde(rename = "historyDefault")]
    pub history_default: i64,
    pub history: i64,
    #[serde(rename = "statsCacheSeconds")]
    pub stats_cache_seconds: u64,
    pub streams: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchEvents {
    pub http_slow: String,
    pub diff_slow: String,
    pub digest: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchLines {
    pub slow_answer_ms: u64,
    pub slow_diff_ms: u64,
    pub digest_window_ms: u64,
    pub samples_per_window: usize,
    pub events: WatchEvents,
    #[cfg(test)]
    pub diff_kinds: Vec<String>,
    #[cfg(test)]
    pub http_slow_fields: Vec<String>,
    #[cfg(test)]
    pub diff_slow_fields: Vec<String>,
    #[cfg(test)]
    pub head_split_fields: Vec<String>,
    #[cfg(test)]
    pub digest_fields: Vec<String>,
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub enum RouteName {
    Manifest,
    Health,
    Schema,
    Directory,
    DirectoryUpdates,
    Snapshot,
    Query,
    AspectMembers,
    Site,
    GiftSeals,
    History,
    Stats,
    Leaderboard,
    DayRanks,
    Review,
    Stories,
}

#[derive(Deserialize)]
pub struct RouteRow {
    pub path: String,
    pub parameters: Option<Vec<String>>,
    pub repeated: Vec<String>,
}

#[derive(Deserialize)]
pub struct RouteEntry {
    pub name: RouteName,
    #[serde(flatten)]
    pub row: RouteRow,
}

#[derive(Deserialize)]
pub struct Days {
    #[serde(rename = "perBag")]
    pub per_bag: i64,
    #[serde(rename = "unitsPerBag")]
    pub units_per_bag: i64,
    #[serde(rename = "bagOrders")]
    pub bag_orders: u64,
    #[serde(rename = "bagSalt")]
    pub bag_salt: String,
}

#[derive(Deserialize)]
pub struct WorldBane {
    pub id: i64,
    pub quest: i64,
    pub percent: String,
}

#[derive(Deserialize)]
pub struct RealmSyllables {
    pub first: Vec<String>,
    pub middle: Vec<String>,
    pub last: Vec<String>,
}

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum QuestRows {
    Game,
    Entity,
    Home,
    Account,
    BaneGame,
    BaneAspect,
    Unused,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrontierSeason {
    pub season: i64,
    pub games_from: i64,
}

#[derive(Deserialize)]
pub struct SiteKind {
    pub category: i64,
    pub kind: String,
}

#[derive(Deserialize)]
pub struct StoryParticipants {
    pub owners: StoryOwners,
    pub entities: StoryEntities,
}

#[derive(Deserialize)]
pub struct StoryOwners {
    pub value: Vec<String>,
    pub sides: Vec<String>,
    pub payload: Vec<String>,
}

#[derive(Deserialize)]
pub struct StoryEntities {
    pub value: Vec<String>,
    pub payload: Vec<String>,
    pub armies: Vec<String>,
}

#[derive(Deserialize)]
pub struct FrontierRewardResources {
    pub lords: i64,
    pub essence: i64,
    pub labor: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tables {
    pub routes: Vec<RouteEntry>,
    pub stream: RouteRow,
    pub aspects: Vec<i64>,
    pub scope_input_models: Vec<String>,
    pub scope_rule_models: Vec<String>,
    pub days: Days,
    pub expedition_layers: Vec<i64>,
    pub hollow_depth: i64,
    pub limits: Limits,
    pub quest: HashMap<String, i64>,
    pub fragment: HashMap<String, i64>,
    pub race: HashMap<String, i64>,
    pub release: HashMap<String, i64>,
    pub tile_packing: TilePacking,
    pub home_ring_selector: String,
    pub play_selector: String,
    pub gameplay_rejected_selector: String,
    pub command_bits: HashMap<String, String>,
    pub quest_ids: Vec<i64>,
    pub daily_quest_salt: String,
    pub quest_model_selectors: HashMap<String, QuestRows>,
    pub world_banes: Vec<WorldBane>,
    pub no_world_bane: i64,
    pub quiet_days: i64,
    pub triumph_percents: serde_json::Map<String, serde_json::Value>,
    pub frontier_seasons: Vec<FrontierSeason>,
    pub fragment_spend_commands: Vec<String>,
    pub realm_skins: HashMap<String, i64>,
    pub quest_level_step: i64,
    pub resource_precision: i64,
    pub finalized_close: u16,
    pub frontier_reward_resources: FrontierRewardResources,
    pub site_kinds: Vec<SiteKind>,
    pub story_participants: StoryParticipants,
    pub game_families: HashMap<String, i64>,
    pub season_name_prefix: String,
    pub check_game_prefix: String,
    pub realm_syllables: RealmSyllables,
    pub first_release_naming_unheld_homes: i64,
    pub watch: WatchLines,
}

pub static TABLES: LazyLock<Tables> = LazyLock::new(|| serde_json::from_str(TABLES_JSON).expect("tables.json matches the table export"));

pub fn constant(family: &HashMap<String, i64>, name: &str) -> i64 {
    *family.get(name).unwrap_or_else(|| panic!("The table export names no {name}"))
}
