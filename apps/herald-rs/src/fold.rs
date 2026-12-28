use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use serde_json::{Map, Value};
use imbl::{OrdMap, OrdSet};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::ops::Bound;
use std::sync::Arc;

use crate::decode::{Decoded, Fields, scalar_field, write_fields};
use crate::felt::Felt;
use crate::directory_index::DirectoryIndex;
use crate::schema::{Registry, Scope};
use crate::tables::TABLES;
use crate::scope::{self, ExpeditionRules};
use crate::troops::normalize_archived_troops;

const KEPT_WHEN_FINALIZED: [&str; 31] = [
    "GameRegistry",
    "GameRelease",
    "SliceRules",
    "SettlementRules",
    "SettlementProgress",
    "Structure",
    "SettledRealm",
    "RealmSkin",
    "Seal",
    "GiftSealPurchase",
    "TileOccupancy",
    "PlayerEntry",
    "AspectRules",
    "AspectMembers",
    "HomeAspect",
    "RaceMember",
    "Achievement",
    "Renown",
    "GlorySpent",
    "RaceGoal",
    "RaceRules",
    "RaceResult",
    "AspectHyperstructure",
    "ChestRules",
    "LordsBudget",
    "FrontierPrize",
    "LordsWithdrawal",
    "DepositSource",
    "SpendLords",
    "PrincipalWithdrawal",
    "DepositReceipt",
];

struct Named<'n>(&'n str);

impl<'de> serde::de::Visitor<'de> for Named<'_> {
    type Value = Value;

    fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
        formatter.write_str("a stored row")
    }

    fn visit_map<A: serde::de::MapAccess<'de>>(self, mut access: A) -> Result<Self::Value, A::Error> {
        let mut named = Value::Null;
        while let Some(name) = access.next_key::<std::borrow::Cow<'de, str>>()? {
            if name == self.0 {
                named = access.next_value()?;
            } else {
                access.next_value::<serde::de::IgnoredAny>()?;
            }
        }
        Ok(named)
    }
}

pub struct Row {
    pub key: Arc<str>,
    pub game: u32,
    pub json: Box<str>,
    key_end: u32,
}

impl Row {
    fn new(key: Arc<str>, game: u32, key_fields: &Fields, value_fields: &Fields) -> Row {
        let mut json = String::with_capacity(256);
        json.push('{');
        write_fields(&mut json, key_fields);
        let key_end = json.len() as u32;
        if !value_fields.is_empty() {
            if !key_fields.is_empty() {
                json.push(',');
            }
            write_fields(&mut json, value_fields);
        }
        json.push('}');
        Row {
            key,
            game,
            json: json.into_boxed_str(),
            key_end,
        }
    }

    pub fn from_json_parts(key: Arc<str>, game: u32, key_json: &str, value_json: &str) -> Row {
        let key_inner = &key_json[1..key_json.len() - 1];
        let value_inner = &value_json[1..value_json.len() - 1];
        let mut json = String::with_capacity(key_json.len() + value_json.len());
        json.push('{');
        json.push_str(key_inner);
        let key_end = json.len() as u32;
        if !value_inner.is_empty() {
            if !key_inner.is_empty() {
                json.push(',');
            }
            json.push_str(value_inner);
        }
        json.push('}');
        Row {
            key,
            game,
            json: json.into_boxed_str(),
            key_end,
        }
    }

    pub fn key_json(&self) -> String {
        format!("{}}}", &self.json[..self.key_end as usize])
    }

    pub fn value_json(&self) -> String {
        let rest = &self.json[self.key_end as usize..self.json.len() - 1];
        format!("{{{}}}", rest.strip_prefix(',').unwrap_or(rest))
    }

    pub fn value(&self) -> Map<String, Value> {
        match serde_json::from_str(&self.json) {
            Ok(Value::Object(map)) => map,
            _ => unreachable!("stored rows are JSON objects"),
        }
    }

    pub fn member(&self, name: &str) -> Value {
        let mut deserializer = serde_json::Deserializer::from_str(&self.json);
        serde::Deserializer::deserialize_map(&mut deserializer, Named(name)).expect("stored rows are JSON objects")
    }

    fn with_member(&self, member: &str, value: &str) -> Row {
        let mut map = self.value();
        map.insert(
            member.to_string(),
            serde_json::from_str(value).expect("rendered member is JSON"),
        );
        let json = serde_json::to_string(&map).expect("row serializes");
        Row {
            key: self.key.clone(),
            game: self.game,
            json: json.into_boxed_str(),
            key_end: self.key_end,
        }
    }
}

type Table = OrdMap<Arc<str>, Arc<Row>>;

#[derive(Clone)]
pub struct Change {
    pub game: Option<u32>,
    pub model: Arc<str>,
    pub entity: Arc<str>,
    pub row: Option<Arc<Row>>,
}

#[derive(Clone, Default)]
struct ScopeIndex {
    spacing: Option<i64>,
    entries: imbl::HashMap<String, Vec<(usize, OrdSet<Arc<str>>)>>,
}

impl ScopeIndex {
    fn insert(&mut self, model: usize, key: String, entity: Arc<str>) {
        let tables = self.entries.entry(key).or_default();
        match tables.iter_mut().find(|(table, _)| *table == model) {
            Some((_, entities)) => {
                entities.insert(entity);
            }
            None => tables.push((model, OrdSet::unit(entity))),
        }
    }

    fn remove(&mut self, model: usize, key: &str, entity: &str) {
        let Some(tables) = self.entries.get_mut(key) else { return };
        if let Some((_, entities)) = tables.iter_mut().find(|(table, _)| *table == model) {
            entities.remove(entity);
        }
    }

    fn entities(&self, model: usize, key: &str) -> Option<&OrdSet<Arc<str>>> {
        self.entries.get(key)?.iter().find(|(table, _)| *table == model).map(|(_, entities)| entities)
    }
}

pub type KeyedEntities<'f> = HashMap<usize, BTreeSet<&'f Arc<str>>>;

#[derive(Clone)]
struct GameTables {
    tables: Vec<Table>,
    index: ScopeIndex,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Stop {
    pub block: u64,
    pub transaction_hash: String,
    pub error: String,
}

#[derive(Clone)]
pub struct Fold {
    games: OrdMap<u32, GameTables>,
    models: usize,
    pub invariant_violations: u64,
    names: Arc<Vec<Arc<str>>>,
    index_models: Arc<Vec<bool>>,
    rule_models: Vec<usize>,
    kept_when_finalized: Arc<Vec<bool>>,
    evicted: OrdSet<u32>,
    stopped: OrdMap<u32, Stop>,
    resuming: Option<u32>,
    pub directory: DirectoryIndex,
}

#[derive(Deserialize)]
struct CheckpointHeader<'a> {
    version: u32,
    native_schema_identity: Option<String>,
    world_address: String,
    #[serde(borrow)]
    models: Vec<CheckpointModel<'a>>,
    #[serde(default)]
    stopped_games: BTreeMap<u32, Stop>,
}

#[derive(Deserialize)]
struct CheckpointModel<'a> {
    model: String,
    #[serde(borrow)]
    rows: Vec<CheckpointRow<'a>>,
}

#[derive(Deserialize)]
struct CheckpointRow<'a> {
    entity_id: String,
    #[serde(borrow)]
    key: &'a RawValue,
    #[serde(borrow)]
    value: &'a RawValue,
}

fn game_of(registry: &Registry, model: usize, key: &Fields) -> Result<u32, String> {
    if registry.models[model].scope == Scope::Deployment {
        return Ok(0);
    }
    scalar_field(key, "game_id")
        .and_then(|id| id.low_u64())
        .and_then(|id| u32::try_from(id).ok())
        .ok_or_else(|| {
            format!(
                "Game-scoped model {} has no scalar game_id key",
                registry.models[model].name
            )
        })
}

impl Fold {
    pub fn new(registry: &Registry) -> Fold {
        Fold {
            games: OrdMap::new(),
            models: registry.models.len(),
            invariant_violations: 0,
            names: Arc::new(registry.models.iter().map(|model| Arc::from(model.name.as_str())).collect()),
            index_models: Arc::new(registry.models.iter().map(|model| scope::is_index_model(&model.name)).collect()),
            rule_models: TABLES
                .scope_rule_models
                .iter()
                .map(|name| registry.model(name).unwrap_or_else(|| panic!("{name} is absent from the schema")))
                .collect(),
            kept_when_finalized: Arc::new(registry.models.iter().map(|model| KEPT_WHEN_FINALIZED.contains(&model.name.as_str())).collect()),
            evicted: OrdSet::new(),
            stopped: OrdMap::new(),
            resuming: None,
            directory: DirectoryIndex::default(),
        }
    }

    pub fn finalized_games(&self, registry: &Registry) -> Vec<u32> {
        let registry_model = registry.model("GameRegistry").expect("GameRegistry in schema");
        self.model_rows(registry_model).filter(|row| row.member("settled") == Value::Bool(true)).map(|row| row.game).collect()
    }

    pub fn follows(&self, game: Option<u32>) -> bool {
        !game.is_some_and(|game| self.stopped.contains_key(&game)) && (self.resuming.is_none() || self.resuming == game)
    }

    pub fn stops(&self) -> &OrdMap<u32, Stop> {
        &self.stopped
    }

    pub fn stop(&mut self, game: u32, stop: Stop) {
        self.stopped.insert(game, stop);
    }

    pub fn resume_only(&mut self, game: u32) {
        self.stopped.remove(&game);
        self.resuming = Some(game);
    }

    pub fn resume_all(&mut self) {
        self.resuming = None;
    }

    pub fn is_evicted(&self, model: usize, game: u32) -> bool {
        self.evicted.contains(&game) && !self.kept_when_finalized[model]
    }

    pub fn evict_games(&mut self, games: &[u32]) -> Result<(), String> {
        let kept = self.kept_when_finalized.clone();
        for &game in games {
            if self.evicted.contains(&game) {
                continue;
            }
            self.evicted.insert(game);
            let held: Vec<usize> = (0..self.models).filter(|model| !kept[*model] && self.game_row_count(*model, game) > 0).collect();
            if held.is_empty() {
                continue;
            }
            for model in held {
                let rows: Vec<Arc<Row>> = self.game_rows(model, game).cloned().collect();
                for row in rows {
                    self.directory.update(&self.names[model], Some(&row), None);
                }
                self.game_mut(game).tables[model] = Table::new();
            }
            self.rebuild_index(game)?;
        }
        Ok(())
    }

    pub fn restore(registry: &Registry, json: &str) -> Result<Fold, String> {
        let checkpoint: CheckpointHeader =
            serde_json::from_str(json).map_err(|error| error.to_string())?;
        if Felt::parse(&checkpoint.world_address) != Some(registry.world) {
            return Err(format!(
                "Checkpoint world {} does not match",
                checkpoint.world_address
            ));
        }
        if checkpoint.version != 2 {
            return Err("Checkpoint model mismatch; row identity version differs".into());
        }
        let schema = checkpoint.native_schema_identity.as_deref().unwrap_or_default();
        if !registry.schemas.contains(schema) {
            return Err("Checkpoint model mismatch; native schema identity differs".into());
        }
        let restored: BTreeSet<&str> = checkpoint
            .models
            .iter()
            .map(|model| model.model.as_str())
            .collect();
        let expected: BTreeSet<&str> = registry
            .models
            .iter()
            .map(|model| model.name.as_str())
            .collect();
        let grown = schema != registry.schema_identity;
        if !restored.is_subset(&expected) || (!grown && restored != expected) {
            return Err("Checkpoint model mismatch; model sets differ".into());
        }
        let mut fold = Fold::new(registry);
        fold.stopped = checkpoint.stopped_games.into_iter().collect();
        for model in &checkpoint.models {
            let index = registry.model(&model.model).expect("checked model set");
            for row in &model.rows {
                let value = normalize_archived_troops(row.value.get());
                let game = if registry.models[index].scope == Scope::Deployment {
                    0
                } else {
                    let key: Map<String, Value> =
                        serde_json::from_str(row.key.get()).map_err(|e| e.to_string())?;
                    key.get("game_id")
                        .and_then(Value::as_str)
                        .and_then(Felt::parse)
                        .and_then(|id| id.low_u64())
                        .and_then(|id| u32::try_from(id).ok())
                        .ok_or("Game-scoped checkpoint row has no scalar game_id key")?
                };
                let entity: Arc<str> = Arc::from(row.entity_id.as_str());
                let stored = Arc::new(Row::from_json_parts(
                    entity.clone(),
                    game,
                    row.key.get(),
                    &value,
                ));
                fold.directory.update(&registry.models[index].name, None, Some(&stored));
                fold.insert(index, stored);
            }
        }
        let owners: Vec<u32> = fold.games.keys().copied().collect();
        for owner in owners {
            fold.rebuild_index(owner)?;
        }
        Ok(fold)
    }

    pub fn expedition_rules(&self, game: u32) -> Result<Option<ExpeditionRules>, String> {
        let rule = |name: &str| {
            let model = self.rule_models.iter().copied().find(|model| &*self.names[*model] == name)?;
            self.game_rows(model, game).next().map(|row| row.value())
        };
        ExpeditionRules::read(rule("SliceRules").as_ref(), rule("GameRegistry").as_ref(), rule("SettlementRules").as_ref())
    }

    fn rebuild_index(&mut self, owner: u32) -> Result<(), String> {
        let spacing = if owner == 0 {
            None
        } else {
            self.expedition_rules(owner)?.map(|rules| rules.spacing)
        };
        let mut index = ScopeIndex {
            spacing,
            entries: imbl::HashMap::new(),
        };
        if let Some(game) = self.games.get(&owner) {
            for (model, table) in game.tables.iter().enumerate() {
                if !self.index_models[model] {
                    continue;
                }
                for row in table.values() {
                    for index_key in scope::index_keys(&self.names[model], &row.value(), spacing)? {
                        index.insert(model, index_key, row.key.clone());
                    }
                }
            }
        }
        self.game_mut(owner).index = index;
        Ok(())
    }

    fn game_mut(&mut self, game: u32) -> &mut GameTables {
        let models = self.models;
        self.games.entry(game).or_insert_with(|| GameTables {
            tables: vec![Table::new(); models],
            index: ScopeIndex::default(),
        })
    }

    fn index_row(&mut self, model: usize, row: &Row, add: bool) -> Result<(), String> {
        if !self.index_models[model] {
            return Ok(());
        }
        let names = self.names.clone();
        let index = &mut self.game_mut(row.game).index;
        for index_key in scope::index_keys(&names[model], &row.value(), index.spacing)? {
            if add {
                index.insert(model, index_key, row.key.clone());
            } else {
                index.remove(model, &index_key, &row.key);
            }
        }
        Ok(())
    }

    fn put(&mut self, model: usize, row: Arc<Row>) -> Result<(), String> {
        let previous = self.current(model, row.game, &row.key).cloned();
        self.directory.update(&self.names[model], previous.as_deref(), Some(&row));
        if let Some(previous) = previous {
            self.index_row(model, &previous, false)?;
        }
        self.index_row(model, &row, true)?;
        let game = row.game;
        self.insert(model, row);
        self.refresh_rules(model, game)
    }

    fn take(&mut self, model: usize, game: u32, entity: &str) -> Result<(), String> {
        let Some(previous) = self.current(model, game, entity).cloned() else {
            return Ok(());
        };
        self.directory.update(&self.names[model], Some(&previous), None);
        self.index_row(model, &previous, false)?;
        self.game_mut(game).tables[model].remove(entity);
        self.refresh_rules(model, game)
    }

    fn refresh_rules(&mut self, model: usize, game: u32) -> Result<(), String> {
        if game == 0 || !self.rule_models.contains(&model) {
            return Ok(());
        }
        let spacing = self
            .expedition_rules(game)
            .ok()
            .flatten()
            .map(|rules| rules.spacing);
        if self.games.get(&game).is_some_and(|tables| tables.index.spacing == spacing) {
            return Ok(());
        }
        self.rebuild_index(game)
    }

    pub fn scope_entities(&self, model: usize, game: u32, keys: &[String]) -> BTreeSet<&Arc<str>> {
        let mut entities = BTreeSet::new();
        let Some(tables) = self.games.get(&game) else {
            return entities;
        };
        for key in keys {
            if let Some(found) = tables.index.entities(model, key) {
                entities.extend(found.iter());
            }
        }
        entities
    }

    pub fn scope_rows(&self, model: usize, game: u32, keys: &[String]) -> Vec<&Arc<Row>> {
        self.rows_of(model, game, &self.scope_entities(model, game, keys))
    }

    pub fn keyed_entities<'k>(&self, game: u32, keys: impl IntoIterator<Item = &'k String>) -> KeyedEntities<'_> {
        let mut keyed = KeyedEntities::new();
        let Some(tables) = self.games.get(&game) else {
            return keyed;
        };
        for (model, entities) in keys.into_iter().filter_map(|key| tables.index.entries.get(key)).flatten() {
            keyed.entry(*model).or_default().extend(entities.iter());
        }
        keyed
    }

    pub fn rows_of(&self, model: usize, game: u32, entities: &BTreeSet<&Arc<str>>) -> Vec<&Arc<Row>> {
        let Some(tables) = self.games.get(&game) else {
            return Vec::new();
        };
        entities.iter().filter_map(|entity| tables.tables[model].get(*entity)).collect()
    }

    pub fn rows_under(&self, model: usize, game: u32, key: &str) -> Vec<&Arc<Row>> {
        let Some(tables) = self.games.get(&game) else {
            return Vec::new();
        };
        let table = &tables.tables[model];
        let prefix = format!("{key}:");
        let longer = table.range::<_, str>((Bound::Included(prefix.as_str()), Bound::Unbounded)).take_while(|(longer, _)| longer.starts_with(&prefix));
        table.get(key).into_iter().chain(longer.map(|(_, row)| row)).collect()
    }

    fn insert(&mut self, model: usize, row: Arc<Row>) {
        self.game_mut(row.game).tables[model].insert(row.key.clone(), row);
    }

    pub fn current(&self, model: usize, game: u32, entity: &str) -> Option<&Arc<Row>> {
        self.games.get(&game)?.tables[model].get(entity)
    }

    pub fn table_keys<'f>(&'f self, model: usize, game: u32, start: Bound<&str>) -> impl Iterator<Item = &'f Arc<str>> {
        self.games.get(&game).into_iter().flat_map(move |tables| tables.tables[model].range::<_, str>((start, Bound::Unbounded)).map(|(key, _)| key))
    }

    pub fn indexed_keys<'f>(&'f self, model: usize, game: u32, index: &str, start: Bound<&str>) -> impl Iterator<Item = &'f Arc<str>> {
        self.games
            .get(&game)
            .and_then(|tables| tables.index.entities(model, index))
            .into_iter()
            .flat_map(move |keys| keys.range::<_, str>((start, Bound::Unbounded)))
    }

    pub fn game_rows(&self, model: usize, game: u32) -> impl Iterator<Item = &Arc<Row>> {
        self.games.get(&game).into_iter().flat_map(move |tables| tables.tables[model].values())
    }

    pub fn model_rows(&self, model: usize) -> impl Iterator<Item = &Arc<Row>> {
        self.games.values().flat_map(move |tables| tables.tables[model].values())
    }

    pub fn model_name(&self, model: usize) -> Arc<str> {
        self.names[model].clone()
    }

    pub fn game_row_count(&self, model: usize, game: u32) -> usize {
        self.games.get(&game).map_or(0, |tables| tables.tables[model].len())
    }

    pub fn model_row_count(&self, model: usize) -> usize {
        self.games.values().map(|tables| tables.tables[model].len()).sum()
    }

    pub fn shares_rows(&self, other: &Fold) -> bool {
        self.games.ptr_eq(&other.games)
    }

    pub fn retained_rows(&self) -> usize {
        (0..self.models).map(|model| self.model_row_count(model)).sum()
    }

    pub fn apply(&mut self, registry: &Registry, decoded: &Decoded) -> Result<Option<Change>, String> {
        if !self.follows(decoded.game(registry)) {
            return Ok(None);
        }
        if let Decoded::Unreadable { reason, .. } = decoded {
            return Err(reason.clone());
        }
        if let Decoded::Event { name, game, entity, fields, .. } = decoded {
            let entity: Arc<str> = Arc::from(entity.as_str());
            let row = Row::new(entity.clone(), game.unwrap_or(0), &Vec::new(), fields);
            return Ok(Some(Change { game: *game, model: Arc::from(name.as_str()), entity, row: Some(Arc::new(row)) }));
        }
        let model = decoded.model().expect("a store event names its model");
        let (entity, key) = match decoded {
            Decoded::Set { entity, key, .. } | Decoded::Delete { entity, key, .. } | Decoded::Member { entity, key, .. } => (entity, key),
            Decoded::Event { .. } | Decoded::Unreadable { .. } => unreachable!("handled above"),
        };
        let game = game_of(registry, model, key)?;
        if registry.models[model].scope != Scope::Deployment && self.is_evicted(model, game) {
            return Ok(None);
        }
        let previous = self.current(model, game, entity).cloned();
        let row = match decoded {
            Decoded::Set { value, .. } => Some(Arc::new(Row::new(Arc::from(entity.as_str()), game, key, value))),
            Decoded::Delete { .. } if previous.is_none() => return Ok(None),
            Decoded::Delete { .. } => None,
            Decoded::Member { member, value, .. } => {
                let Some(existing) = &previous else {
                    self.invariant_violations += 1;
                    eprintln!(
                        "{}",
                        serde_json::json!({
                            "event": "herald_invariant_violation",
                            "model": registry.models[model].name,
                            "entityId": entity,
                            "reason": "write to a row the fold does not hold",
                        })
                    );
                    return Ok(None);
                };
                Some(Arc::new(existing.with_member(member, value)))
            }
            Decoded::Event { .. } | Decoded::Unreadable { .. } => unreachable!("handled above"),
        };
        match &row {
            Some(row) => self.put(model, row.clone())?,
            None => self.take(model, game, entity)?,
        }
        let deployment = registry.models[model].scope == Scope::Deployment;
        Ok(Some(Change {
            game: (!deployment).then_some(game),
            model: self.names[model].clone(),
            entity: Arc::from(entity.as_str()),
            row,
        }))
    }

    pub fn checkpoint_json(&self, registry: &Registry) -> String {
        let mut out = String::with_capacity(160 * 1024 * 1024);
        out.push_str("{\"version\":2,\"native_schema_identity\":");
        out.push_str(&serde_json::to_string(&registry.schema_identity).expect("string"));
        out.push_str(",\"world_address\":\"");
        registry.world.write_hex(&mut out);
        out.push_str("\",\"models\":[");
        for (index, model) in registry.models.iter().enumerate() {
            if index > 0 {
                out.push(',');
            }
            out.push_str("{\"model\":");
            out.push_str(&serde_json::to_string(&model.name).expect("string"));
            out.push_str(",\"rows\":[");
            for (position, row) in self.model_rows(index).enumerate() {
                if position > 0 {
                    out.push(',');
                }
                out.push_str("{\"entity_id\":");
                out.push_str(&serde_json::to_string(&*row.key).expect("string"));
                out.push_str(",\"key\":");
                out.push_str(&row.key_json());
                out.push_str(",\"value\":");
                out.push_str(&row.value_json());
                out.push('}');
            }
            out.push_str("]}");
        }
        out.push(']');
        if !self.stopped.is_empty() {
            out.push_str(",\"stopped_games\":");
            out.push_str(&serde_json::to_string(&self.stopped.iter().collect::<BTreeMap<_, _>>()).expect("stops are JSON"));
        }
        out.push('}');
        out
    }
}
