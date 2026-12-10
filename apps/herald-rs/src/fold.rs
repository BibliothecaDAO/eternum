use serde::Deserialize;
use serde_json::value::RawValue;
use serde_json::{Map, Value};
use std::collections::{BTreeSet, HashMap};
use std::sync::Arc;

use crate::decode::{Decoded, Fields, scalar_field, write_fields};
use crate::felt::Felt;
use crate::directory_index::DirectoryIndex;
use crate::schema::{Registry, Scope};
use crate::scope::{self, ExpeditionRules};
use crate::troops::normalize_archived_troops;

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

    fn from_json_parts(key: Arc<str>, game: u32, key_json: &str, value_json: &str) -> Row {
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

pub struct ModelTable {
    pub rows: HashMap<Arc<str>, Arc<Row>>,
    pub order: BTreeSet<(u32, Arc<str>)>,
}

struct ScopeIndex {
    spacing: Option<i64>,
    entries: HashMap<(usize, String), BTreeSet<Arc<str>>>,
}

pub struct Fold {
    pub tables: Vec<ModelTable>,
    pub invariant_violations: u64,
    names: Vec<String>,
    index_models: Vec<bool>,
    rule_models: [usize; 3],
    indexes: HashMap<u32, ScopeIndex>,
    pub directory: DirectoryIndex,
}

#[derive(Deserialize)]
struct CheckpointHeader<'a> {
    version: u32,
    native_schema_identity: Option<String>,
    world_address: String,
    #[serde(borrow)]
    models: Vec<CheckpointModel<'a>>,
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
            tables: registry
                .models
                .iter()
                .map(|_| ModelTable {
                    rows: HashMap::new(),
                    order: BTreeSet::new(),
                })
                .collect(),
            invariant_violations: 0,
            names: registry
                .models
                .iter()
                .map(|model| model.name.clone())
                .collect(),
            index_models: registry
                .models
                .iter()
                .map(|model| scope::is_index_model(&model.name))
                .collect(),
            rule_models: ["SliceRules", "GameRegistry", "SettlementRules"]
                .map(|name| registry.model(name).expect("rule model in schema")),
            indexes: HashMap::new(),
            directory: DirectoryIndex::default(),
        }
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
        if checkpoint.native_schema_identity.as_deref() != Some(registry.schema_identity.as_str()) {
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
        if restored != expected {
            return Err("Checkpoint model mismatch; model sets differ".into());
        }
        let mut fold = Fold::new(registry);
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
        let owners: BTreeSet<u32> = fold
            .tables
            .iter()
            .flat_map(|table| table.order.iter().map(|(game, _)| *game))
            .collect();
        for owner in owners {
            fold.rebuild_index(owner)?;
        }
        Ok(fold)
    }

    pub fn expedition_rules(&self, game: u32) -> Result<Option<ExpeditionRules>, String> {
        let [slice, registry, settlement] = self
            .rule_models
            .map(|model| self.game_rows(model, game).next().map(|row| row.value()));
        ExpeditionRules::read(slice.as_ref(), registry.as_ref(), settlement.as_ref())
    }

    fn rebuild_index(&mut self, owner: u32) -> Result<(), String> {
        let spacing = if owner == 0 {
            None
        } else {
            self.expedition_rules(owner)?.map(|rules| rules.spacing)
        };
        let mut index = ScopeIndex {
            spacing,
            entries: HashMap::new(),
        };
        for (model, table) in self.tables.iter().enumerate() {
            if !self.index_models[model] {
                continue;
            }
            for (_, key) in table
                .order
                .range((owner, Arc::from(""))..)
                .take_while(|(game, _)| *game == owner)
            {
                let row = &table.rows[key];
                for index_key in scope::index_keys(&self.names[model], &row.value(), spacing)? {
                    index
                        .entries
                        .entry((model, index_key))
                        .or_default()
                        .insert(row.key.clone());
                }
            }
        }
        self.indexes.insert(owner, index);
        Ok(())
    }

    fn index_row(&mut self, model: usize, row: &Row, add: bool) -> Result<(), String> {
        if !self.index_models[model] {
            return Ok(());
        }
        let Some(index) = self.indexes.get_mut(&row.game) else {
            return Ok(());
        };
        for index_key in scope::index_keys(&self.names[model], &row.value(), index.spacing)? {
            if add {
                index
                    .entries
                    .entry((model, index_key))
                    .or_default()
                    .insert(row.key.clone());
            } else if let Some(entities) = index.entries.get_mut(&(model, index_key)) {
                entities.remove(&row.key);
            }
        }
        Ok(())
    }

    fn put(&mut self, model: usize, row: Arc<Row>) -> Result<(), String> {
        let previous = self.current(model, &row.key).cloned();
        self.directory.update(&self.names[model], previous.as_deref(), Some(&row));
        if let Some(previous) = previous {
            self.index_row(model, &previous, false)?;
        } else {
            self.indexes.entry(row.game).or_insert_with(|| ScopeIndex {
                spacing: None,
                entries: HashMap::new(),
            });
        }
        self.index_row(model, &row, true)?;
        let game = row.game;
        self.insert(model, row);
        self.refresh_rules(model, game)
    }

    fn take(&mut self, model: usize, entity: &str) -> Result<(), String> {
        let Some(previous) = self.current(model, entity).cloned() else {
            return Ok(());
        };
        self.directory.update(&self.names[model], Some(&previous), None);
        self.index_row(model, &previous, false)?;
        self.remove(model, entity);
        self.refresh_rules(model, previous.game)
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
        if self
            .indexes
            .get(&game)
            .is_some_and(|index| index.spacing == spacing)
        {
            return Ok(());
        }
        self.rebuild_index(game)
    }

    pub fn scope_rows(&self, model: usize, game: u32, keys: &[String]) -> Vec<&Arc<Row>> {
        let Some(index) = self.indexes.get(&game) else {
            return Vec::new();
        };
        let mut entities: BTreeSet<&Arc<str>> = BTreeSet::new();
        for key in keys {
            if let Some(found) = index.entries.get(&(model, key.clone())) {
                entities.extend(found.iter());
            }
        }
        entities
            .into_iter()
            .filter_map(|entity| self.tables[model].rows.get(entity))
            .collect()
    }

    fn insert(&mut self, model: usize, row: Arc<Row>) {
        let table = &mut self.tables[model];
        let previous = table.rows.insert(row.key.clone(), row.clone());
        if let Some(previous) = &previous {
            if previous.game != row.game {
                table.order.remove(&(previous.game, previous.key.clone()));
            }
        }
        table.order.insert((row.game, row.key.clone()));
    }

    fn remove(&mut self, model: usize, entity: &str) {
        let table = &mut self.tables[model];
        if let Some(previous) = table.rows.remove(entity) {
            table.order.remove(&(previous.game, previous.key.clone()));
        }
    }

    pub fn current(&self, model: usize, entity: &str) -> Option<&Arc<Row>> {
        self.tables[model].rows.get(entity)
    }

    pub fn game_rows(&self, model: usize, game: u32) -> impl Iterator<Item = &Arc<Row>> {
        let table = &self.tables[model];
        let start: Arc<str> = Arc::from("");
        table
            .order
            .range((game, start)..)
            .take_while(move |(owner, _)| *owner == game)
            .map(move |(_, key)| &table.rows[key])
    }

    pub fn model_rows(&self, model: usize) -> impl Iterator<Item = &Arc<Row>> {
        let table = &self.tables[model];
        table.order.iter().map(move |(_, key)| &table.rows[key])
    }

    pub fn retained_rows(&self) -> usize {
        self.tables.iter().map(|table| table.rows.len()).sum()
    }

    pub fn apply(&mut self, registry: &Registry, decoded: &Decoded) -> Result<(), String> {
        let Some(model) = decoded.model() else {
            return Ok(());
        };
        match decoded {
            Decoded::Set {
                entity, key, value, ..
            } => {
                let game = game_of(registry, model, key)?;
                self.put(
                    model,
                    Arc::new(Row::new(Arc::from(entity.as_str()), game, key, value)),
                )?;
            }
            Decoded::Delete { entity, key, .. } => {
                game_of(registry, model, key)?;
                self.take(model, entity)?;
            }
            Decoded::Member {
                entity,
                key,
                member,
                value,
                ..
            } => {
                game_of(registry, model, key)?;
                let Some(existing) = self.current(model, entity).cloned() else {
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
                    return Ok(());
                };
                self.put(model, Arc::new(existing.with_member(member, value)))?;
            }
            Decoded::Event => {}
        }
        Ok(())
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
        out.push_str("]}");
        out
    }
}
