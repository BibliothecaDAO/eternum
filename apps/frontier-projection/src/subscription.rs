use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::days::day_of;
use crate::fold::Row;
use crate::home_ring::{HomeRing, RING_MODEL};
use crate::live::Head;
use crate::schema::Registry;
use crate::world::{GameReader, World};
use crate::scope::{self, ExpeditionRules, Reach, Reaches, Rule, Scope, entity_inputs, facts_of, lookup, scope_input_keys, stands_without_day, view_facts};
use crate::stream::{Body, DelRow, Diff, SetRow};
use crate::tables::TABLES;


pub struct View<'a> {
    pub head: &'a Head,
    pub registry: &'a Registry,
    pub ring: &'a HomeRing,
    pub reaches: Reaches,
}

pub type Snapshot = Vec<(Arc<str>, Vec<SetRow>)>;

impl View<'_> {
    fn timestamp(&self) -> i64 {
        self.head.world.clock
    }

    fn world(&self, preconfirmed: bool) -> &World {
        if preconfirmed { &self.head.preconfirmed } else { &self.head.world }
    }

    pub fn scope(&self, game: u32, actor: Option<&str>, visit: Option<&str>) -> Result<Scope, String> {
        self.head.preconfirmed.stream_scope(&self.reader(game), actor, visit)
    }

    pub fn reader(&self, game: u32) -> GameReader<'_> {
        self.head.preconfirmed.reader(self.registry, game).sharing(&self.reaches)
    }

    fn shows(&self, game: u32, row: &SetRow, held: &HeldScope) -> Result<bool, String> {
        match scope::holds_without_keys(&row.model, &held.scope) {
            Some(shown) => Ok(shown),
            None => Ok(row.keys(held.scope.expedition.as_ref().map(|expedition| expedition.spacing), &self.reader(game))?.held_by(|key| held.holds(key))),
        }
    }

    fn rules(&self, game: u32) -> Result<Option<ExpeditionRules>, String> {
        self.head.preconfirmed.fold.expedition_rules(game)
    }

    pub fn spacing(&self, game: u32) -> Result<Option<i64>, String> {
        Ok(self.rules(game)?.map(|rules| rules.spacing))
    }

    fn scope_valid_until(&self, game: u32, timestamp: i64) -> Result<i64, String> {
        let Some(rules) = self.rules(game)? else {
            return Ok(i64::MAX);
        };
        let start = rules.calendar.start_main_at;
        let rollover = match day_of(&rules.calendar, timestamp)? {
            Some(day) => day.end,
            None if timestamp < start => start,
            None => i64::MAX,
        };
        Ok(if timestamp < start { start.min(rollover) } else { rollover })
    }

    fn set_row(&self, model: usize, row: &Arc<Row>) -> SetRow {
        SetRow::new(self.head.world.fold.model_name(model), row.clone())
    }

    fn snapshot(&self, game: u32, scope: &Scope, only: Option<&[usize]>, preconfirmed: bool) -> Result<Snapshot, String> {
        Ok(self
            .world(preconfirmed)
            .scope_snapshot(self.registry, game, scope, only)?
            .into_iter()
            .map(|(model, rows)| (self.head.world.fold.model_name(model), rows.iter().map(|row| self.set_row(model, row)).collect()))
            .collect())
    }

    fn scope_key_rows(&self, game: u32, keys: &HashSet<String>, models: &[usize]) -> Result<Vec<SetRow>, String> {
        Ok(self
            .head
            .preconfirmed
            .scope_key_rows(self.registry, game, keys, models)?
            .into_iter()
            .map(|(model, row)| self.set_row(model, row))
            .collect())
    }

    pub fn rows_with_other_keys<'r>(&self, game: u32, told: impl Iterator<Item = &'r SetRow>) -> Result<Vec<SetRow>, String> {
        let rules = self.rules(game)?;
        let day = rules.map(|rules| rules.map_day(self.timestamp())).transpose()?.flatten().map(|day| day.index);
        let mut keys = HashSet::new();
        for row in told {
            keys.extend(scope::keys_read_through(&row.model, row.fact(), day)?);
        }
        if keys.is_empty() { Ok(Vec::new()) } else { self.scope_key_rows(game, &keys, &self.narrowed_models()) }
    }

    fn narrowed_models(&self) -> Vec<usize> {
        let models = self.registry.models.iter().enumerate();
        models.filter(|(_, model)| scope::is_streamed(&model.name, true) && !is_shared(&model.name)).map(|(index, _)| index).collect()
    }

    fn shown_key_rows(&self, game: u32, keys: &HashSet<String>, models: &[usize]) -> Result<Vec<SetRow>, String> {
        Ok(self.head.world.shown_key_rows(self.registry, game, keys, models)?.into_iter().map(|(model, row)| self.set_row(model, row)).collect())
    }

    pub fn overlay_diffs(&self, game: u32) -> Vec<Diff> {
        let mut diffs = Vec::new();
        let world = &self.head.world;
        let release = world.overlay.transactions.iter().rposition(|tx| {
            tx.changes.iter().any(|change| change.game == Some(game) && crate::rules::changes_rules(&change.model))
        });
        for (index, transaction) in world.overlay.transactions.iter().enumerate() {
            let mut set = Vec::new();
            let mut del = Vec::new();
            let derived = (release == Some(index)).then(|| world.overlay.fold.changed_rules(&world.fold, self.registry, game));
            for change in transaction.changes.iter().chain(derived.iter().flatten()).filter(|change| change.game.is_none_or(|owner| owner == game)) {
                match &change.row {
                    Some(row) => set.push(SetRow::new(change.model.clone(), row.clone())),
                    None => del.push(DelRow { model: change.model.clone(), key: change.entity.clone() }),
                }
            }
            if !set.is_empty() || !del.is_empty() {
                diffs.push(Diff { block: transaction.block, preconfirmed: true, transaction_hash: Some(transaction.hash.clone()), moves_views: true, set, del });
            }
        }
        diffs
    }

    fn shown_row(&self, game: u32, identity: &DelRow) -> Option<Arc<Row>> {
        let fold = &self.head.world.fold;
        let model = self.registry.model(&identity.model)?;
        let row = fold.current(model, game, &identity.key).or_else(|| fold.current(model, 0, &identity.key)).cloned();
        row.or_else(|| self.ring.row(&identity.key).map(|ring| ring.row))
    }

    fn is_persistent(&self, model: &str) -> bool {
        self.registry.model(model).is_some()
    }
}

fn is_shared(model: &str) -> bool {
    matches!(scope::rule(model), Rule::Shared)
}

pub fn input_interest(scope: &Scope) -> Result<HashSet<String>, String> {
    let Some(expedition) = &scope.expedition else {
        return Ok(HashSet::new());
    };
    let text = |value: &str| Value::String(value.to_string());
    let mut keys: HashSet<String> = HashSet::from([lookup::DEEP_SITES.to_string()]);
    for account in [&scope.actor, &scope.visit].into_iter().flatten() {
        keys.insert(lookup::entry_of(&text(account))?);
    }
    for owner in &expedition.owners {
        keys.insert(lookup::structures_of(&text(owner))?);
    }
    for realm in &expedition.realms {
        keys.insert(lookup::armies_of(&text(realm))?);
        keys.insert(lookup::home_aspect(&text(realm))?);
    }
    for entity in &expedition.entities {
        keys.extend(entity_inputs(entity)?);
    }
    Ok(keys)
}

fn moves_scope(known: &Known, row: &SetRow, spacing: Option<i64>) -> Result<bool, String> {
    if TABLES.scope_rule_models.iter().any(|model| **model == *row.model) {
        return Ok(true);
    }
    let reads = |key: &String| known.inputs.contains(key) || known.held.scope.reaches().any(|(_, reach)| reach.inputs.contains(key));
    Ok(!known.inputs.is_empty() && scope_input_keys(&row.model, row.fact(), spacing)?.iter().any(reads))
}

pub fn moves_views(set: &[SetRow], del: &[DelRow], previous: &[SetRow], spacing: Option<i64>) -> Result<bool, String> {
    if set.iter().any(|row| TABLES.scope_rule_models.iter().any(|model| **model == *row.model)) {
        return Ok(true);
    }
    let known: HashSet<DelRow> = previous.iter().map(SetRow::identity).collect();
    if del.iter().any(|row| view_facts(&row.model).is_some() && !known.contains(row)) {
        return Ok(true);
    }
    let facts = |rows: &[SetRow]| -> Result<HashSet<String>, String> {
        let read = rows.iter().filter_map(|row| facts_of(&row.model, row.fact(), spacing).transpose());
        read.collect()
    };
    Ok(facts(set)? != facts(previous)?)
}

fn changes_by_keys(from: &Scope, to: &Scope) -> bool {
    match (&from.expedition, &to.expedition) {
        (Some(from_expedition), Some(to_expedition)) => from_expedition.spacing == to_expedition.spacing && from.actor == to.actor,
        _ => false,
    }
}

struct HeldScope {
    scope: Arc<Scope>,
    own_keys: HashSet<String>,
}

impl HeldScope {
    fn holds(&self, key: &str) -> bool {
        self.own_keys.contains(key) || self.scope.reaches().any(|(_, reach)| reach.keys.contains(key))
    }

    fn reach(&self, region: &str) -> Option<&Arc<Reach>> {
        self.scope.expedition.as_ref()?.reaches.get(region)
    }

    fn keys_beyond(&self, other: &HeldScope) -> HashSet<String> {
        let changed = self.scope.reaches().filter(|(region, reach)| other.reach(region) != Some(*reach));
        let placed = changed.flat_map(|(_, reach)| &reach.keys);
        self.own_keys.iter().chain(placed).filter(|key| !other.holds(key)).cloned().collect()
    }
}

struct Known {
    held: Arc<HeldScope>,
    inputs: HashSet<String>,
    valid_until: i64,
}

#[derive(Default)]
struct Ordered {
    order: Vec<DelRow>,
    rows: HashMap<DelRow, SetRow>,
}

impl Ordered {
    fn insert(&mut self, row: SetRow) {
        let identity = row.identity();
        if self.rows.insert(identity.clone(), row).is_none() {
            self.order.push(identity);
        }
    }

    fn into_rows(mut self) -> Vec<SetRow> {
        self.order.iter().filter_map(|identity| self.rows.remove(identity)).collect()
    }
}

#[derive(Default)]
struct OrderedDel {
    order: Vec<DelRow>,
    seen: HashSet<DelRow>,
}

impl OrderedDel {
    fn insert(&mut self, row: DelRow) {
        if self.seen.insert(row.clone()) {
            self.order.push(row);
        }
    }
}

#[derive(Clone)]
pub struct OwnInterest {
    pub keys: Arc<HashSet<String>>,
    pub scope: Arc<Scope>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Selection {
    pub game: u32,
    pub actor: Option<String>,
    pub visit: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Default, PartialEq)]
pub struct Shown {
    rows: usize,
    digest: u64,
}

const DIGEST_FACTOR: u64 = 0x517c_c1b7_2722_0a95;

fn digest(seed: u64, text: &str) -> u64 {
    let step = |digest: u64, word: u64| (digest.rotate_left(5) ^ word).wrapping_mul(DIGEST_FACTOR);
    let (words, rest) = text.as_bytes().as_chunks::<8>();
    let digest = words.iter().fold(step(seed, text.len() as u64), |digest, word| step(digest, u64::from_le_bytes(*word)));
    rest.iter().fold(digest, |digest, byte| step(digest, u64::from(*byte)))
}

pub struct Subscription {
    game: u32,
    actor: Option<String>,
    visit: Option<String>,
    visible: HashSet<DelRow>,
    published: Option<Arc<HeldScope>>,
    known: Option<Known>,
    interest: Option<(Arc<HeldScope>, OwnInterest)>,
}

impl Subscription {
    pub fn new(Selection { game, actor, visit }: Selection) -> Subscription {
        Subscription { game, actor, visit, visible: HashSet::new(), published: None, known: None, interest: None }
    }

    pub fn visible(&self) -> impl Iterator<Item = &DelRow> {
        self.visible.iter()
    }

    pub fn resume(selection: Selection, visible: HashSet<DelRow>, view: &View) -> Result<Self, String> {
        let mut subscription = Self::new(selection);
        subscription.visible = visible;
        subscription.published = Some(subscription.held_scope(view)?);
        subscription.interest(view)?;
        Ok(subscription)
    }

    pub fn snapshot(&mut self, view: &View) -> Result<Snapshot, String> {
        let held = self.held_scope(view)?;
        let snapshot = self.scope_snapshot(&held, None, false, view)?;
        self.visible = snapshot.iter().flat_map(|(_, rows)| rows.iter().map(SetRow::identity)).collect();
        self.published = Some(held);
        Ok(snapshot)
    }

    pub fn selection(&self) -> Selection {
        Selection { game: self.game, actor: self.actor.clone(), visit: self.visit.clone() }
    }

    pub fn shown(&self, view: &View) -> Shown {
        self.visible.iter().fold(Shown::default(), |shown, identity| {
            let row = view.shown_row(self.game, identity);
            let row = digest(digest(digest(0, &identity.model), &identity.key), row.as_ref().map_or("", |row| &row.json));
            Shown { rows: shown.rows + 1, digest: shown.digest.wrapping_add(row) }
        })
    }

    pub fn overlay(&mut self, diffs: Vec<Diff>, view: &View) -> Result<Vec<Diff>, String> {
        let mut projected = Vec::new();
        for diff in diffs {
            for body in self.project(&Body::Diff(Diff { preconfirmed: true, ..diff }), view)? {
                if let Body::Diff(diff) = body {
                    projected.push(diff);
                }
            }
        }
        Ok(projected)
    }

    pub fn expedition(&mut self, view: &View) -> Result<bool, String> {
        Ok(self.held_scope(view)?.scope.expedition.is_some())
    }

    pub fn indexed_interest(&self) -> Option<OwnInterest> {
        self.interest.as_ref().map(|(_, interest)| interest.clone())
    }

    pub fn interest(&mut self, view: &View) -> Result<OwnInterest, String> {
        let held = self.held_scope(view)?;
        if let Some((scope, interest)) = &self.interest {
            if Arc::ptr_eq(scope, &held) {
                return Ok(interest.clone());
            }
        }
        let mut keys: HashSet<String> = held.own_keys.iter().filter(|key| stands_without_day(key)).cloned().collect();
        keys.extend(input_interest(&held.scope)?);
        let keys = match &self.interest {
            Some((_, previous)) if *previous.keys == keys => previous.keys.clone(),
            _ => Arc::new(keys),
        };
        let interest = OwnInterest { keys, scope: held.scope.clone() };
        self.interest = Some((held, interest.clone()));
        Ok(interest)
    }

    pub fn project(&mut self, body: &Body, view: &View) -> Result<Vec<Body>, String> {
        self.forget_moved_scope(body)?;
        if matches!(body, Body::Tx(_)) {
            return Ok(vec![body.clone()]);
        }
        let held = self.held_scope(view)?;
        if !self.published.as_ref().is_some_and(|published| Arc::ptr_eq(published, &held) || published.scope == held.scope) {
            return self.replace_scope(body, held, view);
        }
        let Body::Diff(diff) = body else {
            return Ok(vec![body.clone()]);
        };
        let mut set = Vec::new();
        let mut del: Vec<DelRow> = diff.del.iter().filter(|row| self.visible.contains(*row)).cloned().collect();
        for row in &diff.set {
            if view.shows(self.game, row, &held)? {
                if !self.repeats_shown_ring_row(row, view) {
                    set.push(row.clone());
                }
            } else if self.visible.contains(&row.identity()) {
                del.push(row.identity());
            }
        }
        self.track(&set, &del, view);
        if set.is_empty() && del.is_empty() {
            return Ok(Vec::new());
        }
        Ok(vec![Body::Diff(Diff { set, del, ..diff.clone() })])
    }

    fn held_scope(&mut self, view: &View) -> Result<Arc<HeldScope>, String> {
        let timestamp = view.timestamp();
        if let Some(known) = &self.known {
            if timestamp < known.valid_until {
                return Ok(known.held.clone());
            }
        }
        let scope = view.scope(self.game, self.actor.as_deref(), self.visit.as_deref())?;
        let valid_until = view.scope_valid_until(self.game, timestamp)?;
        match &mut self.known {
            Some(known) if *known.held.scope == scope => known.valid_until = valid_until,
            _ => {
                let inputs = input_interest(&scope)?;
                let own_keys = scope.own_keys()?;
                self.known = Some(Known { held: Arc::new(HeldScope { scope: Arc::new(scope), own_keys }), inputs, valid_until });
            }
        }
        Ok(self.known.as_ref().expect("known scope").held.clone())
    }

    fn forget_moved_scope(&mut self, body: &Body) -> Result<(), String> {
        let (Body::Diff(diff), Some(known)) = (body, &self.known) else {
            return Ok(());
        };
        if !diff.moves_views {
            return Ok(());
        }
        let spacing = known.held.scope.expedition.as_ref().map(|expedition| expedition.spacing);
        let mut moved = false;
        for row in &diff.set {
            if moves_scope(known, row, spacing)? {
                moved = true;
                break;
            }
        }
        moved = moved
            || diff.del.iter().any(|row| TABLES.scope_input_models.iter().any(|model| **model == *row.model) && self.visible.contains(row));
        if moved {
            self.known.as_mut().expect("known scope").valid_until = i64::MIN;
        }
        Ok(())
    }

    fn replace_scope(&mut self, body: &Body, held: Arc<HeldScope>, view: &View) -> Result<Vec<Body>, String> {
        let from = self.published.clone();
        let (set, del) = match &from {
            Some(from) if changes_by_keys(&from.scope, &held.scope) => self.scope_change(from, &held, body, view)?,
            _ => self.whole_scope(&held, body, view)?,
        };
        self.published = Some(held);
        self.track(&set, &del, view);
        let (block, preconfirmed, transaction_hash, moves_views) = match body {
            Body::Diff(diff) => (diff.block, diff.preconfirmed, diff.transaction_hash.clone(), diff.moves_views),
            Body::Head { block, preconfirmed, .. } => (Some(*block), *preconfirmed, None, true),
            Body::Tx(_) => unreachable!("a transaction never replaces a scope"),
        };
        let diff = Body::Diff(Diff { block, preconfirmed, transaction_hash, moves_views, set, del });
        Ok(match body {
            Body::Head { .. } => vec![diff, body.clone()],
            _ => vec![diff],
        })
    }

    fn scope_change(&self, from: &HeldScope, to: &HeldScope, body: &Body, view: &View) -> Result<(Vec<SetRow>, Vec<DelRow>), String> {
        let models = view.narrowed_models();
        let (gained, lost) = (to.keys_beyond(from), from.keys_beyond(to));
        let mut set = Ordered::default();
        let mut del = OrderedDel::default();
        let mut gained_rows = view.scope_key_rows(self.game, &gained, &models)?;
        gained_rows.extend(self.unwritten_ring(to, view)?);
        for row in gained_rows {
            if !self.visible.contains(&row.identity()) {
                set.insert(row);
            }
        }
        let mut lost_rows = view.scope_key_rows(self.game, &lost, &models)?;
        lost_rows.extend(view.shown_key_rows(self.game, &lost, &models)?);
        lost_rows.extend(self.unwritten_ring(from, view)?);
        for row in lost_rows {
            if self.visible.contains(&row.identity()) && !view.shows(self.game, &row, to)? {
                del.insert(row.identity());
            }
        }
        if let Body::Diff(diff) = body {
            for row in &diff.set {
                if view.shows(self.game, row, to)? {
                    set.insert(row.clone());
                } else if self.visible.contains(&row.identity()) {
                    del.insert(row.identity());
                }
            }
            for row in &diff.del {
                if self.visible.contains(row) {
                    del.insert(row.clone());
                }
            }
        }
        Ok((set.into_rows(), del.order))
    }

    fn whole_scope(&self, held: &HeldScope, body: &Body, view: &View) -> Result<(Vec<SetRow>, Vec<DelRow>), String> {
        let models = view.narrowed_models();
        let snapshot = self.scope_snapshot(held, Some(&models), true, view)?;
        let mut set: Vec<SetRow> = snapshot.into_iter().flat_map(|(_, rows)| rows).collect();
        let next: HashSet<DelRow> = set.iter().map(SetRow::identity).collect();
        let mut del: Vec<DelRow> = self.visible.iter().filter(|row| !is_shared(&row.model) && !next.contains(*row)).cloned().collect();
        if let Body::Diff(diff) = body {
            for row in &diff.set {
                if is_shared(&row.model) || (!view.is_persistent(&row.model) && view.shows(self.game, row, held)?) {
                    set.push(row.clone());
                }
            }
            for row in &diff.del {
                if is_shared(&row.model) && self.visible.contains(row) {
                    del.push(row.clone());
                }
            }
        }
        Ok((set, del))
    }

    fn scope_snapshot(&self, held: &HeldScope, only: Option<&[usize]>, preconfirmed: bool, view: &View) -> Result<Snapshot, String> {
        let mut snapshot = view.snapshot(self.game, &held.scope, only, preconfirmed)?;
        let mut ring = Vec::new();
        for row in view.ring.rows(self.game, &held.scope)? {
            if view.shows(self.game, &row, held)? {
                ring.push(row);
            }
        }
        let tiles = snapshot.iter().position(|(model, _)| &**model == RING_MODEL);
        let written: HashSet<Arc<str>> = tiles.map_or_else(HashSet::new, |index| snapshot[index].1.iter().map(|row| row.row.key.clone()).collect());
        let unwritten: Vec<SetRow> = ring.into_iter().filter(|row| !written.contains(&row.row.key)).collect();
        if unwritten.is_empty() {
            return Ok(snapshot);
        }
        match tiles {
            Some(index) => snapshot[index].1.extend(unwritten),
            None => snapshot.push((Arc::from(RING_MODEL), unwritten)),
        }
        Ok(snapshot)
    }

    fn unwritten_ring(&self, held: &HeldScope, view: &View) -> Result<Vec<SetRow>, String> {
        let model = view.registry.model(RING_MODEL).ok_or("TileOpt is absent from the schema")?;
        let mut rows = Vec::new();
        for row in view.ring.rows(self.game, &held.scope)? {
            if view.shows(self.game, &row, held)?
                && view.head.preconfirmed.fold.current(model, self.game, &row.row.key).is_none()
            {
                rows.push(row);
            }
        }
        Ok(rows)
    }

    fn repeats_shown_ring_row(&self, row: &SetRow, view: &View) -> bool {
        view.ring
            .row(&row.row.key)
            .is_some_and(|ring| self.visible.contains(&row.identity()) && ring.row.json == row.row.json)
    }

    fn track(&mut self, set: &[SetRow], del: &[DelRow], view: &View) {
        for row in set {
            if view.is_persistent(&row.model) {
                self.visible.insert(row.identity());
            }
        }
        for row in del {
            self.visible.remove(row);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    type Written = (&'static str, Option<Arc<Row>>, Option<Arc<Row>>);

    fn row(key: &str, value: Value) -> Option<Arc<Row>> {
        Some(Arc::new(Row::from_json_parts(Arc::from(key), 1, "{}", &value.to_string())))
    }

    fn moves(written: Vec<Written>) -> bool {
        let (mut set, mut del, mut before) = (Vec::new(), Vec::new(), Vec::new());
        for (model, previous, row) in written {
            let of_model = |row: Arc<Row>| SetRow::new(Arc::from(model), row);
            match (&previous, row) {
                (_, Some(row)) => set.push(of_model(row)),
                (Some(previous), None) => del.push(of_model(previous.clone()).identity()),
                (None, None) => del.push(DelRow { model: Arc::from(model), key: Arc::from("7") }),
            }
            before.extend(previous.map(of_model));
        }
        moves_views(&set, &del, &before, Some(100)).unwrap()
    }

    fn army(owner: &str, count: &str) -> Option<Arc<Row>> {
        row("7", json!({ "explorer_id": "7", "owner": owner, "troops": { "count": count, "stamina": "3" } }))
    }

    fn step(from: i64, to: i64) -> Vec<Written> {
        let stands = |col: i64| row(&col.to_string(), json!({ "alt": false, "col": col, "row": 5, "entity_id": "7", "category": "15" }));
        vec![("TileOccupancy", stands(from), None), ("TileOccupancy", None, stands(to))]
    }

    #[test]
    fn only_a_change_of_what_a_view_reads_moves_the_views() {
        let fought = |before, after| moves(vec![("ExplorerTroops", before, after)]);
        assert!(!fought(army("1", "20"), army("1", "10")));
        assert!(fought(army("1", "20"), army("1", "0")));
        assert!(fought(army("1", "20"), army("2", "20")));
        assert!(fought(None, army("1", "20")));
        assert!(fought(army("1", "20"), None));
        assert!(fought(None, None));
        assert!(moves(step(99, 100)));
        assert!(!moves(step(98, 99)));
        let home = |owner: &str, realm: &str, category: &str, level: &str| {
            row("1", json!({ "entity_id": "1", "owner": owner, "base": { "category": category, "level": level }, "metadata": { "realm_id": realm } }))
        };
        let became = |after| moves(vec![("Structure", home("5", "3", "1", "0"), after)]);
        assert!(!became(home("5", "3", "1", "2")));
        assert!(became(home("6", "3", "1", "0")));
        assert!(became(home("5", "4", "1", "0")));
        assert!(became(home("5", "3", "2", "0")));
    }

    #[test]
    fn a_view_reads_every_kind_the_schema_calls_an_input() {
        for model in TABLES.scope_input_models.iter() {
            assert_eq!(view_facts(model).is_some(), !TABLES.scope_rule_models.contains(model), "{model}");
        }
    }
}
