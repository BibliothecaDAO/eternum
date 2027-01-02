use serde_json::Value;
use std::cell::OnceCell;
use std::collections::{HashMap, HashSet};

use crate::felt::Felt;
use crate::schema::Registry;
use crate::scope::{self, ExpeditionRules, Rule, Scope, ScopeReader, ScopeRow, derive_scope, row_in_scope, scope_input_keys, stored_keys};
use crate::values::{Fact, felt, field};

pub enum Miss {
    Unknown,
    Fault(String),
}

pub type Read<T> = Result<T, Miss>;

impl From<String> for Miss {
    fn from(message: String) -> Miss {
        Miss::Fault(message)
    }
}

pub fn unknown<T>() -> Read<T> {
    Err(Miss::Unknown)
}

pub type Keys<'k> = [(&'k str, Felt)];

pub struct FactStore<'r> {
    registry: &'r Registry,
    game: u32,
    actor: String,
    timestamp: i64,
    rows: HashMap<String, Vec<Fact>>,
    scope: OnceCell<Result<(Scope, HashSet<String>), String>>,
}

fn matches(row: &Fact, keys: &Keys) -> bool {
    keys.iter().all(|(name, value)| felt(field(row, name)) == Some(*value))
}

fn key_fact(keys: &Keys) -> Fact {
    keys.iter().map(|(name, value)| (name.to_string(), Value::String(value.hex()))).collect()
}

impl<'r> FactStore<'r> {
    pub fn new(registry: &'r Registry, game: u32, actor: &str, timestamp: i64) -> FactStore<'r> {
        FactStore { registry, game, actor: actor.to_string(), timestamp, rows: HashMap::new(), scope: OnceCell::new() }
    }

    pub fn add(&mut self, model: &str, rows: impl IntoIterator<Item = Fact>) {
        self.rows.entry(model.to_string()).or_default().extend(rows);
    }

    pub fn get(&self, model: &str, keys: &Keys) -> Option<&Fact> {
        self.rows.get(model)?.iter().find(|row| matches(row, keys))
    }

    pub fn require(&self, model: &str, keys: &Keys) -> Read<&Fact> {
        self.get(model, keys).ok_or_else(|| Miss::Fault(format!("Missing native {model} row")))
    }

    pub fn in_game(&self, model: &str) -> impl Iterator<Item = &Fact> {
        self.rows.get(model).into_iter().flatten()
    }

    fn subscription_scope(&self) -> Read<&(Scope, HashSet<String>)> {
        let derived = self.scope.get_or_init(|| {
            let first = |model: &str| self.in_game(model).next();
            let rules = ExpeditionRules::read(first("SliceRules"), first("GameRegistry"), first("SettlementRules"))?;
            let reader = StoreReader { store: self, rules };
            let scope = derive_scope(Some(&self.actor), self.timestamp, rules, &reader, None)?;
            let keys = stored_keys(&scope.keys()?, &reader)?;
            Ok((scope, keys))
        });
        derived.as_ref().map_err(|_| Miss::Unknown)
    }

    fn inside(&self, model: &str, keys: &Keys) -> Read<bool> {
        if keys.iter().any(|(name, value)| *name == "game_id" && *value != Felt::from_u64(self.game as u64)) {
            return unknown();
        }
        let row = key_fact(keys);
        if matches!(scope::rule(model), Rule::Keyed { .. }) {
            let (scope, scope_keys) = self.subscription_scope()?;
            return Ok(row_in_scope(model, &row, scope, scope_keys)?);
        }
        let scope = Scope { actor: Some(self.actor.clone()), visit: None, expedition: None };
        Ok(row_in_scope(model, &row, &scope, &scope.keys()?)?)
    }

    pub fn absence_known(&self, model: &str, keys: &Keys) -> Read<()> {
        if self.inside(model, keys)? { Ok(()) } else { unknown() }
    }

    pub fn present_or_absent(&self, model: &str, keys: &Keys) -> Read<Option<&Fact>> {
        match self.get(model, keys) {
            Some(row) => Ok(Some(row)),
            None => self.absence_known(model, keys).map(|()| None),
        }
    }

    pub fn require_or_absent(&self, model: &str, keys: &Keys) -> Read<Fact> {
        if let Some(row) = self.get(model, keys) {
            return Ok(row.clone());
        }
        let index = self.registry.model(model).ok_or_else(|| format!("Unknown native model {model}"))?;
        let Some(absence) = self.registry.models[index].absence.as_ref().filter(|absence| absence.value == "zero" || absence.value == "unused") else {
            return unknown();
        };
        self.absence_known(model, keys)?;
        if let Some(parent) = &absence.parent {
            let parent_keys: Vec<(&str, Felt)> = absence
                .parent_keys
                .iter()
                .filter_map(|(name, child)| {
                    let child = child.as_str()?;
                    keys.iter().find(|(key, _)| *key == child).map(|(_, value)| (name.as_str(), *value))
                })
                .collect();
            let beyond = matches!(scope::rule(model), Rule::Shared) && matches!(self.inside(parent, &parent_keys), Ok(false));
            if self.get(parent, &parent_keys).is_none() && !beyond {
                return unknown();
            }
        }
        if absence.value == "unused" {
            return unknown();
        }
        Ok(key_fact(keys))
    }
}

struct StoreReader<'s, 'r> {
    store: &'s FactStore<'r>,
    rules: Option<ExpeditionRules>,
}

impl ScopeReader for StoreReader<'_, '_> {
    fn read(&self, model: &str, keys: &[String]) -> Result<Vec<ScopeRow>, String> {
        let spacing = self.rules.map(|rules| rules.spacing);
        let wanted: HashSet<&String> = keys.iter().collect();
        let mut found = Vec::new();
        for row in self.store.in_game(model) {
            if scope_input_keys(model, row, spacing)?.iter().any(|key| wanted.contains(key)) {
                found.push(ScopeRow::Fact(row.clone()));
            }
        }
        Ok(found)
    }
}
