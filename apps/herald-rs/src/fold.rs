use serde::Deserialize;
use serde_json::value::RawValue;
use serde_json::{Map, Value};
use std::collections::{BTreeSet, HashMap};
use std::sync::Arc;

use crate::decode::{Decoded, Fields, scalar_field, write_fields};
use crate::felt::Felt;
use crate::schema::{Registry, Scope};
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

pub struct Fold {
    pub tables: Vec<ModelTable>,
    pub invariant_violations: u64,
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
                fold.insert(index, stored);
            }
        }
        Ok(fold)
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
                self.insert(
                    model,
                    Arc::new(Row::new(Arc::from(entity.as_str()), game, key, value)),
                );
            }
            Decoded::Delete { entity, key, .. } => {
                game_of(registry, model, key)?;
                self.remove(model, entity);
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
                self.insert(model, Arc::new(existing.with_member(member, value)));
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
