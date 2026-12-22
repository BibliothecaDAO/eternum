use serde::Deserialize;
use serde_json::{Map, Value, json};
use parking_lot::Mutex;
use std::collections::{BTreeSet, HashMap};
use std::sync::{Arc, OnceLock};

use crate::decode::row_key;
use crate::days::{Calendar, SeasonDay, day_of, total_season_days};
use crate::facts::{FactStore, Miss};
use crate::felt::Felt;
use crate::fold::Fold;
use crate::names::{RealmHome, home_name, safe_integer};
use crate::quests::{BaneKind, Today, aspect_bane_day, daily_quest_reading, plays_these_quests};
use crate::schema::Registry;
use crate::scope::{ExpeditionRules, SCOPE, entity_home_namespace, lookup};
use crate::skins::account_skins;
use crate::tables::{QuestRows, TABLES, constant};
use crate::values::{Fact, amount, felt, field, number};

#[derive(Deserialize)]
struct StructureOwner {
    #[serde(default)]
    owner: Value,
    #[serde(default)]
    base: StructureBase,
}

#[derive(Deserialize, Default)]
struct StructureBase {
    #[serde(default)]
    category: Value,
}

type GameRows = HashMap<(String, u32), Arc<OnceLock<Arc<Vec<Fact>>>>>;
type GameOwners = HashMap<u32, Arc<OnceLock<Arc<Vec<(i64, Felt)>>>>>;

#[derive(Default)]
pub struct RowCache {
    rows: Mutex<GameRows>,
    owners: Mutex<GameOwners>,
}

impl RowCache {
    fn game_rows(&self, input: &DirectoryInput, model: &str, game: u32) -> Arc<Vec<Fact>> {
        let decoded = || {
            let index = input.registry.model(model).unwrap_or_else(|| panic!("{model} is absent from the schema"));
            Arc::new(input.fold.game_rows(index, game).map(|row| row.value()).collect())
        };
        let rows = self.rows.lock().entry((model.to_string(), game)).or_default().clone();
        rows.get_or_init(decoded).clone()
    }

    fn structure_owners(&self, input: &DirectoryInput, game: u32) -> Arc<Vec<(i64, Felt)>> {
        let read = || {
            let model = input.registry.model("Structure").expect("Structure is in the schema");
            let owners = input.fold.game_rows(model, game).map(|row| {
                let fields: StructureOwner = serde_json::from_str(&row.json).expect("stored rows are JSON objects");
                (number(&fields.base.category), felt(&fields.owner).unwrap_or_default())
            });
            Arc::new(owners.collect())
        };
        let owners = self.owners.lock().entry(game).or_default().clone();
        owners.get_or_init(read).clone()
    }
}

pub struct DirectoryInput<'a> {
    pub rows: &'a RowCache,
    pub fold: &'a Fold,
    pub registry: &'a Registry,
    pub chain: &'a str,
    pub confirmed_block: u64,
    pub timestamp: i64,
}

struct Game<'a> {
    input: &'a DirectoryInput<'a>,
    id: u32,
    registry: Fact,
}

fn js_number(value: f64) -> Value {
    if value.fract() == 0.0 && value.abs() < 9_007_199_254_740_992.0 { json!(value as i64) } else { json!(value) }
}

fn safe(value: &Value) -> Result<i64, String> {
    let felt = felt(value).ok_or("Missing native integer")?;
    safe_integer(felt).map(|value| value as i64).map_err(|_| "Native value exceeds safe integer range".to_string())
}

fn short_string(value: &Value) -> String {
    let bytes = felt(value).unwrap_or_default().to_bytes_be();
    let first = bytes.iter().position(|byte| *byte != 0).unwrap_or(31);
    String::from_utf8_lossy(&bytes[first..]).into_owned()
}

pub fn is_check_game(game: &Fact) -> bool {
    let prefix: String = TABLES.check_game_prefix.bytes().map(|byte| format!("{byte:02x}")).collect();
    felt(field(game, "name")).unwrap_or_default().hex().trim_start_matches("0x").starts_with(&prefix)
}

fn game_mode(game: &Fact) -> Result<&'static str, String> {
    let family = number(field(game, "family"));
    TABLES
        .game_families
        .iter()
        .find(|(_, id)| **id == family)
        .map(|(mode, _)| if mode == "frontier" { "frontier" } else { "blitz" })
        .ok_or_else(|| format!("Unknown game family {family}"))
}

fn is_season_game(name: &str) -> bool {
    name.strip_prefix(TABLES.season_name_prefix.as_str()).is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|byte| byte.is_ascii_digit()))
}

fn season_number(game: &Fact) -> Result<Option<i64>, String> {
    if game_mode(game)? != "frontier" || !is_season_game(&short_string(field(game, "name"))) {
        return Ok(None);
    }
    Ok(season_starting_at(number(field(game, "start_main_at"))))
}

fn season_starting_at(start: i64) -> Option<i64> {
    TABLES.frontier_seasons.iter().rev().find(|season| season.games_from <= start).map(|season| season.season)
}

fn catalog_aspect(aspect: i64) -> Result<i64, String> {
    TABLES.aspects.iter().copied().find(|id| *id == aspect).ok_or_else(|| format!("Unknown Aspect {aspect}"))
}

fn command_enabled(rules: &Fact, command: &str) -> bool {
    let bit: u128 = TABLES.command_bits.get(command).and_then(|bit| bit.parse().ok()).unwrap_or(0);
    amount(field(rules, "command_mask")) & bit != 0
}

fn status(game: &Fact, timestamp: i64) -> &'static str {
    if game.get("settled") == Some(&Value::Bool(true)) {
        return "Settled";
    }
    let end_at = number(field(game, "end_at"));
    if end_at > 0 && timestamp >= end_at {
        return "Ended";
    }
    if game.get("dev_mode_on") == Some(&Value::Bool(true)) || timestamp >= number(field(game, "start_main_at")) {
        return "Live";
    }
    "Registration"
}

fn same(value: &Value, wanted: Felt) -> bool {
    felt(value) == Some(wanted)
}

impl<'a> Game<'a> {
    fn rows(&self, model: &str) -> Arc<Vec<Fact>> {
        self.input.rows.game_rows(self.input, model, self.id)
    }

    fn entity_row(&self, model: &str, entity: Felt) -> Option<Fact> {
        let index = self.input.registry.model(model).unwrap_or_else(|| panic!("{model} is absent from the schema"));
        let key = row_key(&[Felt::from_u64(self.id as u64), entity]).ok()?;
        self.input.fold.current(index, self.id, &key).map(|row| row.value())
    }

    fn first(&self, model: &str) -> Option<Fact> {
        self.rows(model).first().cloned()
    }

    fn required(&self, model: &str) -> Result<Fact, String> {
        self.first(model).ok_or_else(|| format!("Missing native {model} for game {}", self.id))
    }

    fn calendar(&self, day_unit_seconds: i64) -> Calendar {
        Calendar {
            seed: felt(field(&self.registry, "seed")).unwrap_or_default(),
            start_main_at: number(field(&self.registry, "start_main_at")),
            end_at: number(field(&self.registry, "end_at")),
            scheduled_end_at: number(field(&self.registry, "scheduled_end_at")),
            day_unit_seconds,
        }
    }

    fn entry(&self, timestamp: i64) -> Result<Map<String, Value>, String> {
        let game = &self.registry;
        let mode = game_mode(game)?;
        let settlement = self.required("SettlementRules")?;
        let rules = self.required("SliceRules")?;
        let day_unit_seconds = number(field(&rules, "day_unit_seconds"));
        let calendar = (mode == "frontier" && day_unit_seconds > 0).then(|| self.calendar(day_unit_seconds));
        let realm = SCOPE.realm_category;
        let village = SCOPE.village_category;
        let structures = self.input.rows.structure_owners(self.input, self.id);
        let settlements: Vec<&(i64, Felt)> = structures.iter().filter(|(category, owner)| [realm, village].contains(category) && !owner.is_zero()).collect();
        let realms = settlements.iter().filter(|(category, _)| *category == realm).count();
        let settled = game.get("settled") == Some(&Value::Bool(true));
        let day = match &calendar {
            Some(calendar) if !settled => day_of(calendar, timestamp)?,
            _ => None,
        };
        let next_day = match (&calendar, day) {
            (Some(calendar), Some(day)) => day_of(calendar, day.end)?,
            _ => None,
        };
        let owners: BTreeSet<Felt> = settlements.iter().map(|(_, owner)| *owner).collect();
        let registration_count = if mode == "frontier" {
            self.rows("PlayerEntry").iter().filter_map(|row| felt(field(row, "player"))).collect::<BTreeSet<_>>().len() as i64
        } else {
            self.first("SettlementProgress").map_or(0, |state| number(field(&state, "registered")))
        };
        let mut entry = Map::new();
        entry.insert("game_id".into(), json!(self.id));
        entry.insert("name".into(), json!(short_string(field(game, "name"))));
        entry.insert("mode".into(), json!(mode));
        entry.insert("day_index".into(), json!(day.map(|day| day.index)));
        entry.insert("day_ends_at".into(), json!(day.map(|day| day.end)));
        entry.insert("next_day_length".into(), json!(next_day.map(|day| day.end - day.start)));
        entry.insert(
            "expedition".into(),
            if day_unit_seconds == 0 { Value::Null } else { json!({ "day_unit_seconds": day_unit_seconds, "seed": felt(field(game, "seed")).unwrap_or_default().decimal() }) },
        );
        entry.insert("dev_mode_on".into(), json!(game.get("dev_mode_on") == Some(&Value::Bool(true))));
        entry.insert("clock_scale".into(), json!(number(field(game, "clock_scale"))));
        entry.insert("status".into(), json!(status(game, timestamp)));
        entry.insert(
            "clock".into(),
            json!({
                "start_settling_at": number(field(game, "start_settling_at")),
                "start_main_at": number(field(game, "start_main_at")),
                "end_at": number(field(game, "end_at")),
                "scheduled_end_at": number(field(game, "scheduled_end_at")),
            }),
        );
        entry.insert("player_count".into(), json!(owners.len()));
        entry.insert("aspect_members".into(), self.aspect_members());
        entry.insert("aspect_race".into(), self.aspect_race(calendar.as_ref(), day, timestamp)?);
        entry.insert("quest_bonus_percent".into(), json!(self.first("QuestRules").map(|rules| number(field(&rules, "bonus_percent")) - 100)));
        entry.insert("player_state".into(), Value::Null);
        entry.insert("realm_skin_enabled".into(), json!(mode == "frontier" && rules.contains_key("command_mask") && command_enabled(&rules, "SetRealmSkin")));
        entry.insert(
            "registration".into(),
            json!({ "count": registration_count, "max": number(field(&settlement, "registration_limit")), "start_at": number(field(&settlement, "registration_start")) }),
        );
        entry.insert("settled_realms_count".into(), json!(realms));
        entry.insert("settled_villages_count".into(), json!(settlements.len() - realms));
        entry.insert("settlement".into(), Value::Null);
        Ok(entry)
    }

    fn per_aspect(rows: &[Fact], value: &str) -> Value {
        Value::Object(
            TABLES
                .aspects
                .iter()
                .map(|id| (id.to_string(), json!(rows.iter().find(|row| number(field(row, "aspect")) == *id).map_or(0, |row| number(field(row, value))))))
                .collect(),
        )
    }

    fn aspect_members(&self) -> Value {
        if self.first("AspectRules").is_none() {
            return Value::Null;
        }
        Self::per_aspect(&self.rows("AspectMembers"), "members")
    }

    fn aspect_race(&self, calendar: Option<&Calendar>, day: Option<SeasonDay>, timestamp: i64) -> Result<Value, String> {
        let Some(rules) = self.first("RaceRules") else { return Ok(Value::Null) };
        let winner = match self.first("RaceResult").map(|result| field(&result, "winner").clone()) {
            Some(Value::Null) | None => Value::Null,
            Some(winner) => json!(catalog_aspect(number(&winner))?),
        };
        let season_days = calendar.and_then(total_season_days).unwrap_or_else(|| number(field(&rules, "season_days")));
        let triumph_percents: Map<String, Value> = TABLES
            .triumph_percents
            .iter()
            .map(|(stage, name)| (stage.clone(), json!(number(field(&rules, name.as_str().unwrap_or_default())))))
            .collect();
        let mut race = Map::new();
        race.insert("finish_height".into(), json!(number(field(&rules, "stage_height")) * constant(&TABLES.race, "STAGE_COUNT")));
        race.insert("season_days".into(), json!(season_days));
        race.insert("heights".into(), Self::per_aspect(&self.rows("AspectHyperstructure"), "height"));
        race.insert("triumph_percents".into(), Value::Object(triumph_percents));
        race.insert("winner".into(), winner);
        if let Some(deep) = self.first("DeepRules") {
            race.insert("altar_threshold".into(), json!(number(field(&deep, "altar_threshold"))));
            race.insert("altars".into(), Self::per_aspect(&self.rows("AltarBar"), "charge"));
        }
        let triumph_days = self.rows("TriumphDay");
        if !triumph_days.is_empty() {
            race.insert("triumph_days".into(), Self::triumph_days(&triumph_days));
        }
        if let Some(day) = day {
            let banes = self.aspect_banes(Today { index: day.index, start: day.start }, timestamp)?;
            if !banes.is_null() {
                race.insert("active_banes".into(), banes);
            }
        }
        Ok(Value::Object(race))
    }

    fn triumph_days(rows: &[Fact]) -> Value {
        Value::Object(
            TABLES
                .aspects
                .iter()
                .map(|id| {
                    let mut days: Vec<(i64, i64)> = rows
                        .iter()
                        .filter(|row| number(field(row, "aspect")) == *id)
                        .map(|row| (number(field(row, "stage")), number(field(row, "day"))))
                        .collect();
                    days.sort_by_key(|(stage, _)| *stage);
                    (id.to_string(), Value::Array(days.into_iter().map(|(stage, day)| json!({ "stage": stage, "day": day })).collect()))
                })
                .collect(),
        )
    }

    fn aspect_banes(&self, today: Today, timestamp: i64) -> Result<Value, String> {
        let mut store = FactStore::new(self.input.registry, self.id, "0x0", timestamp);
        for (model, rows) in &TABLES.quest_model_selectors {
            if matches!(rows, QuestRows::BaneGame | QuestRows::BaneAspect) {
                store.add(model, self.rows(model).iter().cloned());
            }
        }
        let Some(rules) = store.get("BaneRules", &[("game_id", Felt::from_u64(self.id as u64))]).cloned() else {
            return Ok(Value::Null);
        };
        let mut any = false;
        let mut banes = Map::new();
        for &aspect in &TABLES.aspects {
            let bane = match aspect_bane_day(&store, self.id, aspect, today) {
                Ok(bane) => bane,
                Err(Miss::Unknown) => None,
                Err(Miss::Fault(error)) => return Err(error),
            };
            let Some(bane) = bane else {
                banes.insert(aspect.to_string(), Value::Null);
                continue;
            };
            any = true;
            let lifted = bane.ended_at != 0 && bane.ended_at <= timestamp;
            let answer = match bane.kind {
                BaneKind::Team(source) => json!({ "kind": "team", "source": catalog_aspect(source)?, "lifted": lifted }),
                BaneKind::World(kind) => {
                    let mut world = Map::new();
                    world.insert("kind".into(), json!("world"));
                    world.insert("world_kind".into(), json!(kind));
                    if let Some(bane) = TABLES.world_banes.iter().find(|bane| bane.id == kind) {
                        world.insert("percent".into(), json!(number(field(&rules, &bane.percent))));
                    }
                    world.insert("lifted".into(), json!(lifted));
                    Value::Object(world)
                }
            };
            banes.insert(aspect.to_string(), answer);
        }
        Ok(if any { Value::Object(banes) } else { Value::Null })
    }

    fn player_state(&self, player: Felt) -> Result<Value, String> {
        let structure = self.input.registry.model("Structure").ok_or("Structure is absent from the schema")?;
        let owned = [lookup::structures_of(&Value::String(player.hex()))?];
        let structures: Vec<Fact> = self.input.fold.scope_rows(structure, self.id, &owned).into_iter().map(|row| row.value()).collect();
        let entitlements = self.rows("EntryEntitlement");
        let own = entitlements.iter().find(|row| same(field(row, "owner"), player));
        let held = own.filter(|row| number(field(row, "pass_kind")) == 2);
        let settlement = self.required("SettlementRules")?;
        let release = self.first("GameRelease");
        let rules = self.first("SliceRules");
        let mut placed = Vec::new();
        for structure in &structures {
            placed.push(self.player_structure(structure, &settlement)?);
        }
        let realm = SCOPE.realm_category;
        let sold = fragment_spends(release.as_ref(), rules.as_ref());
        let balance = self.rows("Fragments").iter().find(|row| same(field(row, "account"), player)).map_or(0, |row| number(field(row, "balance")));
        let fragments = if balance > 0 || !sold.is_empty() { json!(balance) } else { Value::Null };
        Ok(json!({
            "registered": self.rows("PlayerEntry").iter().any(|row| same(field(row, "player"), player)),
            "settled": structures.iter().any(|row| number(&row["base"]["category"]) == realm),
            "held_realm_id": held.map(|row| number(field(row, "realm_id"))),
            "has_home_source": own.is_some(),
            "taken_realm_ids": entitlements.iter().filter(|row| number(field(row, "pass_kind")) == 2).map(|row| number(field(row, "realm_id"))).collect::<Vec<_>>(),
            "structures": placed,
            "today_quest": self.today_quest(&structures, player)?,
            "fragments": fragments,
            "fragment_spends": sold,
            "ancient_seal": self.rows("Seal").iter().any(|row| same(field(row, "account"), player)),
            "skins": account_skins(self.input.fold, self.input.registry, player)?,
            "welcome_pack": self.rows("PackClaimed").iter().any(|row| same(field(row, "account"), player) && row.get("pack_id") == Some(&json!("Welcome")) && row.get("claimed") == Some(&Value::Bool(true))),
        }))
    }

    fn player_structure(&self, row: &Fact, settlement: &Fact) -> Result<Value, String> {
        let category = number(&row["base"]["category"]);
        let entity = felt(field(row, "entity_id")).unwrap_or_default();
        let is_realm = category == SCOPE.realm_category;
        let position = self.structure_position(row, settlement, is_realm)?;
        let aspect = match self.rows("HomeAspect").iter().find(|each| same(field(each, "home"), entity)) {
            Some(each) => json!(catalog_aspect(number(field(each, "aspect")))?),
            None => Value::Null,
        };
        let skin = self.rows("RealmSkin").iter().find(|each| same(field(each, "entity_id"), entity)).map_or(TABLES.realm_skins["DEFAULT_REALM_SKIN"], |each| number(field(each, "family")));
        Ok(json!({
            "entity_id": safe(field(row, "entity_id"))?,
            "name": if is_realm { json!(self.home_name(row)?) } else { Value::Null },
            "category": category,
            "level": number(&row["base"]["level"]),
            "realm_id": number(&row["metadata"]["realm_id"]),
            "coord_x": position.map(|(col, _)| col),
            "coord_y": position.map(|(_, row)| row),
            "resources_packed": felt(field(row, "resources_packed")).unwrap_or_default().decimal(),
            "aspect": aspect,
            "has_wonder": truthy(&row["metadata"]["has_wonder"]),
            "realm_skin": skin,
        }))
    }

    fn home_name(&self, row: &Fact) -> Result<String, String> {
        let realm_id = number(&row["metadata"]["realm_id"]);
        let settled_realms = self.rows("SettledRealm");
        let settled = settled_realms.iter().find(|each| number(field(each, "realm_id")) == realm_id);
        home_name(&RealmHome {
            realm_id,
            home: felt(field(row, "entity_id")).unwrap_or_default(),
            has_wonder: truthy(&row["metadata"]["has_wonder"]),
            created_release_id: number(field(&self.required("GameRelease")?, "created_release_id")),
            settled_home: settled.and_then(|each| felt(field(each, "home"))),
        })
    }

    fn structure_position(&self, row: &Fact, settlement: &Fact, is_realm: bool) -> Result<Option<(i64, i64)>, String> {
        let rules = self.required("SliceRules")?;
        let day_unit_seconds = number(field(&rules, "day_unit_seconds"));
        if day_unit_seconds != 0 && is_realm {
            let expedition = ExpeditionRules { spacing: number(field(settlement, "spacing")), calendar: self.calendar(day_unit_seconds) };
            return expedition.realm_site(entity_home_namespace(field(row, "entity_id"))?, self.input.timestamp);
        }
        let entity = felt(field(row, "entity_id")).unwrap_or_default();
        let occupancy = self.input.registry.model("TileOccupancy").ok_or("TileOccupancy is absent from the schema")?;
        let tile = self.input.fold.directory.structure_tile(self.id, entity).and_then(|tile| self.input.fold.current(occupancy, self.id, tile));
        if let Some(tile) = tile {
            let tile = tile.value();
            return Ok(Some((number(field(&tile, "col")), number(field(&tile, "row")))));
        }
        eprintln!(
            "{}",
            json!({ "event": "herald_directory_structure_unplaced", "game_id": self.id.to_string(), "entity_id": entity.decimal(), "category": number(&row["base"]["category"]) })
        );
        Ok(None)
    }

    fn today_quest(&self, structures: &[Fact], player: Felt) -> Result<Value, String> {
        let Some(realm) = structures.iter().find(|row| number(&row["base"]["category"]) == SCOPE.realm_category) else {
            return Ok(Value::Null);
        };
        let home = felt(field(realm, "entity_id")).unwrap_or_default();
        if !self.first("QuestRules").is_some_and(|rules| plays_these_quests(&rules)) {
            return Ok(Value::Null);
        }
        let has_bane_rules = self.first("BaneRules").is_some();
        let aspect = if has_bane_rules {
            self.rows("HomeAspect").iter().find(|row| same(field(row, "home"), home)).map(|row| number(field(row, "aspect")))
        } else {
            None
        };
        let mut store = FactStore::new(self.input.registry, self.id, &player.hex(), self.input.timestamp);
        for (model, selector) in &TABLES.quest_model_selectors {
            let bane = matches!(selector, QuestRows::BaneGame | QuestRows::BaneAspect);
            if *selector == QuestRows::Unused || bane && !has_bane_rules || *selector == QuestRows::BaneAspect && aspect.is_none() {
                continue;
            }
            if *selector == QuestRows::Entity {
                store.add(model, self.entity_row(model, home));
                continue;
            }
            let all = self.rows(model);
            let rows = all.iter().filter(|row| match selector {
                QuestRows::Game | QuestRows::BaneGame => true,
                QuestRows::Unused => false,
                QuestRows::Entity => same(field(row, "entity_id"), home),
                QuestRows::Home => same(field(row, "home"), home),
                QuestRows::Account => same(field(row, "account"), player),
                QuestRows::BaneAspect => Some(number(field(row, "aspect"))) == aspect,
            });
            store.add(model, rows.cloned());
        }
        let reading = match daily_quest_reading(&store, self.id, home, self.input.timestamp) {
            Ok(reading) => reading,
            Err(Miss::Unknown) => None,
            Err(Miss::Fault(error)) => return Err(error),
        };
        Ok(reading.map_or(Value::Null, |reading| {
            json!({
                "quest_id": reading.quest_id,
                "progress": js_number(reading.progress as f64),
                "target": js_number(reading.target as f64),
                "labor": js_number(reading.labor as f64 / TABLES.resource_precision as f64),
            })
        }))
    }
}

fn truthy(value: &Value) -> bool {
    match value {
        Value::Bool(flag) => *flag,
        Value::Null => false,
        Value::String(text) => !text.is_empty() && felt(value).is_none_or(|felt| !felt.is_zero()),
        Value::Number(number) => number.as_f64() != Some(0.0),
        _ => true,
    }
}

fn sells_release(release: Option<&Fact>) -> bool {
    release.is_some_and(|release| number(field(release, "release_id")) >= constant(&TABLES.release, "SEAL_RELEASE"))
}

fn fragment_spends(release: Option<&Fact>, rules: Option<&Fact>) -> Vec<String> {
    match rules {
        Some(rules) if sells_release(release) => TABLES.fragment_spend_commands.iter().filter(|command| command_enabled(rules, command)).cloned().collect(),
        _ => Vec::new(),
    }
}

fn public_games<'a>(input: &'a DirectoryInput<'a>) -> Result<Vec<Game<'a>>, String> {
    let model = input.registry.model("GameRegistry").ok_or("GameRegistry is absent from the schema")?;
    let mut games = Vec::new();
    for row in input.fold.model_rows(model) {
        let registry = row.value();
        if is_check_game(&registry) {
            continue;
        }
        games.push(Game { input, id: row.game, registry });
    }
    Ok(games)
}

pub fn build_directory(input: &DirectoryInput) -> Result<Value, String> {
    let games = public_games(input)?;
    let mut entries = Vec::new();
    for game in &games {
        let mut entry = game.entry(input.timestamp)?;
        entry.insert("season_number".into(), json!(season_number(&game.registry)?));
        entries.push((game.id, Value::Object(entry)));
    }
    entries.sort_by_key(|(id, _)| std::cmp::Reverse(*id));
    Ok(json!({
        "chain": input.chain,
        "confirmed_block": input.confirmed_block,
        "games": entries.into_iter().map(|(_, entry)| entry).collect::<Vec<_>>(),
    }))
}

pub fn directory_for_player(input: &DirectoryInput, directory: &Value, player: Felt) -> Result<Value, String> {
    let games = public_games(input)?;
    let mut answer = directory.clone();
    for entry in answer["games"].as_array_mut().into_iter().flatten() {
        let id = entry["game_id"].as_u64().ok_or("A directory entry has a game id")?;
        let game = games.iter().find(|game| game.id as u64 == id).ok_or("A directory entry has its game")?;
        entry["player_state"] = game.player_state(player)?;
    }
    Ok(answer)
}

pub fn directory_clock(input: &DirectoryInput) -> Result<String, String> {
    let mut clock = Vec::new();
    for game in public_games(input)? {
        let rules = game.first("SliceRules").ok_or_else(|| format!("Missing native SliceRules for game {}", game.id))?;
        let day_unit_seconds = number(field(&rules, "day_unit_seconds"));
        let day = if day_unit_seconds == 0 {
            Value::Null
        } else {
            json!(day_of(&game.calendar(day_unit_seconds), input.timestamp)?.map(|day| day.index))
        };
        clock.push(json!([status(&game.registry, input.timestamp), day]));
    }
    Ok(Value::Array(clock).to_string())
}

#[derive(Default)]
pub struct DirectoryCache {
    directory: OnceLock<Result<Arc<Value>, String>>,
    revision: OnceLock<Result<String, String>>,
}

impl DirectoryCache {
    pub fn directory(&self, input: &DirectoryInput) -> Result<Arc<Value>, String> {
        self.directory.get_or_init(|| build_directory(input).map(Arc::new)).clone()
    }

    pub fn revision(&self, input: &DirectoryInput) -> Result<String, String> {
        self.revision.get_or_init(|| input.revision()).clone()
    }
}

impl DirectoryInput<'_> {
    pub fn revision(&self) -> Result<String, String> {
        Ok(format!("{}:{}", self.fold.directory.revision, directory_clock(self)?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn numbered(name: &str, start_main_at: i64) -> Option<i64> {
        let game = json!({
            "family": TABLES.game_families["frontier"],
            "name": format!("0x{}", name.bytes().map(|byte| format!("{byte:02x}")).collect::<String>()),
            "start_main_at": start_main_at,
        });
        season_number(game.as_object().expect("a game")).expect("a known family")
    }

    #[test]
    fn the_first_season_game_of_a_fresh_chain_keeps_its_own_number() {
        assert_eq!(numbered("frontier-1799323200", 1_799_323_200), Some(2));
    }

    #[test]
    fn a_season_keeps_its_number_whatever_other_games_its_chain_holds() {
        assert_eq!(numbered("frontier-1796212800", 1_796_212_800), Some(1));
        assert_eq!(numbered("frontier-1798000000", 1_798_000_000), Some(2));
        assert_eq!(numbered("testnet-1799323200", 1_799_323_200), None);
    }
}
