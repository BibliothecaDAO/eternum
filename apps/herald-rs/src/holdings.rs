use serde_json::Value;
use std::collections::BTreeSet;
use std::sync::Arc;

use crate::decode::row_key;
use crate::felt::Felt;
use crate::fold::{Fold, Row};
use crate::schema::{Registry, Scope as ModelScope};
use crate::scope::{self, Rule, lookup};
use crate::values::felt;

pub const OWNER: &str = "owner";
pub const ASPECT_MEMBERS: &str = "aspect_members";

const HELD_SHARED_MODELS: [&str; 8] = ["HomeAspect", "RaceMember", "GlorySpent", "DeepArmy", "Seal", "AccountGlory", "AccountSkin", "EquippedSkin"];

#[derive(Clone, Copy, PartialEq)]
enum Holder {
    Account,
    Home,
    Army,
    HomeOrArmy,
    RealmTraits,
}

enum Reach {
    Key,
    Index(&'static str),
}

struct Held {
    holder: Holder,
    reach: Reach,
}

pub struct Holdings {
    filter: &'static str,
    accounts: BTreeSet<Felt>,
    homes: BTreeSet<Felt>,
    armies: BTreeSet<Felt>,
    realm_traits: BTreeSet<Felt>,
}

fn holder_of(field: &str) -> Option<Holder> {
    match field {
        "account" => Some(Holder::Account),
        "explorer_id" => Some(Holder::Army),
        "structure_id" | "home" => Some(Holder::Home),
        "entity_id" => Some(Holder::HomeOrArmy),
        "realm_id" => Some(Holder::RealmTraits),
        _ => None,
    }
}

fn first_key(registry: &Registry, model: usize) -> Option<&str> {
    registry.models[model].keys.iter().map(|key| key.name.as_str()).find(|key| *key != "game_id")
}

fn held_by(registry: &Registry, model: usize) -> Option<Held> {
    let name = registry.models[model].name.as_str();
    let first = first_key(registry, model);
    if HELD_SHARED_MODELS.contains(&name) {
        return Some(Held { holder: holder_of(first?)?, reach: Reach::Key });
    }
    let Rule::Keyed { sets, .. } = scope::rule(name) else { return None };
    let (set, fields) = sets.first()?;
    let [held_field] = fields.as_slice() else { return None };
    let holder = if *set == "owners" { Holder::Account } else { holder_of(held_field)? };
    let reach = if first == Some(held_field.as_str()) { Reach::Key } else { Reach::Index(set) };
    Some(Held { holder, reach })
}

fn structures(registry: &Registry) -> Result<usize, String> {
    registry.model("Structure").ok_or_else(|| "Structure is absent from the schema".to_string())
}

fn members(rows: &[&Arc<Row>], name: &str) -> BTreeSet<Felt> {
    rows.iter().filter_map(|row| felt(&row.member(name))).collect()
}

impl Holdings {
    pub fn of_account(fold: &Fold, registry: &Registry, game: u32, account: &str) -> Result<Holdings, String> {
        let account = Felt::parse(account).filter(|owner| !owner.is_zero() && owner.is_address()).ok_or("Invalid owner account")?;
        let owned = fold.scope_rows(structures(registry)?, game, &[lookup::structures_of(&Value::String(account.hex()))?]);
        let homes = members(&owned, "entity_id");
        let armies = match registry.model("ExplorerTroops") {
            Some(model) => {
                let of_homes = homes.iter().map(|home| lookup::armies_of(&Value::String(home.hex()))).collect::<Result<Vec<_>, _>>()?;
                members(&fold.scope_rows(model, game, &of_homes), "explorer_id")
            }
            None => BTreeSet::new(),
        };
        let realm_traits = owned
            .iter()
            .filter_map(|row| row.member("metadata").get("realm_id").and_then(felt))
            .collect();
        Ok(Holdings { filter: OWNER, accounts: BTreeSet::from([account]), homes, armies, realm_traits })
    }

    pub fn of_aspect_members(fold: &Fold, registry: &Registry, game: u32) -> Holdings {
        let homes = registry
            .model("HomeAspect")
            .map(|model| fold.game_rows(model, game).filter_map(|row| felt(&row.member("home"))).collect())
            .unwrap_or_default();
        Holdings { filter: ASPECT_MEMBERS, accounts: BTreeSet::new(), homes, armies: BTreeSet::new(), realm_traits: BTreeSet::new() }
    }

    pub fn filter(&self) -> &'static str {
        self.filter
    }

    pub fn narrows(&self, registry: &Registry, model: usize) -> bool {
        held_by(registry, model).is_some_and(|held| self.filter == OWNER || matches!(held.holder, Holder::Home | Holder::HomeOrArmy))
    }

    pub fn rows<'f>(&self, fold: &'f Fold, registry: &Registry, model: usize, game: u32) -> Result<Vec<&'f Arc<Row>>, String> {
        let held = held_by(registry, model).ok_or_else(|| format!("{} names no holder", registry.models[model].name))?;
        let holders = self.holders(held.holder);
        let is_game_model = registry.models[model].scope == ModelScope::Game;
        let table = if is_game_model { game } else { 0 };
        match held.reach {
            Reach::Key => {
                let mut rows = Vec::new();
                for holder in holders {
                    let key = if is_game_model { vec![Felt::from_u64(game as u64), *holder] } else { vec![*holder] };
                    rows.extend(fold.rows_under(model, table, &row_key(&key)?));
                }
                rows.sort_by(|left, right| left.key.cmp(&right.key));
                Ok(rows)
            }
            Reach::Index(set) => {
                let keys: Vec<String> = holders.map(|holder| format!("{set}:{}", holder.decimal())).collect();
                Ok(fold.scope_rows(model, table, &keys))
            }
        }
    }

    fn holders(&self, holder: Holder) -> Box<dyn Iterator<Item = &Felt> + '_> {
        match holder {
            Holder::Account => Box::new(self.accounts.iter()),
            Holder::Home => Box::new(self.homes.iter()),
            Holder::Army => Box::new(self.armies.iter()),
            Holder::HomeOrArmy => Box::new(self.homes.iter().chain(&self.armies)),
            Holder::RealmTraits => Box::new(self.realm_traits.iter()),
        }
    }
}
