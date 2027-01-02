pub use herald::fold::{Change, Row, Stop};
use herald::stream::Batch;
use serde_json::Value;
use imbl::{OrdMap, OrdSet};
use std::collections::{BTreeSet, HashMap};
use std::ops::Bound;
use std::sync::Arc;

use crate::decode::Decoded;
use crate::rules::{ReleaseDefinitions, restore_release_rules, changes_rules};
use crate::directory_index::DirectoryIndex;
use crate::schema::Registry;
use crate::tables::TABLES;
use crate::scope::{self, ExpeditionRules};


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

type Table = OrdMap<Arc<str>, Arc<Row>>;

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

#[derive(Clone)]
pub struct Fold {
    games: OrdMap<u32, GameTables>,
    models: usize,
    names: Arc<Vec<Arc<str>>>,
    index_models: Arc<Vec<bool>>,
    rule_models: Vec<usize>,
    kept_when_finalized: Arc<Vec<bool>>,
    evicted: OrdSet<u32>,
    stopped: OrdMap<u32, Stop>,
    pub directory: DirectoryIndex,
}

impl Fold {
    pub fn new(registry: &Registry) -> Fold {
        Fold {
            games: OrdMap::new(),
            models: registry.models.len(),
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
            directory: DirectoryIndex::default(),
        }
    }

    pub fn finalized_games(&self, registry: &Registry) -> Vec<u32> {
        let registry_model = registry.model("GameRegistry").expect("GameRegistry in schema");
        self.model_rows(registry_model).filter(|row| row.member("settled") == Value::Bool(true)).map(|row| row.game).collect()
    }

    pub fn follows(&self, game: Option<u32>) -> bool {
        game.is_none_or(|id| !self.stopped.contains_key(&id))
    }

    pub fn stops(&self) -> &OrdMap<u32, Stop> {
        &self.stopped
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

    pub fn index(registry: &Registry, definitions: &ReleaseDefinitions, view: &herald::fold::Fold) -> Result<Self, String> {
        let mut fold = Self::new(registry);
        fold.stopped = view.stopped_games().clone().into_iter().collect();
        for (index, model) in registry.models.iter().enumerate() {
            for row in view.rows(index, None) {
                fold.directory.update(&model.name, None, Some(row));
                fold.insert(index, row.clone());
            }
        }
        restore_release_rules(registry, definitions, &mut fold)?;
        let owners: Vec<u32> = fold.games.keys().copied().collect();
        for owner in owners {
            fold.rebuild_index(owner)?;
        }
        Ok(fold)
    }

    pub fn update(&mut self, batch: &Batch, definitions: &ReleaseDefinitions) -> Result<Vec<Change>, String> {
        let mut keys = BTreeSet::new();
        for event in batch.transactions.iter().flat_map(|tx| &tx.events) {
            let decoded = event.decoded.as_ref();
            let (model, entity) = match decoded {
                Decoded::Set { model, entity, .. } | Decoded::Member { model, entity, .. } | Decoded::Delete { model, entity, .. } => (*model,entity),
                _ => continue,
            };
            let game = decoded.game(&batch.registry);
            if game.is_some_and(|id| batch.stopped_games().contains_key(&id)) {
                continue;
            }
            if batch.registry.models[model].name == "GameOverrides" && !matches!(decoded,Decoded::Set {..}) {
                return Err("GameOverrides must be an immutable launch fact".into());
            }
            keys.insert((model, game.unwrap_or(0), entity.as_str(), matches!(decoded, Decoded::Set { .. })));
        }
        self.update_keys(&batch.registry, definitions, &batch.view, keys)
    }

    pub fn catch_up<'a>(&mut self, registry: &Registry, definitions: &ReleaseDefinitions, view: &herald::fold::Fold, changes: impl Iterator<Item=&'a Change>) -> Result<(),String> {
        let keys = changes.filter_map(|change| {
            let model = registry.model(&change.model)?;
            Some((model, change.game.unwrap_or(0), change.entity.as_ref(), change.row.is_some()))
        }).collect();
        self.update_keys(registry, definitions, view, keys)?;
        Ok(())
    }

    fn update_keys(&mut self, registry: &Registry, definitions: &ReleaseDefinitions, view: &herald::fold::Fold, keys: BTreeSet<(usize,u32,&str,bool)>) -> Result<Vec<Change>, String> {
        self.stopped = view.stopped_games().clone().into_iter().collect();
        let mut rules_changed = BTreeSet::new();
        for (model,game,entity,set) in keys {
            if self.is_evicted(model,game) { continue; }
            match view.current(model,game,entity) {
                Some(row) => {
                    if set && changes_rules(&registry.models[model].name) { rules_changed.insert(game); }
                    self.put(model,row.clone())?;
                }
                None => self.take(model,game,entity)?,
            }
        }
        let mut changes = Vec::new();
        for game in rules_changed {
            crate::rules::apply_release_rules(registry, definitions, self, crate::felt::Felt::from_u64(game.into()), &mut changes)?;
        }
        Ok(changes)
    }

    pub fn changed_rules(&self, shown: &Self, registry: &Registry, game: u32) -> Vec<Change> {
        let mut changes = Vec::new();
        for (index, model) in registry.models.iter().enumerate().filter(|(_, model)| model.derived) {
            let keys: BTreeSet<_> = self.game_rows(index, game).chain(shown.game_rows(index, game)).map(|row| &row.key).collect();
            for key in keys {
                let row = self.current(index, game, key);
                if row.map(|r| &r.json) != shown.current(index, game, key).map(|r| &r.json) {
                    changes.push(Change { game: Some(game), model: Arc::from(model.name.as_str()), entity: key.clone(), row: row.cloned() });
                }
            }
        }
        changes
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
        let game = decoded.game(registry);
        let owner = game.unwrap_or(0);
        let (model, entity, row) = match decoded {
            Decoded::Set { model, entity, key, value } => {
                let row = Arc::new(Row::from_json_parts(Arc::from(entity.as_str()), owner, &fields_json(key), &fields_json(value)));
                self.put(*model, row.clone())?;
                (*model, entity, Some(row))
            }
            Decoded::Delete {model, entity, ..} => {
                self.take(*model, owner, entity)?;
                (*model, entity, None)
            }
            _ => return Err("Expected a derived row".into()),
        };
        Ok(Some(Change { game, model: self.names[model].clone(), entity: Arc::from(entity.as_str()), row }))
    }
}

fn fields_json(fields: &crate::decode::Fields) -> String {
    let mut json = String::from("{");
    crate::decode::write_fields(&mut json, fields);
    json.push('}');
    json
}
