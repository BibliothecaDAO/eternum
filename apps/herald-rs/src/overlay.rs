use indexmap::IndexMap;
use std::collections::HashSet;
use std::sync::Arc;

use crate::fold::{Change, Fold, Row};
use crate::schema::Registry;

const MAX_TRANSACTION_ENTRIES: usize = 2_048;
const MAX_RECEIPTS_PER_TRANSACTION: usize = 4;

pub struct OverlayTransaction {
    pub block: Option<u64>,
    pub hash: String,
    pub changes: Vec<Change>,
}

#[derive(Clone)]
struct Write {
    model: usize,
    game: u32,
    entity: Arc<str>,
    row: Option<Arc<Row>>,
}

#[derive(Clone)]
pub struct Overlay {
    pub block: Option<u64>,
    pub fold: Fold,
    receipts: HashSet<String>,
    writes: Vec<Write>,
    pub transactions: Vec<Arc<OverlayTransaction>>,
}

impl Overlay {
    pub fn new(confirmed: &Fold) -> Overlay {
        Overlay { block: None, fold: confirmed.clone(), receipts: HashSet::new(), writes: Vec::new(), transactions: Vec::new() }
    }

    pub fn reset(&mut self, confirmed: &Fold) {
        *self = Overlay { block: self.block, ..Overlay::new(confirmed) };
    }

    pub fn rebase(&mut self, confirmed: &Fold) -> Result<(), String> {
        let mut fold = confirmed.clone();
        for write in &self.writes {
            fold.write(write.model, write.game, &write.entity, write.row.clone())?;
        }
        self.fold = fold;
        Ok(())
    }

    pub fn holds(&self, hash: &str) -> bool {
        self.receipts.contains(hash)
    }

    pub fn record(&mut self, registry: &Registry, transaction: OverlayTransaction) {
        self.receipts.insert(transaction.hash.clone());
        for change in &transaction.changes {
            if let Some(model) = registry.model(&change.model) {
                let game = change.game.unwrap_or(0);
                self.writes.push(Write { model, game, entity: change.entity.clone(), row: change.row.clone() });
            }
        }
        if !transaction.changes.is_empty() {
            self.transactions.push(Arc::new(transaction));
        }
    }
}

#[derive(Clone)]
pub struct Held {
    pub game: Option<u32>,
    pub model: Arc<str>,
    pub key: Arc<str>,
    pub row: Option<Arc<Row>>,
}

type Identity = (Arc<str>, Arc<str>);

fn held(change: &Change) -> Held {
    Held { game: change.game, model: change.model.clone(), key: change.entity.clone(), row: change.row.clone() }
}

fn same_row(left: &Option<Arc<Row>>, right: &Option<Arc<Row>>) -> bool {
    match (left, right) {
        (None, None) => true,
        (Some(left), Some(right)) => Arc::ptr_eq(left, right) || left.value() == right.value(),
        _ => false,
    }
}

fn held_before(change: Change, held: Option<&Held>) -> Change {
    let previous = held.and_then(|held| held.row.clone()).or(change.previous);
    Change { previous, ..change }
}

#[derive(Default)]
pub struct Ledger {
    held: IndexMap<Identity, Held>,
    before_reset: IndexMap<Identity, Held>,
}

impl Ledger {
    pub fn delta(&mut self, changes: Vec<Change>, confirmed: impl Fn(&Held) -> Option<Arc<Row>>) -> Vec<Change> {
        let mut delta = Vec::new();
        for change in changes {
            let entry = held(&change);
            let identity = (entry.model.clone(), entry.key.clone());
            let shown = self.held.get(&identity).or_else(|| self.before_reset.get(&identity)).cloned();
            if shown.is_none() && same_row(&confirmed(&entry), &entry.row) {
                continue;
            }
            if !shown.as_ref().is_some_and(|shown| same_row(&shown.row, &entry.row)) {
                delta.push(held_before(change, shown.as_ref()));
            }
            self.held.insert(identity, entry);
        }
        delta
    }

    pub fn settle_confirmed(&mut self, changes: Vec<Change>, is_event: impl Fn(&str) -> bool) -> Vec<Change> {
        let mut published = Vec::new();
        for change in changes {
            let identity = (change.model.clone(), change.entity.clone());
            let shown = self.held.shift_remove(&identity);
            if is_event(&change.model) || !shown.as_ref().is_some_and(|shown| same_row(&shown.row, &change.row)) {
                published.push(held_before(change, shown.as_ref()));
            }
        }
        published
    }

    pub fn reset(&mut self) {
        self.before_reset = std::mem::take(&mut self.held);
    }

    pub fn settle_reverts(&mut self, confirmed: impl Fn(&Held) -> Option<Arc<Row>>) -> Vec<Change> {
        let mut reverts = Vec::new();
        for (identity, shown) in std::mem::take(&mut self.before_reset) {
            if self.held.contains_key(&identity) {
                continue;
            }
            let current = confirmed(&shown);
            if same_row(&current, &shown.row) {
                continue;
            }
            reverts.push(Change { game: shown.game, model: shown.model, entity: shown.key, row: current, previous: shown.row });
        }
        reverts
    }
}

#[derive(Clone)]
pub struct ReceiptStatus {
    pub block: Option<u64>,
    pub status: String,
    pub revert_reason: Option<String>,
    pub status_class: Option<String>,
}

struct Bounded<V> {
    entries: IndexMap<String, V>,
}

impl<V> Default for Bounded<V> {
    fn default() -> Bounded<V> {
        Bounded { entries: IndexMap::new() }
    }
}

impl<V> Bounded<V> {
    fn set(&mut self, key: String, value: V) {
        self.entries.shift_remove(&key);
        self.entries.insert(key, value);
        while self.entries.len() > MAX_TRANSACTION_ENTRIES {
            self.entries.shift_remove_index(0);
        }
    }

    fn take(&mut self, key: &str) -> Option<V> {
        self.entries.shift_remove(key)
    }
}

pub struct Publication {
    pub hash: String,
    pub scopes: Vec<(u32, String)>,
    pub status: ReceiptStatus,
}

#[derive(Default)]
pub struct Routes {
    scopes: Bounded<Vec<(u32, String)>>,
    senders: Bounded<Option<String>>,
    pending: Bounded<Vec<ReceiptStatus>>,
}

impl Routes {
    pub fn record(&mut self, hash: &str, sender: Option<String>, scopes: Option<Vec<(u32, String)>>) -> Vec<Publication> {
        if let Some(scopes) = scopes {
            self.scopes.set(hash.to_string(), scopes);
        }
        self.senders.set(hash.to_string(), sender);
        let pending = self.pending.take(hash).unwrap_or_default();
        pending.into_iter().map(|status| self.publication(hash, status)).collect()
    }

    pub fn receipt(&mut self, hash: &str, status: ReceiptStatus) -> Option<Publication> {
        if !self.senders.entries.contains_key(hash) {
            let mut pending = self.pending.take(hash).unwrap_or_default();
            pending.push(status);
            let excess = pending.len().saturating_sub(MAX_RECEIPTS_PER_TRANSACTION);
            pending.drain(..excess);
            self.pending.set(hash.to_string(), pending);
            return None;
        }
        Some(self.publication(hash, status))
    }

    pub fn forget(&mut self, hash: &str) {
        self.scopes.take(hash);
        self.senders.take(hash);
        self.pending.take(hash);
    }

    fn publication(&self, hash: &str, status: ReceiptStatus) -> Publication {
        let scopes = self.scopes.entries.get(hash).cloned().unwrap_or_default();
        Publication { hash: hash.to_string(), scopes, status }
    }
}
