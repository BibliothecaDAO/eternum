use serde_json::{Value, json};
use std::collections::{BTreeSet, HashSet};
use std::sync::Arc;

use crate::felt::Felt;
use crate::fold::{Fold, Row};
use crate::schema::{Registry, Scope as ModelScope};
use crate::scope::{self, Scope, ScopeReader, derive_scope, row_in_scope};
use crate::values::{Fact, felt, field};

pub const SNAPSHOT_ROW_LIMIT: usize = 100_000;
const STREAMING_PRIORITY: [&str; 3] = ["TileOpt", "TileOccupancy", "Structure"];

pub struct Halt {
    pub block: u64,
    pub transaction_hash: String,
    pub error: String,
}

pub struct World {
    pub fold: Fold,
    pub confirmed_block: u64,
    pub clock: i64,
    pub halted: Option<Halt>,
    pub undecodable_events: u64,
}

pub enum Refusal {
    Status(u16, Value),
}

struct GameReader<'a> {
    fold: &'a Fold,
    registry: &'a Registry,
    game: u32,
}

impl ScopeReader for GameReader<'_> {
    fn read(&self, model: &str, keys: &[String]) -> Result<Vec<Fact>, String> {
        let index = self
            .registry
            .model(model)
            .ok_or_else(|| format!("Unknown native model {model}"))?;
        Ok(self
            .fold
            .scope_rows(index, self.game, keys)
            .into_iter()
            .map(|row| row.value())
            .collect())
    }
}

fn bad_request(message: impl Into<String>) -> Refusal {
    Refusal::Status(400, json!({ "error": message.into() }))
}

fn owner_of(registry: &Registry, model: usize, game: u32) -> u32 {
    if registry.models[model].scope == ModelScope::Deployment {
        0
    } else {
        game
    }
}

impl World {
    pub fn game_row_count(&self, registry: &Registry, model: &str, game: u32) -> usize {
        match registry.model(model) {
            Some(index) if registry.models[index].scope == ModelScope::Game => {
                self.fold.game_rows(index, game).count()
            }
            Some(index) => self.fold.tables[index].rows.len(),
            None => 0,
        }
    }

    fn snapshot_models(
        &self,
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

    pub fn scope(
        &self,
        registry: &Registry,
        game: u32,
        actor: Option<&str>,
    ) -> Result<Scope, String> {
        let Some(actor) = actor else {
            return Ok(Scope::default());
        };
        let reader = GameReader {
            fold: &self.fold,
            registry,
            game,
        };
        derive_scope(
            Some(actor),
            self.clock,
            self.fold.expedition_rules(game)?,
            &reader,
            None,
        )
    }

    pub fn snapshot(
        &self,
        registry: &Registry,
        game: u32,
        requested: &[String],
        actor: Option<&str>,
        owner: Option<&str>,
    ) -> Result<String, Refusal> {
        if actor.is_none() {
            if requested.is_empty() {
                return Err(Refusal::Status(
                    400,
                    json!({ "error": "snapshot_models_required" }),
                ));
            }
            let rows: usize = requested
                .iter()
                .map(|model| self.game_row_count(registry, model, game))
                .sum();
            if rows > SNAPSHOT_ROW_LIMIT {
                return Err(Refusal::Status(
                    413,
                    json!({ "error": "snapshot_too_large", "rows": rows, "limit": SNAPSHOT_ROW_LIMIT }),
                ));
            }
        }
        let models = self.snapshot_models(registry, requested)?;
        let scope = self.scope(registry, game, actor).map_err(bad_request)?;
        let scope_keys = scope.keys().map_err(bad_request)?;
        let owned = match owner {
            Some(account) => Some(
                self.owned_by(registry, game, account)
                    .map_err(bad_request)?,
            ),
            None => None,
        };
        let mut out = String::with_capacity(1 << 20);
        out.push_str(&format!(
            "{{\"game_id\":\"{game}\",\"confirmed_block\":{},\"models\":[",
            self.confirmed_block
        ));
        for (position, model) in models.iter().enumerate() {
            if position > 0 {
                out.push(',');
            }
            let name = &registry.models[*model].name;
            out.push_str("{\"model\":");
            out.push_str(&serde_json::to_string(name).expect("string"));
            out.push_str(",\"rows\":[");
            let mut first = true;
            for row in self
                .scoped_rows(registry, *model, game, &scope, &scope_keys)
                .map_err(bad_request)?
            {
                let fact = row.value();
                if let Some((account, structures)) = &owned {
                    if !owns(&fact, account, structures) {
                        continue;
                    }
                }
                if !first {
                    out.push(',');
                }
                first = false;
                out.push_str("{\"key\":");
                out.push_str(&serde_json::to_string(&*row.key).expect("string"));
                out.push_str(",\"value\":");
                out.push_str(&row.json);
                out.push('}');
            }
            out.push_str("]}");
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
        let structures = self
            .fold
            .game_rows(structure, game)
            .map(|row| row.value())
            .filter(|fact| felt(field(fact, "owner")) == Some(owner))
            .filter_map(|fact| felt(field(&fact, "entity_id")))
            .collect();
        Ok((owner, structures))
    }

    pub fn expedition_site(&self, registry: &Registry, game: u32, entity: &str) -> Option<String> {
        let model = registry.model("ExpeditionSite")?;
        let entity = Felt::parse(entity)?;
        self.fold
            .game_rows(model, game)
            .find(|row| felt(field(&row.value(), "entity_id")) == Some(entity))
            .map(|row| row.json.to_string())
    }

    pub fn gift_seals(&self, registry: &Registry, game: u32, buyer: Option<Felt>) -> Value {
        let model = registry
            .model("GiftSealPurchase")
            .expect("GiftSealPurchase in schema");
        let mut purchases: Vec<(Felt, Value)> = self
            .fold
            .model_rows(model)
            .map(|row| row.value())
            .filter(|fact| felt(field(fact, "game_id")) == Some(Felt::from_u64(game as u64)))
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

fn owns(fact: &Fact, account: &Felt, structures: &BTreeSet<Felt>) -> bool {
    match fact.get("owner") {
        None => true,
        Some(owner) => {
            felt(owner).is_some_and(|owner| owner == *account || structures.contains(&owner))
        }
    }
}
