use serde_json::{Value, json};
use std::collections::{BTreeSet, HashSet};
use std::sync::Arc;

use crate::decode::row_key;
use crate::felt::Felt;
use crate::fold::{Fold, Row};
use crate::overlay::Overlay;
use crate::schema::{Registry, Scope as ModelScope};
use crate::scope::{self, Scope, ScopeReader, ScopeRow, derive_scope, row_in_scope};
use crate::tables::TABLES;
use crate::values::{Fact, felt, field};

const STREAMING_PRIORITY: [&str; 3] = ["TileOpt", "TileOccupancy", "Structure"];

#[derive(Clone)]
pub struct Halt {
    pub block: u64,
    pub transaction_hash: String,
    pub error: String,
}

#[derive(Clone)]
pub struct World {
    pub fold: Fold,
    pub confirmed_block: u64,
    pub confirmed_timestamp: Option<i64>,
    pub overlay: Overlay,
    pub clock: i64,
    pub halted: Option<Halt>,
    pub undecodable_events: u64,
}

pub type ModelRows<'a> = Vec<(usize, Vec<&'a Arc<Row>>)>;

pub enum Refusal {
    Status(u16, Value),
}

struct GameReader<'a> {
    fold: &'a Fold,
    registry: &'a Registry,
    game: u32,
}

impl GameReader<'_> {
    fn model(&self, model: &str) -> Result<usize, String> {
        self.registry.model(model).ok_or_else(|| format!("Unknown native model {model}"))
    }
}

impl ScopeReader for GameReader<'_> {
    fn key_member(&self, model: &str, keys: &[String], member: &str) -> Result<Vec<Value>, String> {
        let index = self.model(model)?;
        let names = &self.registry.models[index].keys;
        let position = names.iter().position(|key| key.name == member).ok_or_else(|| format!("{member} is not a key of {model}"))?;
        self.fold
            .scope_entities(index, self.game, keys)
            .into_iter()
            .map(|entity| {
                let felts: Vec<&str> = entity.split(':').collect();
                match felts.len() == names.len() {
                    true => Ok(Value::String(felts[position].to_string())),
                    false => Err(format!("{model} has a key wider than one felt")),
                }
            })
            .collect()
    }

    fn read(&self, model: &str, keys: &[String]) -> Result<Vec<ScopeRow>, String> {
        let index = self.model(model)?;
        Ok(self
            .fold
            .scope_rows(index, self.game, keys)
            .into_iter()
            .map(|row| ScopeRow::Stored(row.clone()))
            .collect())
    }
}

pub fn finalized(game: u32, models: &[&str]) -> String {
    format!("Game {game} is finalized; its review snapshot holds {}", models.join(", "))
}

pub fn is_finalized(error: &str) -> bool {
    error.starts_with("Game ") && error.contains(" is finalized; its review snapshot holds ")
}

fn refusal_text(refusal: Refusal) -> String {
    let Refusal::Status(_, body) = refusal;
    body.to_string()
}

fn bad_request(message: impl Into<String>) -> Refusal {
    Refusal::Status(400, json!({ "error": message.into() }))
}

fn snapshot_models(
    registry: &Registry,
    requested: &[String],
) -> Result<Vec<usize>, Refusal> {
    let client: Vec<usize> = (0..registry.models.len())
        .filter(|index| scope::is_client_model(&registry.models[*index].name))
        .collect();
    let chosen: Vec<usize> = if requested.is_empty() {
        client
    } else {
        let available: HashSet<&str> = client
            .iter()
            .map(|index| registry.models[*index].name.as_str())
            .collect();
        let mut missing: Vec<&str> = Vec::new();
        for model in requested {
            if !available.contains(model.as_str()) && !missing.contains(&model.as_str()) {
                missing.push(model);
            }
        }
        if !missing.is_empty() {
            return Err(bad_request(format!(
                "Unknown snapshot models: {}",
                missing.join(", ")
            )));
        }
        client
            .into_iter()
            .filter(|index| requested.contains(&registry.models[*index].name))
            .collect()
    };
    let rank = |index: &usize| {
        STREAMING_PRIORITY
            .iter()
            .position(|name| *name == registry.models[*index].name)
            .unwrap_or(STREAMING_PRIORITY.len())
    };
    let mut ordered = chosen;
    ordered.sort_by_key(rank);
    Ok(ordered)
}

pub fn review_rows<'a>(fold: &'a Fold, registry: &'a Registry, game: u32) -> Vec<(&'a str, Vec<&'a Arc<Row>>)> {
    let models = snapshot_models(registry, &[]).unwrap_or_else(|_| unreachable!("every client model is available"));
    models
        .into_iter()
        .map(|model| (&*registry.models[model].name, fold.game_rows(model, owner_of(registry, model, game)).collect()))
        .collect()
}

fn owner_of(registry: &Registry, model: usize, game: u32) -> u32 {
    if registry.models[model].scope == ModelScope::Deployment {
        0
    } else {
        game
    }
}

impl World {
    pub fn preconfirmed(&self) -> World {
        World { fold: self.overlay.fold.clone(), ..self.clone() }
    }

    pub fn game_row_count(&self, registry: &Registry, model: &str, game: u32) -> usize {
        match registry.model(model) {
            Some(index) if registry.models[index].scope == ModelScope::Game => {
                self.fold.game_row_count(index, game)
            }
            Some(index) => self.fold.model_row_count(index),
            None => 0,
        }
    }

    pub fn refuse_evicted(&self, registry: &Registry, game: u32, models: &[usize]) -> Result<(), String> {
        let evicted: Vec<&str> = models
            .iter()
            .filter(|model| registry.models[**model].scope == ModelScope::Game && self.fold.is_evicted(**model, game))
            .map(|model| registry.models[*model].name.as_str())
            .collect();
        if evicted.is_empty() { Ok(()) } else { Err(finalized(game, &evicted)) }
    }

    pub fn scope(
        &self,
        registry: &Registry,
        game: u32,
        actor: Option<&str>,
    ) -> Result<Scope, String> {
        match actor {
            Some(actor) => self.stream_scope(registry, game, Some(actor), None),
            None => Ok(Scope::default()),
        }
    }

    pub fn stream_scope(
        &self,
        registry: &Registry,
        game: u32,
        actor: Option<&str>,
        visit: Option<&str>,
    ) -> Result<Scope, String> {
        let reader = GameReader {
            fold: &self.fold,
            registry,
            game,
        };
        derive_scope(actor, self.clock, self.fold.expedition_rules(game)?, &reader, visit)
    }

    pub fn has_game(&self, registry: &Registry, game: u32) -> bool {
        registry
            .model("GameRegistry")
            .is_some_and(|model| self.fold.game_row_count(model, game) > 0)
    }

    pub fn scope_snapshot(
        &self,
        registry: &Registry,
        game: u32,
        scope: &Scope,
        only: Option<&[usize]>,
    ) -> Result<ModelRows<'_>, String> {
        let keys = scope.keys()?;
        let models: Vec<usize> = match only {
            Some(only) => snapshot_models(registry, &[]).map_err(refusal_text)?.into_iter().filter(|model| only.contains(model)).collect(),
            None => snapshot_models(registry, &[]).map_err(refusal_text)?,
        };
        self.refuse_evicted(registry, game, &models)?;
        models
            .into_iter()
            .map(|model| Ok((model, self.scoped_rows(registry, model, game, scope, &keys)?)))
            .collect()
    }

    pub fn scope_key_rows(&self, registry: &Registry, game: u32, keys: &HashSet<String>, models: &[usize]) -> Result<Vec<(usize, &Arc<Row>)>, String> {
        self.refuse_evicted(registry, game, models)?;
        let lookups: Vec<String> = keys.iter().cloned().collect();
        Ok(models
            .iter()
            .flat_map(|&model| {
                self.fold.scope_rows(model, owner_of(registry, model, game), &lookups).into_iter().map(move |row| (model, row))
            })
            .collect())
    }

    pub fn snapshot(
        &self,
        registry: &Registry,
        game: u32,
        requested: &[String],
        actor: Option<&str>,
        owner: Option<&str>,
        aspect_members: bool,
    ) -> Result<String, Refusal> {
        if actor.is_none() {
            if requested.is_empty() {
                return Err(Refusal::Status(
                    400,
                    json!({ "error": "snapshot_models_required" }),
                ));
            }
            let homes = self.game_row_count(registry, "HomeAspect", game);
            let rows: usize = requested
                .iter()
                .map(|model| {
                    let count = self.game_row_count(registry, model, game);
                    if aspect_members && keyed_by_entity(registry, model) { count.min(homes) } else { count }
                })
                .sum();
            if rows > TABLES.limits.snapshot_rows {
                return Err(Refusal::Status(
                    413,
                    json!({ "error": "snapshot_too_large", "rows": rows, "limit": TABLES.limits.snapshot_rows }),
                ));
            }
        }
        let models = snapshot_models(registry, requested)?;
        self.refuse_evicted(registry, game, &models).map_err(|message| {
            Refusal::Status(409, json!({ "error": "game_finalized", "game_id": game.to_string(), "message": message }))
        })?;
        let scope = self.scope(registry, game, actor).map_err(bad_request)?;
        let scope_keys = scope.keys().map_err(bad_request)?;
        let owned = match owner {
            Some(account) => Some(
                self.owned_by(registry, game, account)
                    .map_err(bad_request)?,
            ),
            None => None,
        };
        let members = aspect_members.then(|| self.aspect_homes(registry, game));
        let mut out = format!("{{\"game_id\":\"{game}\",\"confirmed_block\":{},\"models\":[", self.confirmed_block);
        for (position, model) in models.iter().enumerate() {
            if position > 0 {
                out.push(',');
            }
            let rows = self.scoped_rows(registry, *model, game, &scope, &scope_keys).map_err(bad_request)?;
            let homes = members.as_ref().filter(|_| keyed_by_entity(registry, &registry.models[*model].name));
            let held = rows
                .into_iter()
                .filter(|row| owned.as_ref().is_none_or(|(account, structures)| owns(&row.value(), account, structures)))
                .filter(|row| homes.is_none_or(|homes| felt(field(&row.value(), "entity_id")).is_some_and(|entity| homes.contains(&entity))));
            write_model_rows(&mut out, &registry.models[*model].name, held);
        }
        out.push_str("]}");
        Ok(out)
    }

    fn scoped_rows(
        &self,
        registry: &Registry,
        model: usize,
        game: u32,
        scope: &Scope,
        keys: &HashSet<String>,
    ) -> Result<Vec<&Arc<Row>>, String> {
        let name = &registry.models[model].name;
        let owner = owner_of(registry, model, game);
        if scope.expedition.is_some() && scope::is_scoped_model(name, true) {
            let lookups: Vec<String> = keys.iter().cloned().collect();
            let mut rows = self.fold.scope_rows(model, owner, &lookups);
            rows.sort_by(|left, right| left.key.cmp(&right.key));
            return Ok(rows);
        }
        let mut held = Vec::new();
        for row in self.fold.game_rows(model, owner) {
            if row_in_scope(name, &row.value(), scope, keys)? {
                held.push(row);
            }
        }
        Ok(held)
    }

    fn aspect_homes(&self, registry: &Registry, game: u32) -> BTreeSet<Felt> {
        registry
            .model("HomeAspect")
            .map(|model| self.fold.game_rows(model, game).filter_map(|row| felt(field(&row.value(), "home"))).collect())
            .unwrap_or_default()
    }

    fn owned_by(
        &self,
        registry: &Registry,
        game: u32,
        account: &str,
    ) -> Result<(Felt, BTreeSet<Felt>), String> {
        let owner = Felt::parse(account)
            .filter(|owner| !owner.is_zero() && owner.is_address())
            .ok_or("Invalid owner account")?;
        let structure = registry
            .model("Structure")
            .ok_or("Structure is absent from the schema")?;
        let owned = [scope::lookup::structures_of(&Value::String(owner.hex()))?];
        let structures = self
            .fold
            .scope_rows(structure, game, &owned)
            .into_iter()
            .filter_map(|row| felt(field(&row.value(), "entity_id")))
            .collect();
        Ok((owner, structures))
    }

    pub fn expedition_site(&self, registry: &Registry, game: u32, entity: &str) -> Option<String> {
        let model = registry.model("ExpeditionSite")?;
        let key = row_key(&[Felt::from_u64(game as u64), Felt::parse(entity)?]).ok()?;
        self.fold.current(model, game, &key).map(|row| row.json.to_string())
    }

    pub fn gift_seals(&self, registry: &Registry, game: u32, buyer: Option<Felt>) -> Value {
        let model = registry
            .model("GiftSealPurchase")
            .expect("GiftSealPurchase in schema");
        let mut purchases: Vec<(Felt, Value)> = self
            .fold
            .game_rows(model, game)
            .map(|row| row.value())
            .filter(|fact| buyer.is_none_or(|buyer| felt(field(fact, "buyer")) == Some(buyer)))
            .map(|fact| {
                let id = felt(field(&fact, "id")).unwrap_or_default();
                let buyer = felt(field(&fact, "buyer")).unwrap_or_default();
                (id, json!({ "id": id.decimal(), "buyer": buyer.hex() }))
            })
            .collect();
        purchases.sort_by_key(|purchase| purchase.0);
        json!({
            "confirmed_block": self.confirmed_block,
            "game_id": game.to_string(),
            "purchases": purchases.into_iter().map(|(_, purchase)| purchase).collect::<Vec<_>>(),
        })
    }
}

fn write_model_rows<'r>(out: &mut String, name: &str, rows: impl Iterator<Item = &'r Arc<Row>>) {
    out.push_str("{\"model\":");
    out.push_str(&serde_json::to_string(name).expect("string"));
    out.push_str(",\"rows\":");
    write_rows(out, rows);
    out.push('}');
}

pub fn write_rows<'r>(out: &mut String, rows: impl Iterator<Item = &'r Arc<Row>>) {
    out.push('[');
    for (position, row) in rows.enumerate() {
        if position > 0 {
            out.push(',');
        }
        out.push_str("{\"key\":");
        out.push_str(&serde_json::to_string(&*row.key).expect("string"));
        out.push_str(",\"value\":");
        out.push_str(&row.json);
        out.push('}');
    }
    out.push(']');
}

fn keyed_by_entity(registry: &Registry, model: &str) -> bool {
    registry
        .model(model)
        .is_some_and(|index| registry.models[index].keys.iter().any(|key| key.name == "entity_id"))
}

fn owns(fact: &Fact, account: &Felt, structures: &BTreeSet<Felt>) -> bool {
    match fact.get("owner") {
        None => true,
        Some(owner) => {
            felt(owner).is_some_and(|owner| owner == *account || structures.contains(&owner))
        }
    }
}
