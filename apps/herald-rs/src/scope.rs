use serde_json::Value;
use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::{Arc, LazyLock};

use crate::days::{Calendar, SeasonDay, day_of};
use crate::felt::Felt;
use crate::fold::Row;
use crate::tables::TABLES;
use crate::values::{Fact, field, number, scalar};

const TABLES_JSON: &str =
    include_str!("../../../contracts/l3/world-native/schema/native-tables.json");

const SYNC_SETS: [&str; 5] = ["owners", "entities", "realms", "realmTraits", HOMES];
pub const HOMES: &str = "homes";
const ENTITIES: &str = "entities";
const ALLIES: &str = "allies";
const MEMBERSHIP: &str = "HomeAspect";

pub enum Rule {
    Shared,
    Actor,
    Internal,
    Keyed {
        sets: Vec<(&'static str, Vec<String>)>,
        regions: Vec<[String; 3]>,
        epoch: Option<String>,
    },
}

pub struct ScopeTables {
    rules: HashMap<String, Rule>,
    pub realm_category: i64,
    pub village_category: i64,
    pub ruin_category: i64,
    chest_occupier: i64,
    spire_occupier: i64,
}

fn parse_rule(value: &Value) -> Rule {
    match value {
        Value::String(name) if name == "shared" => Rule::Shared,
        Value::String(name) if name == "actor" => Rule::Actor,
        Value::String(name) if name == "internal" => Rule::Internal,
        Value::Object(rule) => Rule::Keyed {
            sets: SYNC_SETS
                .iter()
                .filter_map(|set| {
                    rule.get(*set).and_then(Value::as_array).map(|fields| {
                        (
                            *set,
                            fields
                                .iter()
                                .filter_map(|f| f.as_str().map(str::to_string))
                                .collect(),
                        )
                    })
                })
                .collect(),
            regions: rule
                .get("regions")
                .and_then(Value::as_array)
                .map(|regions| {
                    regions
                        .iter()
                        .map(|region| {
                            ["alt", "x", "y"]
                                .map(|axis| region[axis].as_str().expect("region axis").to_string())
                        })
                        .collect()
                })
                .unwrap_or_default(),
            epoch: rule
                .get("epoch")
                .and_then(Value::as_str)
                .map(str::to_string),
        },
        other => panic!("Unknown sync rule {other}"),
    }
}

pub static SCOPE: LazyLock<ScopeTables> = LazyLock::new(|| {
    let tables: Value = serde_json::from_str(TABLES_JSON).expect("native tables are JSON");
    let id = |family: &str, name: &str| {
        tables[family][name]
            .as_i64()
            .unwrap_or_else(|| panic!("{family} names no {name}"))
    };
    ScopeTables {
        rules: tables["syncScopes"]
            .as_object()
            .expect("sync scopes")
            .iter()
            .map(|(model, rule)| (model.clone(), parse_rule(rule)))
            .collect(),
        realm_category: id("structureCategories", "Realm"),
        village_category: id("structureCategories", "Village"),
        ruin_category: id("structureCategories", "Ruin"),
        chest_occupier: id("tileOccupiers", "Chest"),
        spire_occupier: id("tileOccupiers", "Spire"),
    }
});

pub fn rule(model: &str) -> &'static Rule {
    SCOPE
        .rules
        .get(model)
        .unwrap_or_else(|| panic!("No subscription scope for {model}"))
}

pub fn is_queryable(model: &str) -> bool {
    matches!(rule(model), Rule::Shared | Rule::Keyed { .. })
}

pub fn index_fields(model: &str) -> Vec<(String, &'static str)> {
    match rule(model) {
        Rule::Keyed { sets, epoch: None, .. } => sets.iter().filter(|(set, _)| *set != HOMES).flat_map(|(set, fields)| fields.iter().map(move |field| (field.clone(), *set))).collect(),
        _ => Vec::new(),
    }
}

pub fn is_streamed(model: &str, has_actor: bool) -> bool {
    match SCOPE.rules.get(model) {
        None | Some(Rule::Internal) => false,
        Some(Rule::Actor) => has_actor,
        Some(Rule::Shared | Rule::Keyed { .. }) => true,
    }
}

pub fn is_client_model(model: &str) -> bool {
    !matches!(rule(model), Rule::Internal)
}

pub fn is_scoped_model(model: &str, expedition: bool) -> bool {
    match rule(model) {
        Rule::Actor => true,
        Rule::Keyed { .. } => expedition,
        _ => false,
    }
}

pub fn narrows_rows(model: &str, scope: &Scope) -> bool {
    is_scoped_model(model, scope.expedition.is_some())
}

pub fn is_index_model(model: &str) -> bool {
    is_scoped_model(model, true) || TABLES.scope_input_models.iter().any(|input| input == model)
}

pub fn region(alt: &Value, x: &Value, y: &Value, spacing: i64) -> Option<String> {
    if alt == &Value::Bool(true) {
        return None;
    }
    Some(format!(
        "{}:{}",
        number(x).div_euclid(spacing),
        number(y).div_euclid(spacing)
    ))
}

fn is_home(structure: &Fact) -> bool {
    number(&field(structure, "base")["category"]) == SCOPE.realm_category
}

fn is_shared_chest_story(row: &Fact) -> bool {
    row.get("story")
        .and_then(|story| story.get("SitePayout"))
        .and_then(|payout| payout.get("category"))
        .is_some_and(|category| number(category) == SCOPE.ruin_category)
}

pub enum RowKeys {
    Shared,
    Keys(Vec<String>),
}

impl RowKeys {
    pub fn held_by(&self, scope_keys: &HashSet<String>) -> bool {
        match self {
            RowKeys::Shared => true,
            RowKeys::Keys(keys) => keys.iter().any(|key| scope_keys.contains(key)),
        }
    }
}

pub fn row_keys(model: &str, row: &Fact, spacing: Option<i64>) -> Result<RowKeys, String> {
    match rule(model) {
        Rule::Internal => Ok(RowKeys::Keys(Vec::new())),
        Rule::Shared => Ok(RowKeys::Shared),
        _ if model == "StoryEvent" && is_shared_chest_story(row) => Ok(RowKeys::Shared),
        Rule::Actor => Ok(RowKeys::Keys(vec![format!(
            "actor:{}",
            scalar(field(row, "actor"))?
        )])),
        Rule::Keyed {
            sets,
            regions,
            epoch,
        } => {
            let epoch = epoch.as_ref().map_or(String::new(), |name| {
                format!("@{}", number(field(row, name)))
            });
            let mut keys = vec!["*".to_string()];
            for (set, fields) in sets {
                if *set == HOMES {
                    keys.extend(is_home(row).then(|| HOMES.to_string()));
                    continue;
                }
                for name in fields {
                    keys.push(format!("{set}:{}{epoch}", scalar(field(row, name))?));
                }
            }
            if let Some(spacing) = spacing {
                for [alt, x, y] in regions {
                    if let Some(key) =
                        region(field(row, alt), field(row, x), field(row, y), spacing)
                    {
                        keys.push(format!("regions:{key}{epoch}"));
                    }
                }
            }
            Ok(RowKeys::Keys(keys))
        }
    }
}

fn split_key<'k>(key: &'k str, set: &str) -> Option<(&'k str, &'k str)> {
    let value = key.strip_prefix(set)?.strip_prefix(':')?;
    Some(value.split_at(value.find('@').unwrap_or(value.len())))
}

pub fn row_keys_with_allies(model: &str, row: &Fact, spacing: Option<i64>, read: &dyn ScopeReader) -> Result<RowKeys, String> {
    let RowKeys::Keys(mut keys) = row_keys(model, row, spacing)? else { return Ok(RowKeys::Shared) };
    let mut allies = Vec::new();
    for (entity, epoch) in keys.iter().filter_map(|key| split_key(key, ENTITIES)) {
        for home in view_rows(read, MEMBERSHIP, &[lookup::home_aspect(&Value::String(entity.to_string()))?], None)? {
            allies.push(format!("{ALLIES}:{}{epoch}", scalar(&home.get("aspect")?)?));
        }
    }
    keys.extend(allies);
    Ok(RowKeys::Keys(keys))
}

pub fn keys_read_through(model: &str, row: &Fact, day: Option<i64>) -> Result<Vec<String>, String> {
    if model != MEMBERSHIP {
        return Ok(Vec::new());
    }
    let home = format!("{ENTITIES}:{}", scalar(field(row, "home"))?);
    Ok(day.map(|day| format!("{home}@{day}")).into_iter().chain([home.clone()]).collect())
}

pub fn stored_keys(scope_keys: &HashSet<String>, read: &dyn ScopeReader) -> Result<HashSet<String>, String> {
    let mut stored = HashSet::with_capacity(scope_keys.len());
    for key in scope_keys {
        let Some((aspect, epoch)) = split_key(key, ALLIES) else {
            stored.insert(key.clone());
            continue;
        };
        for home in read.homes_of(aspect)? {
            stored.insert(format!("{ENTITIES}:{}{epoch}", scalar(&home)?));
        }
    }
    Ok(stored)
}

#[derive(Default, Clone, PartialEq)]
pub struct Expedition {
    pub day: i64,
    pub day_start: i64,
    pub spacing: i64,
    pub owners: BTreeSet<String>,
    pub realms: BTreeSet<String>,
    pub entities: BTreeSet<String>,
    pub realm_traits: BTreeSet<String>,
    pub aspects: BTreeSet<String>,
    pub regions: BTreeSet<String>,
}

#[derive(Default, Clone, PartialEq)]
pub struct Scope {
    pub actor: Option<String>,
    pub visit: Option<String>,
    pub expedition: Option<Expedition>,
}

impl Scope {
    pub fn keys(&self) -> Result<HashSet<String>, String> {
        let mut keys = HashSet::new();
        if let Some(actor) = &self.actor {
            keys.insert(format!("actor:{}", scalar(&Value::String(actor.clone()))?));
        }
        match &self.expedition {
            None => {
                keys.insert("*".to_string());
            }
            Some(expedition) => {
                keys.insert(HOMES.to_string());
                for (set, values) in [
                    ("owners", &expedition.owners),
                    (ENTITIES, &expedition.entities),
                    (ALLIES, &expedition.aspects),
                    ("realms", &expedition.realms),
                    ("realmTraits", &expedition.realm_traits),
                    ("regions", &expedition.regions),
                ] {
                    for value in values {
                        keys.insert(format!("{set}:{value}"));
                        keys.insert(format!("{set}:{value}@{}", expedition.day));
                    }
                }
            }
        }
        Ok(keys)
    }
}

pub fn holds_without_keys(model: &str, scope: &Scope) -> Option<bool> {
    match rule(model) {
        Rule::Internal => Some(false),
        Rule::Actor => None,
        _ if scope.expedition.is_none() => Some(true),
        _ => None,
    }
}

pub fn row_in_scope(
    model: &str,
    row: &Fact,
    scope: &Scope,
    scope_keys: &HashSet<String>,
) -> Result<bool, String> {
    match holds_without_keys(model, scope) {
        Some(held) => Ok(held),
        None => Ok(row_keys(model, row, scope.expedition.as_ref().map(|e| e.spacing))?.held_by(scope_keys)),
    }
}

pub fn has_single_tile_position(entity: &Value, category: &Value) -> bool {
    crate::values::felt(entity).is_some_and(|felt| !felt.is_zero())
        && number(category) != SCOPE.chest_occupier
        && number(category) != SCOPE.spire_occupier
}

pub mod lookup {
    use super::*;
    pub const DEEP_SITES: &str = "DeepSite.all";
    pub fn home_aspect(home: &Value) -> Result<String, String> {
        Ok(format!("HomeAspect.home:{}", scalar(home)?))
    }
    pub fn aspect_homes(aspect: &Value) -> Result<String, String> {
        Ok(format!("HomeAspect.aspect:{}", scalar(aspect)?))
    }
    pub fn garrisons_at(entity: &Value) -> Result<String, String> {
        Ok(format!("GarrisonSlot.site:{}", scalar(entity)?))
    }
    pub fn entry_of(player: &Value) -> Result<String, String> {
        Ok(format!("PlayerEntry.player:{}", scalar(player)?))
    }
    pub fn structures_of(owner: &Value) -> Result<String, String> {
        Ok(format!("Structure.owner:{}", scalar(owner)?))
    }
    pub fn structure(entity: &Value) -> Result<String, String> {
        Ok(format!("Structure.entity:{}", scalar(entity)?))
    }
    pub fn sites_in(region: &str) -> String {
        format!("ExpeditionSite.region:{region}")
    }
    pub fn occupancy_in(region: &str) -> String {
        format!("TileOccupancy.region:{region}")
    }
    pub fn occupancy_of(entity: &Value) -> Result<String, String> {
        Ok(format!("TileOccupancy.entity:{}", scalar(entity)?))
    }
    pub fn armies_of(home: &Value) -> Result<String, String> {
        Ok(format!("ExplorerTroops.owner:{}", scalar(home)?))
    }
    pub fn army_day(entity: &Value) -> Result<String, String> {
        Ok(format!("ArmyDay.entity:{}", scalar(entity)?))
    }
    pub fn army(entity: &Value) -> Result<String, String> {
        Ok(format!("ExplorerTroops.entity:{}", scalar(entity)?))
    }
}

pub fn scope_input_keys(
    model: &str,
    row: &Fact,
    spacing: Option<i64>,
) -> Result<Vec<String>, String> {
    let at = |name: &str| field(row, name);
    let region_of = || spacing.and_then(|spacing| region(at("alt"), at("col"), at("row"), spacing));
    Ok(match model {
        "DeepSite" => vec![lookup::DEEP_SITES.to_string()],
        "HomeAspect" => vec![
            lookup::home_aspect(at("home"))?,
            lookup::aspect_homes(at("aspect"))?,
        ],
        "GarrisonSlot" => vec![lookup::garrisons_at(at("structure_id"))?],
        "ArmyDay" => vec![lookup::army_day(at("explorer_id"))?],
        "PlayerEntry" => vec![lookup::entry_of(at("player"))?],
        "ExplorerTroops" => vec![
            lookup::armies_of(at("owner"))?,
            lookup::army(at("explorer_id"))?,
        ],
        "Structure" => vec![
            lookup::structures_of(at("owner"))?,
            lookup::structure(at("entity_id"))?,
        ],
        "ExpeditionSite" => region_of()
            .map(|region| vec![lookup::sites_in(&region)])
            .unwrap_or_default(),
        "TileOccupancy" => {
            let mut keys = Vec::new();
            if has_single_tile_position(at("entity_id"), at("category")) {
                keys.push(lookup::occupancy_of(at("entity_id"))?);
            }
            if let Some(region) = region_of() {
                keys.push(lookup::occupancy_in(&region));
            }
            keys
        }
        _ => Vec::new(),
    })
}

pub fn index_keys(model: &str, row: &Fact, spacing: Option<i64>) -> Result<Vec<String>, String> {
    let mut keys = scope_input_keys(model, row, spacing)?;
    if let RowKeys::Keys(held) = row_keys(model, row, spacing)? {
        keys.extend(held.into_iter().filter(|key| key != "*"));
    }
    Ok(keys)
}

#[derive(Clone, Copy)]
pub struct ExpeditionRules {
    pub spacing: i64,
    pub calendar: Calendar,
}

impl ExpeditionRules {
    pub fn read(
        slice: Option<&Fact>,
        game: Option<&Fact>,
        settlement: Option<&Fact>,
    ) -> Result<Option<ExpeditionRules>, String> {
        if slice.is_none() && game.is_some() {
            return Err("Game subscription requires its rules".into());
        }
        let Some(slice) = slice else { return Ok(None) };
        let day_unit_seconds = number(field(slice, "day_unit_seconds"));
        if day_unit_seconds == 0 {
            return Ok(None);
        }
        let (Some(game), Some(settlement)) = (game, settlement) else {
            return Err("Expedition scope requires game and settlement rules".into());
        };
        let spacing = number(field(settlement, "spacing"));
        if spacing <= 0 {
            return Err("Expedition scope requires game and settlement rules".into());
        }
        Ok(Some(ExpeditionRules {
            spacing,
            calendar: Calendar {
                seed: crate::values::felt(field(game, "seed")).unwrap_or_default(),
                start_main_at: number(field(game, "start_main_at")),
                end_at: number(field(game, "end_at")),
                scheduled_end_at: number(field(game, "scheduled_end_at")),
                day_unit_seconds,
            },
        }))
    }

    pub fn map_day(&self, timestamp: i64) -> Result<Option<SeasonDay>, String> {
        day_of(&self.calendar, timestamp.min(self.calendar.end_at - 1))
    }

    pub fn realm_site(&self, region_id: i64, timestamp: i64) -> Result<Option<(i64, i64)>, String> {
        self.realm_site_in_layer(region_id, None, 0, timestamp)
    }

    pub fn realm_site_in_layer(
        &self,
        region_id: i64,
        aspect: Option<i64>,
        layer: i64,
        timestamp: i64,
    ) -> Result<Option<(i64, i64)>, String> {
        let layers = TABLES.expedition_layers.len() as i64;
        let column = if layer == TABLES.hollow_depth {
            aspect
        } else {
            Some(region_id)
        };
        Ok(self.map_day(timestamp)?.zip(column).map(|(day, column)| {
            let half = self.spacing.div_euclid(2);
            (
                (column - 1) * self.spacing + half,
                (day.index * layers + layer) * self.spacing + half,
            )
        }))
    }
}

pub fn entity_home_namespace(entity: &Value) -> Result<i64, String> {
    let value = crate::values::felt(entity).ok_or("Invalid home entity id")?;
    let raw = value
        .low_u64()
        .filter(|raw| *raw > 0)
        .ok_or("Invalid home entity id")?;
    Ok(if raw < 0x1_0000_0000 {
        raw as i64
    } else {
        (raw >> 32) as i64
    })
}

pub trait ScopeReader {
    fn read(&self, model: &str, keys: &[String]) -> Result<Vec<ScopeRow>, String>;

    fn homes_of(&self, aspect: &str) -> Result<Vec<Value>, String> {
        view_rows(self, "HomeAspect", &[lookup::aspect_homes(&Value::String(aspect.to_string()))?], None)?.iter().map(|row| row.get("home")).collect()
    }
}

#[derive(Clone)]
pub enum ScopeRow {
    Stored(Arc<Row>),
    Fact(Fact),
}

const VIEW_FACTS: [(&str, &[&str]); 9] = [
    ("PlayerEntry", &["player", "owner"]),
    ("Structure", &["entity_id", "owner", "category", "realm_id"]),
    ("HomeAspect", &["home", "aspect"]),
    ("DeepSite", &["entity_id"]),
    ("ExplorerTroops", &["explorer_id", "owner", "alive"]),
    ("ArmyDay", &["explorer_id", "day"]),
    ("TileOccupancy", &["entity_id", "stands", "region"]),
    ("GarrisonSlot", &["structure_id", "home"]),
    ("ExpeditionSite", &["entity_id", "region"]),
];

pub fn view_facts(model: &str) -> Option<&'static [&'static str]> {
    VIEW_FACTS.iter().find(|(name, _)| *name == model).map(|(_, facts)| *facts)
}

fn view_fact(name: &str, spacing: Option<i64>, member: impl Fn(&str) -> Value) -> Value {
    match name {
        "category" => member("base")["category"].clone(),
        "realm_id" => member("metadata")["realm_id"].clone(),
        "alive" => Value::Bool(crate::values::felt(&member("troops")["count"]).is_some_and(|count| !count.is_zero())),
        "stands" => Value::Bool(has_single_tile_position(&member("entity_id"), &member("category"))),
        "region" => spacing
            .and_then(|spacing| region(&member("alt"), &member("col"), &member("row"), spacing))
            .map_or(Value::Null, Value::String),
        name => member(name),
    }
}

pub fn facts_of(model: &str, row: &Fact, spacing: Option<i64>) -> Result<Option<String>, String> {
    let Some(names) = view_facts(model) else { return Ok(None) };
    let facts: Vec<Value> = names.iter().map(|name| view_fact(name, spacing, |member| field(row, member).clone())).collect();
    Ok(Some(format!("{model}:{}", serde_json::to_string(&facts).map_err(|error| error.to_string())?)))
}

struct ViewRow {
    model: String,
    names: &'static [&'static str],
    spacing: Option<i64>,
    row: ScopeRow,
}

impl ViewRow {
    fn get(&self, name: &str) -> Result<Value, String> {
        if !self.names.contains(&name) {
            return Err(format!("A view reads {} of {}, which its facts do not name", name, self.model));
        }
        Ok(view_fact(name, self.spacing, |member| match &self.row {
            ScopeRow::Stored(row) => row.member(member),
            ScopeRow::Fact(fact) => field(fact, member).clone(),
        }))
    }
}

fn view_rows(reader: &(impl ScopeReader + ?Sized), model: &str, keys: &[String], spacing: Option<i64>) -> Result<Vec<ViewRow>, String> {
    let names = view_facts(model).ok_or_else(|| format!("A view reads {model}, which has no facts"))?;
    Ok(reader.read(model, keys)?.into_iter().map(|row| ViewRow { model: model.to_string(), names, spacing, row }).collect())
}

fn valid_account(account: &str) -> Result<(), String> {
    let felt = Felt::parse(account).ok_or("Invalid gameplay account")?;
    if felt.is_zero() || !felt.is_address() {
        return Err("Invalid gameplay account".into());
    }
    Ok(())
}

fn resolve_owners(
    account: Option<&str>,
    read: &dyn ScopeReader,
) -> Result<BTreeSet<String>, String> {
    let Some(account) = account else {
        return Ok(BTreeSet::new());
    };
    let account_value = Value::String(account.to_string());
    let mut owners = BTreeSet::from([scalar(&account_value)?]);
    for entry in view_rows(read, "PlayerEntry", &[lookup::entry_of(&account_value)?], None)? {
        owners.insert(scalar(&entry.get("owner")?)?);
    }
    Ok(owners)
}

pub fn derive_scope(
    actor: Option<&str>,
    timestamp: i64,
    rules: Option<ExpeditionRules>,
    read: &dyn ScopeReader,
    visit: Option<&str>,
) -> Result<Scope, String> {
    for account in [actor, visit].into_iter().flatten() {
        valid_account(account)?;
    }
    let mut scope = Scope {
        actor: actor.map(str::to_string),
        visit: visit.map(str::to_string),
        expedition: None,
    };
    let Some(rules) = rules else { return Ok(scope) };
    let spacing = rules.spacing;
    let rows = |model: &str, keys: &[String]| view_rows(read, model, keys, Some(spacing));
    let region_of = |entity: &Value| -> Result<Option<String>, String> {
        let positions = rows("TileOccupancy", &[lookup::occupancy_of(entity)?])?;
        let [position] = positions.as_slice() else {
            return Err(format!("Expected one position for scope entity {}", scalar(entity)?));
        };
        Ok(position.get("region")?.as_str().map(str::to_string))
    };
    let map_day = rules.map_day(timestamp)?;
    let today = map_day.map_or(-1, |day| day.index);
    let viewing_owners = resolve_owners(actor.or(visit), read)?;
    let mut owners = viewing_owners.clone();
    owners.extend(resolve_owners(visit, read)?);
    let owner_keys: Vec<String> = owners
        .iter()
        .map(|owner| format!("Structure.owner:{owner}"))
        .collect();
    let mut homes = Vec::new();
    for home in rows("Structure", &owner_keys)? {
        if number(&home.get("category")?) == SCOPE.realm_category {
            homes.push((home.get("entity_id")?, scalar(&home.get("owner")?)?, scalar(&home.get("realm_id")?)?));
        }
    }
    let viewing_homes: Vec<&Value> = homes.iter().filter(|(_, owner, _)| viewing_owners.contains(owner)).map(|(entity, ..)| entity).collect();
    let viewing_realms: BTreeSet<String> = viewing_homes.iter().map(|entity| scalar(entity)).collect::<Result<_, _>>()?;
    let realms: BTreeSet<String> = homes.iter().map(|(entity, ..)| scalar(entity)).collect::<Result<_, _>>()?;
    let realm_traits: BTreeSet<String> = homes.iter().map(|(.., realm)| realm.clone()).collect();
    let mut regions = BTreeSet::new();
    for site in rows("DeepSite", &[lookup::DEEP_SITES.to_string()])? {
        regions.insert(region_of(&site.get("entity_id")?)?.ok_or("Deep site stands on an alternate tile")?);
    }
    let army_keys: Vec<String> = realms
        .iter()
        .map(|realm| format!("ExplorerTroops.owner:{realm}"))
        .collect();
    let mut armies = Vec::new();
    for army in rows("ExplorerTroops", &army_keys)? {
        if army.get("alive")? != Value::Bool(true) {
            continue;
        }
        let explorer = army.get("explorer_id")?;
        let days = rows("ArmyDay", &[lookup::army_day(&explorer)?])?;
        let [day] = days.as_slice() else {
            return Err(format!("Missing army day for scope entity {}", scalar(&explorer)?));
        };
        if number(&day.get("day")?) == today {
            armies.push((explorer, scalar(&army.get("owner")?)?));
        }
    }
    let realm_aspect_keys: Vec<String> = realms
        .iter()
        .map(|realm| format!("HomeAspect.home:{realm}"))
        .collect();
    let memberships = rows("HomeAspect", &realm_aspect_keys)?;
    let aspect_of: HashMap<String, i64> = memberships
        .iter()
        .map(|row| Ok((scalar(&row.get("home")?)?, number(&row.get("aspect")?))))
        .collect::<Result<_, String>>()?;
    for entity in &viewing_homes {
        let namespace = entity_home_namespace(entity)?;
        let aspect = aspect_of.get(&scalar(entity)?).copied();
        for &layer in &TABLES.expedition_layers {
            let site = rules.realm_site_in_layer(namespace, aspect, layer, timestamp)?;
            if let Some((col, row)) = site {
                regions.insert(format!(
                    "{}:{}",
                    col.div_euclid(spacing),
                    row.div_euclid(spacing)
                ));
            }
        }
    }
    for (explorer, _) in armies.iter().filter(|(_, owner)| viewing_realms.contains(owner)) {
        regions.extend(region_of(explorer)?);
    }
    let mut entities: BTreeSet<String> = realms.clone();
    for (explorer, _) in &armies {
        entities.insert(scalar(explorer)?);
    }
    let aspects: BTreeSet<String> = memberships
        .iter()
        .map(|row| scalar(&row.get("aspect")?))
        .collect::<Result<_, _>>()?;
    let region_keys: Vec<String> = regions
        .iter()
        .map(|region| lookup::occupancy_in(region))
        .collect();
    for row in rows("TileOccupancy", &region_keys)? {
        if row.get("stands")? == Value::Bool(true) {
            entities.insert(scalar(&row.get("entity_id")?)?);
        }
    }
    let garrison_keys: Vec<String> = entities
        .iter()
        .map(|entity| format!("GarrisonSlot.site:{entity}"))
        .collect();
    for row in rows("GarrisonSlot", &garrison_keys)? {
        entities.insert(scalar(&row.get("home")?)?);
    }
    let army_entity_keys: Vec<String> = entities
        .iter()
        .map(|entity| format!("ExplorerTroops.entity:{entity}"))
        .collect();
    for row in rows("ExplorerTroops", &army_entity_keys)? {
        entities.insert(scalar(&row.get("owner")?)?);
    }
    let site_keys: Vec<String> = regions
        .iter()
        .map(|region| lookup::sites_in(region))
        .collect();
    for row in rows("ExpeditionSite", &site_keys)? {
        entities.insert(scalar(&row.get("entity_id")?)?);
    }
    scope.expedition = Some(Expedition {
        day: today,
        day_start: map_day.map_or(0, |day| day.start),
        spacing,
        owners,
        realms,
        entities,
        realm_traits,
        aspects,
        regions,
    });
    Ok(scope)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::decode::{Decoded, row_key};
    use crate::fold::Fold;
    use crate::overlay::Overlay;
    use crate::schema::{Registry, registry_without};
    use crate::world::World;
    use serde_json::json;

    const VECTORS: &str = include_str!("../../../packages/core/src/data/realm-layer-vectors.json");

    const GAME: u32 = 1;

    fn held(rows: &[(&'static str, Fact)]) -> (Registry, World) {
        let registry = registry_without(&[]);
        let mut fold = Fold::new(&registry);
        for (name, row) in rows {
            let model = registry.model(name).unwrap();
            let mut row = row.clone();
            row.insert("game_id".into(), json!(GAME));
            let names: Vec<&str> = registry.models[model].keys.iter().map(|key| key.name.as_str()).collect();
            let felts: Vec<Felt> = names.iter().map(|key| crate::values::felt(&row[*key]).unwrap()).collect();
            let (key, value) = row.iter().map(|(name, value)| (name.clone(), value.to_string())).partition(|(name, _)| names.contains(&name.as_str()));
            fold.apply(&registry, &Decoded::Set { model, entity: row_key(&felts).unwrap(), key, value }).unwrap();
        }
        let world = World {
            overlay: Overlay::new(&fold),
            fold,
            confirmed_block: 0,
            confirmed_timestamp: None,
            clock: 0,
            halted: None,
            undecodable_events: 0,
        };
        (registry, world)
    }

    fn scope_at(rules: ExpeditionRules, timestamp: i64, rows: &[(&'static str, Fact)]) -> Scope {
        let (registry, world) = held(rows);
        derive_scope(Some("0xa"), timestamp, Some(rules), &world.reader(&registry, GAME), None).unwrap()
    }

    fn fact(value: Value) -> Fact {
        serde_json::from_value(value).unwrap()
    }

    fn regions(rules: ExpeditionRules, timestamp: i64, rows: Vec<(&'static str, Fact)>) -> BTreeSet<String> {
        scope_at(rules, timestamp, &rows).expedition.unwrap().regions
    }

    fn season_rules(vectors: &Value) -> ExpeditionRules {
        let season = &vectors["season"];
        let release: Value = serde_json::from_str(crate::rules::CURRENT_JSON[0]).unwrap();
        ExpeditionRules::read(
            Some(&fact(json!({ "day_unit_seconds": season["day_unit_seconds"] }))),
            Some(&fact(season.clone())),
            Some(&fact(json!({ "spacing": release["definition"]["settlement"]["spacing"] }))),
        )
        .unwrap()
        .unwrap()
    }

    fn realm(entity: &Value, owner: &str) -> Fact {
        fact(json!({
            "entity_id": entity,
            "owner": owner,
            "base": { "category": SCOPE.realm_category },
            "metadata": { "realm_id": entity },
        }))
    }

    #[test]
    fn a_new_realm_moves_no_players_scope_and_shows_its_rows_to_its_own_aspect_only() {
        let vectors: Value = serde_json::from_str(VECTORS).unwrap();
        let rules = season_rules(&vectors);
        let place = &vectors["places"][0];
        let timestamp = place["timestamp"].as_i64().unwrap();
        let aspect = place["aspect"].as_i64().unwrap();
        let other = *TABLES.aspects.iter().find(|id| **id != aspect).unwrap();
        let membership = |home: &Value, aspect: i64| fact(json!({ "home": home, "aspect": aspect }));
        let mut rows = vec![("Structure", realm(&place["region"], "10")), ("HomeAspect", membership(&place["region"], aspect))];
        let scope = scope_at(rules, timestamp, &rows);
        let inputs = crate::subscription::input_interest(&scope).unwrap();
        let moves = |membership: &Fact| scope_input_keys("HomeAspect", membership, None).unwrap().iter().any(|key| inputs.contains(key));

        let keys = scope.keys().unwrap();
        for (newcomer, settled_under) in [(json!("900000"), other), (json!("900001"), aspect)] {
            let home = realm(&newcomer, "11");
            let joined = membership(&newcomer, settled_under);
            assert!(!moves(&joined));
            rows.extend([("Structure", home.clone()), ("HomeAspect", joined)]);
            assert!(scope_at(rules, timestamp, &rows) == scope);

            let (registry, world) = held(&rows);
            let reader = world.reader(&registry, GAME);
            let is_ally = settled_under == aspect;
            let shown = |model: &str| row_keys_with_allies(model, &home, None, &reader).unwrap().held_by(&keys);
            assert!(shown("Structure"));
            assert_eq!(shown("RealmSkin"), is_ally);
            let stored = stored_keys(&keys, &reader).unwrap();
            assert_eq!(row_in_scope("RealmSkin", &home, &scope, &stored).unwrap(), is_ally);
            let today = scope.expedition.as_ref().unwrap().day;
            for (day, is_today) in [(today, true), (today + 1, false)] {
                let slot = fact(json!({ "structure_id": newcomer, "epoch": day }));
                assert_eq!(row_keys_with_allies("ArmySlot", &slot, None, &reader).unwrap().held_by(&keys), is_ally && is_today);
                assert_eq!(row_in_scope("ArmySlot", &slot, &scope, &stored).unwrap(), is_ally && is_today);
            }
        }
    }

    #[test]
    fn one_look_up_of_an_aspect_finds_its_homes_in_every_table_and_a_day_only_where_it_is_kept() {
        let (home, other, today, tomorrow) = (json!("900001"), json!("900002"), 7, 8);
        let mut rows = Vec::new();
        for (home, aspect) in [(&home, 1), (&other, 2)] {
            rows.extend([("Structure", realm(home, "10")), ("HomeAspect", fact(json!({ "home": home, "aspect": aspect })))]);
            rows.push(("RealmSkin", fact(json!({ "entity_id": home, "family": 3 }))));
            rows.extend([today, tomorrow].map(|day| ("ArmySlot", fact(json!({ "structure_id": home, "slot": 0, "epoch": day })))));
        }
        let (registry, mut world) = held(&rows);
        let models = ["Structure", "RealmSkin", "ArmySlot"].map(|name| registry.model(name).unwrap());
        let entity = |parts: &[&Value]| row_key(&[vec![Felt::from_u64(GAME as u64)], parts.iter().map(|part| crate::values::felt(part).unwrap()).collect()].concat()).unwrap();
        let found = |world: &World, key: &str| -> Vec<(usize, String)> {
            let rows = world.scope_key_rows(&registry, GAME, &HashSet::from([key.to_string()]), &models).unwrap();
            rows.into_iter().map(|(model, row)| (model, row.key.to_string())).collect()
        };
        let slot = entity(&[&home, &json!(today), &json!(0)]);

        assert_eq!(found(&world, "allies:1"), [(models[0], entity(&[&home])), (models[1], entity(&[&home]))]);
        assert_eq!(found(&world, &format!("allies:1@{today}")), [(models[2], slot)]);

        let membership = registry.model("HomeAspect").unwrap();
        let key = vec![("game_id".to_string(), GAME.to_string()), ("home".to_string(), home.to_string())];
        let moved = Decoded::Set { model: membership, entity: entity(&[&home]), key, value: vec![("aspect".to_string(), "2".to_string())] };
        world.fold.apply(&registry, &moved).unwrap();
        assert!(found(&world, "allies:1").is_empty());
        let homes = |model: usize| [&home, &other].map(|home| (model, entity(&[home])));
        assert_eq!(found(&world, "allies:2"), [homes(models[0]), homes(models[1])].concat());
    }

    #[test]
    fn a_row_whose_home_cannot_be_read_fails_loudly() {
        let nameless = fact(json!({ "metadata": { "realm_id": "7" } }));
        let (registry, world) = held(&[]);
        assert!(row_keys_with_allies("RealmSkin", &nameless, None, &world.reader(&registry, GAME)).is_err());
    }

    #[test]
    fn a_realms_scope_holds_the_regions_the_contract_places_its_layers_in() {
        let vectors: Value = serde_json::from_str(VECTORS).unwrap();
        let rules = season_rules(&vectors);
        let places = vectors["places"].as_array().unwrap();
        assert_eq!(places.len(), 16);
        for place in places {
            let region_id = place["region"].to_string();
            let timestamp = place["timestamp"].as_i64().unwrap();
            let home = realm(&place["region"], "10");
            let membership = fact(json!({ "home": region_id, "aspect": place["aspect"] }));
            let held: Vec<String> = place["regions"]
                .as_array()
                .unwrap()
                .iter()
                .map(|at| format!("{}:{}", at[0], at[1]))
                .collect();
            assert_eq!(
                regions(
                    rules,
                    timestamp,
                    vec![("Structure", home.clone()), ("HomeAspect", membership)]
                ),
                held.iter().cloned().collect()
            );
            let hollow = &held[TABLES.hollow_depth as usize];
            assert_eq!(
                regions(rules, timestamp, vec![("Structure", home)]),
                held.iter().filter(|region| *region != hollow).cloned().collect()
            );
        }
    }
}
