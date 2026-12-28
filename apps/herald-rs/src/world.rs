use serde_json::{Value, json};
use std::collections::HashSet;
use std::sync::Arc;

use crate::decode::row_key;
use crate::felt::Felt;
use crate::fold::{Fold, KeyedEntities, Row};
use crate::holdings::Holdings;
use crate::overlay::Overlay;
use crate::schema::{Registry, Scope as ModelScope};
use crate::scope::{self, ReachRead, Reaches, Scope, ScopeReader, ScopeRow, derive_scope, lookup, read_reach, row_in_scope, stored_keys};
use crate::tables::TABLES;
use crate::values::{felt, field};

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

pub struct GameReader<'a> {
    fold: &'a Fold,
    registry: &'a Registry,
    game: u32,
    reaches: Option<&'a Reaches>,
}

impl<'a> GameReader<'a> {
    pub fn sharing(self, reaches: &'a Reaches) -> GameReader<'a> {
        GameReader { reaches: Some(reaches), ..self }
    }

    fn model(&self, model: &str) -> Result<usize, String> {
        self.registry.model(model).ok_or_else(|| format!("Unknown native model {model}"))
    }
}

impl ScopeReader for GameReader<'_> {
    fn homes_of(&self, aspect: &str) -> Result<Vec<Value>, String> {
        let index = self.model("HomeAspect")?;
        let names = &self.registry.models[index].keys;
        let position = names.iter().position(|key| key.name == "home").ok_or("HomeAspect is not kept by its home")?;
        self.fold
            .scope_entities(index, self.game, &[lookup::aspect_homes(&Value::String(aspect.to_string()))?])
            .into_iter()
            .map(|entity| {
                let felts: Vec<&str> = entity.split(':').collect();
                match felts.len() == names.len() {
                    true => Ok(Value::String(felts[position].to_string())),
                    false => Err("HomeAspect has a key wider than one felt".into()),
                }
            })
            .collect()
    }

    fn reach(&self, region: &str, day: i64, spacing: i64) -> ReachRead {
        match self.reaches {
            Some(reaches) => reaches.once(self.game, region, day, || read_reach(self, region, day, spacing)),
            None => read_reach(self, region, day, spacing),
        }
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

fn refuse_unnarrowed(registry: &Registry, game: u32, models: &[usize], filters: &[Holdings]) -> Result<(), Refusal> {
    for filter in filters {
        let refused: Vec<&str> = models.iter().filter(|model| !filter.narrows(registry, **model)).map(|model| registry.models[*model].name.as_str()).collect();
        if let Some(first) = refused.first() {
            return Err(Refusal::Status(
                400,
                json!({
                    "error": "filter_not_applicable",
                    "filter": filter.filter(),
                    "models": refused,
                    "instead": format!("Read these models without {}, or a page at a time from /games/{game}/query?model={first}", filter.filter()),
                }),
            ));
        }
    }
    Ok(())
}

fn snapshot_models(
    registry: &Registry,
    requested: &[String],
) -> Result<Vec<usize>, Refusal> {
    let chosen: Vec<usize> = if requested.is_empty() {
        models_that(registry, |model| scope::is_streamed(model, true))
    } else {
        let answered = models_that(registry, scope::is_answered);
        let available: HashSet<&str> = answered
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
        answered
            .into_iter()
            .filter(|index| requested.contains(&registry.models[*index].name))
            .collect()
    };
    Ok(by_streaming_priority(registry, chosen))
}

fn models_that(registry: &Registry, fit: fn(&str) -> bool) -> Vec<usize> {
    (0..registry.models.len()).filter(|index| fit(&registry.models[*index].name)).collect()
}

fn by_streaming_priority(registry: &Registry, mut models: Vec<usize>) -> Vec<usize> {
    let rank = |index: &usize| {
        STREAMING_PRIORITY
            .iter()
            .position(|name| *name == registry.models[*index].name)
            .unwrap_or(STREAMING_PRIORITY.len())
    };
    models.sort_by_key(rank);
    models
}

pub fn review_rows<'a>(fold: &'a Fold, registry: &'a Registry, game: u32) -> Vec<(&'a str, Vec<&'a Arc<Row>>)> {
    by_streaming_priority(registry, models_that(registry, scope::is_answered))
        .into_iter()
        .map(|model| (&*registry.models[model].name, fold.game_rows(model, owner_of(registry, model, game)).collect()))
        .collect()
}

fn key_rows<'f>(fold: &'f Fold, registry: &Registry, game: u32, keys: &HashSet<String>, models: &[usize]) -> Vec<(usize, &'f Arc<Row>)> {
    let keyed = KeyedRows::under(fold, registry, game, keys);
    models.iter().flat_map(|&model| keyed.of_model(model).into_iter().map(move |row| (model, row))).collect()
}

fn owner_of(registry: &Registry, model: usize, game: u32) -> u32 {
    if registry.models[model].scope == ModelScope::Deployment {
        0
    } else {
        game
    }
}

struct KeyedRows<'w, 'r> {
    fold: &'w Fold,
    registry: &'r Registry,
    game: u32,
    of_game: KeyedEntities<'w>,
    of_deployment: KeyedEntities<'w>,
}

impl<'w, 'r> KeyedRows<'w, 'r> {
    fn under(fold: &'w Fold, registry: &'r Registry, game: u32, stored: &HashSet<String>) -> KeyedRows<'w, 'r> {
        KeyedRows { fold, registry, game, of_game: fold.keyed_entities(game, stored), of_deployment: fold.keyed_entities(0, stored) }
    }

    fn of_model(&self, model: usize) -> Vec<&'w Arc<Row>> {
        let owner = owner_of(self.registry, model, self.game);
        let keyed = if owner == self.game { &self.of_game } else { &self.of_deployment };
        keyed.get(&model).map_or_else(Vec::new, |entities| self.fold.rows_of(model, owner, entities))
    }
}

impl World {
    pub fn preconfirmed(&self) -> World {
        World { fold: self.overlay.fold.clone(), ..self.clone() }
    }

    pub fn refuse_evicted(&self, registry: &Registry, game: u32, models: &[usize]) -> Result<(), String> {
        let evicted: Vec<&str> = models
            .iter()
            .filter(|model| registry.models[**model].scope == ModelScope::Game && self.fold.is_evicted(**model, game))
            .map(|model| registry.models[*model].name.as_str())
            .collect();
        if evicted.is_empty() { Ok(()) } else { Err(finalized(game, &evicted)) }
    }

    pub fn refuse_finalized(&self, registry: &Registry, game: u32) -> Result<(), String> {
        self.refuse_evicted(registry, game, &snapshot_models(registry, &[]).map_err(refusal_text)?)
    }

    pub fn scope(
        &self,
        registry: &Registry,
        game: u32,
        actor: Option<&str>,
    ) -> Result<Scope, String> {
        match actor {
            Some(actor) => self.stream_scope(&self.reader(registry, game), Some(actor), None),
            None => Ok(Scope::default()),
        }
    }

    pub fn stream_scope(&self, reader: &GameReader, actor: Option<&str>, visit: Option<&str>) -> Result<Scope, String> {
        derive_scope(actor, self.clock, self.fold.expedition_rules(reader.game)?, reader, visit)
    }

    pub fn reader<'a>(&'a self, registry: &'a Registry, game: u32) -> GameReader<'a> {
        GameReader { fold: &self.fold, registry, game, reaches: None }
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
        let keys = stored_keys(&scope.keys()?, &self.reader(registry, game))?;
        let models: Vec<usize> = match only {
            Some(only) => snapshot_models(registry, &[]).map_err(refusal_text)?.into_iter().filter(|model| only.contains(model)).collect(),
            None => snapshot_models(registry, &[]).map_err(refusal_text)?,
        };
        self.refuse_evicted(registry, game, &models)?;
        let keyed = KeyedRows::under(&self.fold, registry, game, &keys);
        Ok(models.into_iter().map(|model| (model, self.scoped_rows(model, scope, &keyed))).collect())
    }

    pub fn scope_key_rows(&self, registry: &Registry, game: u32, keys: &HashSet<String>, models: &[usize]) -> Result<Vec<(usize, &Arc<Row>)>, String> {
        self.refuse_evicted(registry, game, models)?;
        Ok(key_rows(&self.fold, registry, game, &stored_keys(keys, &self.reader(registry, game))?, models))
    }

    pub fn shown_key_rows(&self, registry: &Registry, game: u32, keys: &HashSet<String>, models: &[usize]) -> Result<Vec<(usize, &Arc<Row>)>, String> {
        let shown = &self.overlay.shown;
        let now = |model: usize, shown: &Arc<Row>| self.overlay.fold.current(model, owner_of(registry, model, game), &shown.key);
        let keys = stored_keys(keys, &GameReader { fold: shown, registry, game, reaches: None })?;
        Ok(key_rows(shown, registry, game, &keys, models).into_iter().map(|(model, shown)| (model, now(model, shown).unwrap_or(shown))).collect())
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
        if actor.is_none() && requested.is_empty() {
            return Err(Refusal::Status(400, json!({ "error": "snapshot_models_required" })));
        }
        let models = snapshot_models(registry, requested)?;
        self.refuse_evicted(registry, game, &models).map_err(|message| {
            Refusal::Status(409, json!({ "error": "game_finalized", "game_id": game.to_string(), "message": message }))
        })?;
        let mut filters = Vec::new();
        if let Some(account) = owner {
            filters.push(Holdings::of_account(&self.fold, registry, game, account).map_err(bad_request)?);
        }
        if aspect_members {
            filters.push(Holdings::of_aspect_members(&self.fold, registry, game));
        }
        refuse_unnarrowed(registry, game, &models, &filters)?;
        let scope = self.scope(registry, game, actor).map_err(bad_request)?;
        let scope_keys = scope.keys().and_then(|keys| stored_keys(&keys, &self.reader(registry, game))).map_err(bad_request)?;
        let keyed = KeyedRows::under(&self.fold, registry, game, &scope_keys);
        let held = models
            .iter()
            .map(|model| Ok((*model, self.snapshot_rows(*model, &scope, &scope_keys, &keyed, &filters)?)))
            .collect::<Result<ModelRows, String>>()
            .map_err(bad_request)?;
        let rows: usize = held.iter().map(|(_, rows)| rows.len()).sum();
        if actor.is_none() && rows > TABLES.limits.snapshot_rows {
            return Err(Refusal::Status(413, json!({ "error": "snapshot_too_large", "rows": rows, "limit": TABLES.limits.snapshot_rows })));
        }
        let mut out = format!("{{\"game_id\":\"{game}\",\"confirmed_block\":{},\"models\":[", self.confirmed_block);
        for (position, (model, rows)) in held.iter().enumerate() {
            if position > 0 {
                out.push(',');
            }
            write_model_rows(&mut out, &registry.models[*model].name, rows.iter().copied());
        }
        out.push_str("]}");
        Ok(out)
    }

    fn snapshot_rows<'w>(
        &'w self,
        model: usize,
        scope: &Scope,
        scope_keys: &HashSet<String>,
        keyed: &KeyedRows<'w, '_>,
        filters: &[Holdings],
    ) -> Result<Vec<&'w Arc<Row>>, String> {
        let (registry, game) = (keyed.registry, keyed.game);
        let Some((first, others)) = filters.split_first() else {
            return Ok(self.scoped_rows(model, scope, keyed));
        };
        let mut rows = first.rows(&self.fold, registry, model, game)?;
        for filter in others {
            let held: HashSet<&str> = filter.rows(&self.fold, registry, model, game)?.into_iter().map(|row| &*row.key).collect();
            rows.retain(|row| held.contains(&*row.key));
        }
        if !scope::narrows_rows(&registry.models[model].name, scope) {
            return Ok(rows);
        }
        let mut in_scope = Vec::new();
        for row in rows {
            if row_in_scope(&registry.models[model].name, &row.value(), scope, scope_keys)? {
                in_scope.push(row);
            }
        }
        Ok(in_scope)
    }

    fn scoped_rows<'w>(&'w self, model: usize, scope: &Scope, keyed: &KeyedRows<'w, '_>) -> Vec<&'w Arc<Row>> {
        if !scope::narrows_rows(&keyed.registry.models[model].name, scope) {
            return self.fold.game_rows(model, owner_of(keyed.registry, model, keyed.game)).collect();
        }
        keyed.of_model(model)
    }

    pub fn expedition_site(&self, registry: &Registry, game: u32, entity: &str) -> Option<String> {
        let model = registry.model("ExpeditionSite")?;
        let key = row_key(&[Felt::from_u64(game as u64), Felt::parse(entity)?]).ok()?;
        let mut site = self.fold.current(model, game, &key)?.value();
        site.insert("guard_category".into(), self.site_guard_category(registry, game, entity));
        Some(Value::Object(site).to_string())
    }

    fn site_guard_category(&self, registry: &Registry, game: u32, entity: &str) -> Value {
        let row = || {
            let model = registry.model("Guard")?;
            let slot = Felt::from_u64(0);
            let key = row_key(&[Felt::from_u64(game as u64), Felt::parse(entity)?, slot]).ok()?;
            self.fold.current(model, game, &key)
        };
        row().map_or(Value::Null, |guard| guard.member("troops")["category"].clone())
    }

    pub fn gift_seals(&self, registry: &Registry, game: u32, buyer: Option<Felt>) -> Value {
        let model = registry
            .model("GiftSealPurchase")
            .expect("GiftSealPurchase in schema");
        let rows = match buyer {
            Some(buyer) => self.fold.scope_rows(model, game, &[format!("owners:{}", buyer.decimal())]),
            None => self.fold.game_rows(model, game).collect(),
        };
        let mut purchases: Vec<(Felt, Value)> = rows
            .into_iter()
            .map(|row| row.value())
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
