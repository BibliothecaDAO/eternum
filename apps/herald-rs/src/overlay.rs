use imbl::OrdMap;
use indexmap::IndexMap;
use std::collections::HashSet;
use std::sync::Arc;

use crate::decode::Decoded;
use crate::fold::{Change, Fold, Row};
use crate::ingest::BlockChanges;
use crate::schema::Registry;

const MAX_TRANSACTION_ENTRIES: usize = 2_048;
const MAX_RECEIPTS_PER_TRANSACTION: usize = 4;

pub struct OverlayTransaction {
    pub block: Option<u64>,
    pub hash: String,
    pub changes: Vec<Change>,
}

#[derive(Clone)]
pub struct Receipt {
    pub hash: String,
    pub block: Option<u64>,
    pub decoded: Arc<Vec<Decoded>>,
}

type Identity = (Arc<str>, Arc<str>);

fn identity(change: &Change) -> Identity {
    (change.model.clone(), change.entity.clone())
}

pub fn collapse(changes: Vec<Change>) -> Vec<Change> {
    let mut latest: IndexMap<Identity, Change> = IndexMap::new();
    for change in changes {
        latest.insert(identity(&change), change);
    }
    latest.into_values().collect()
}

#[derive(Clone)]
pub struct Overlay {
    pub block: Option<u64>,
    pub fold: Fold,
    pub shown: Fold,
    events: OrdMap<Identity, Arc<Row>>,
    receipts: Vec<Receipt>,
    pub transactions: Vec<Arc<OverlayTransaction>>,
}

impl Overlay {
    pub fn new(confirmed: &Fold) -> Overlay {
        Overlay { block: None, fold: confirmed.clone(), shown: confirmed.clone(), events: OrdMap::new(), receipts: Vec::new(), transactions: Vec::new() }
    }

    pub fn holds(&self, hash: &str) -> bool {
        self.receipts.iter().any(|receipt| receipt.hash == hash)
    }

    pub fn receipts(&self) -> impl Iterator<Item = &Receipt> {
        self.receipts.iter()
    }

    pub fn restart(&mut self, confirmed: &Fold) -> Overlay {
        let restarted = Overlay { block: self.block, shown: self.fold.clone(), ..Overlay::new(confirmed) };
        std::mem::replace(self, restarted)
    }

    pub fn record(&mut self, registry: &Registry, receipt: Receipt, (fold, changes): (Fold, Vec<Change>)) {
        self.fold = fold;
        for change in changes.iter().filter(|change| is_event(registry, change)) {
            self.events.extend(change.row.clone().map(|row| (identity(change), row)));
        }
        if !changes.is_empty() {
            self.transactions.push(Arc::new(OverlayTransaction { block: receipt.block, hash: receipt.hash.clone(), changes }));
        }
        self.receipts.push(receipt);
    }

    pub fn hear(&mut self, registry: &Registry, receipt: Receipt, applied: (Fold, Vec<Change>)) -> Vec<Told> {
        let untold = self.untold(registry, applied.1.clone());
        self.shown = self.fold.clone();
        self.record(registry, receipt, applied);
        untold
    }

    fn row(&self, registry: &Registry, change: &Change) -> Option<Arc<Row>> {
        match registry.model(&change.model) {
            Some(model) => self.fold.current(model, change.game.unwrap_or(0), &change.entity).cloned(),
            None => self.events.get(&identity(change)).cloned(),
        }
    }

    fn against(&self, registry: &Registry, change: Change) -> Told {
        Told { previous: self.row(registry, &change), change }
    }

    fn untold(&self, registry: &Registry, changes: Vec<Change>) -> Vec<Told> {
        changes.into_iter().map(|change| self.against(registry, change)).filter(Told::is_news).collect()
    }
}

fn is_event(registry: &Registry, change: &Change) -> bool {
    registry.model(&change.model).is_none()
}

pub struct Told {
    pub change: Change,
    pub previous: Option<Arc<Row>>,
}

impl Told {
    fn is_news(&self) -> bool {
        match (&self.previous, &self.change.row) {
            (None, None) => false,
            (Some(previous), Some(row)) => !Arc::ptr_eq(previous, row) && previous.value() != row.value(),
            _ => true,
        }
    }
}

pub struct ToldPlay {
    pub block: Option<u64>,
    pub hash: String,
    pub rows: Vec<Told>,
}

pub struct Untold {
    pub blocks: Vec<(u64, Vec<Told>)>,
    pub plays: Vec<ToldPlay>,
    pub taken_back: Vec<Told>,
}

impl Untold {
    pub fn between(registry: &Registry, shown: &Overlay, now: &Overlay, blocks: Vec<BlockChanges>) -> Untold {
        let mut written = HashSet::new();
        let mut last_written = |changes: Vec<Change>| -> Vec<Change> { changes.into_iter().filter(|change| written.insert(identity(change))).collect() };
        let mut plays: Vec<ToldPlay> = now
            .transactions
            .iter()
            .rev()
            .map(|play| ToldPlay { block: play.block, hash: play.hash.clone(), rows: shown.untold(registry, last_written(play.changes.clone())) })
            .collect();
        plays.reverse();
        let mut blocks: Vec<(u64, Vec<Told>)> = blocks
            .into_iter()
            .rev()
            .map(|(block, changes)| {
                let changes = last_written(collapse(changes)).into_iter().map(|change| shown.against(registry, change));
                (block, changes.filter(|told| is_event(registry, &told.change) || told.is_news()).collect())
            })
            .collect();
        blocks.reverse();
        let vanished = shown.transactions.iter().flat_map(|play| last_written(play.changes.clone()));
        let taken_back = vanished.map(|change| Change { row: now.row(registry, &change), ..change }).collect();
        Untold { blocks, plays, taken_back: shown.untold(registry, taken_back) }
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

#[derive(Default)]
pub struct Confirmed {
    hashes: Bounded<()>,
}

impl Confirmed {
    pub fn insert(&mut self, hash: &str) {
        self.hashes.set(hash.to_string(), ());
    }

    pub fn contains(&self, hash: &str) -> bool {
        self.hashes.entries.contains_key(hash)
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

    pub fn sender(&self, hash: &str) -> Option<String> {
        self.senders.entries.get(hash).cloned().flatten()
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::decode::row_key;
    use crate::felt::Felt;
    use crate::schema::registry_without;

    const GAME: u32 = 1;

    enum Write {
        Slot(u64, u64),
        SlotGone(u64),
        Fight(u64, &'static str),
    }
    use Write::{Fight, Slot, SlotGone};

    struct Table {
        registry: Registry,
        confirmed: Fold,
    }

    impl Table {
        fn new() -> Table {
            let registry = registry_without(&[]);
            Table { confirmed: Fold::new(&registry), registry }
        }

        fn written(&self, fold: &mut Fold, writes: &[Write]) -> Vec<Change> {
            let model = self.registry.model("GarrisonSlot").unwrap();
            let slot = |id: &u64| (row_key(&[Felt::from_u64(*id)]).unwrap(), vec![("game_id".to_string(), GAME.to_string()), ("structure_id".into(), id.to_string()), ("slot".into(), "0".into())]);
            let decoded = |write: &Write| match write {
                Slot(id, home) => {
                    let (entity, key) = slot(id);
                    Decoded::Set { model, entity, key, value: vec![("home".into(), home.to_string())] }
                }
                SlotGone(id) => {
                    let (entity, key) = slot(id);
                    Decoded::Delete { model, entity, key }
                }
                Fight(..) => unreachable!("an event is in no store"),
            };
            let changes = writes.iter().filter_map(|write| match write {
                Fight(id, block) => {
                    let entity: Arc<str> = row_key(&[Felt::from_u64(*id)]).unwrap().into();
                    let row = Row::from_json_parts(entity.clone(), GAME, "{}", &format!("{{\"block\":\"{block}\"}}"));
                    Some(Change { game: Some(GAME), model: "Fight".into(), entity, row: Some(Arc::new(row)) })
                }
                write => fold.apply(&self.registry, &decoded(write)).unwrap(),
            });
            collapse(changes.collect())
        }

        fn waiting(&self, plays: &[(&str, &[Write])]) -> Overlay {
            let mut overlay = Overlay::new(&self.confirmed);
            for (hash, writes) in plays {
                let mut fold = overlay.fold.clone();
                let changes = self.written(&mut fold, writes);
                let receipt = Receipt { hash: hash.to_string(), block: None, decoded: Default::default() };
                overlay.record(&self.registry, receipt, (fold, changes));
            }
            overlay
        }

        fn confirm(&mut self, block: u64, writes: &[Write]) -> BlockChanges {
            let mut fold = self.confirmed.clone();
            let changes = self.written(&mut fold, writes);
            self.confirmed = fold;
            (block, changes)
        }

        fn told(&self, shown: &Overlay, now: &Overlay, blocks: Vec<BlockChanges>) -> Vec<String> {
            let untold = Untold::between(&self.registry, shown, now, blocks);
            let lines = |by: String, rows: Vec<Told>| rows.into_iter().map(move |told| format!("{by}: {} {} to {}", told.change.model, text(&told.previous), text(&told.change.row))).collect::<Vec<_>>();
            let blocks = untold.blocks.into_iter().flat_map(|(block, rows)| lines(block.to_string(), rows));
            let plays = untold.plays.into_iter().flat_map(|play| lines(play.hash, play.rows));
            blocks.chain(plays).chain(lines("back".into(), untold.taken_back)).collect()
        }
    }

    fn text(row: &Option<Arc<Row>>) -> String {
        let value = row.as_ref().map(|row| row.value());
        value.map_or("none".into(), |value| value.get("home").or(value.get("block")).unwrap().to_string().replace('"', ""))
    }

    #[test]
    fn a_play_that_vanished_is_taken_back() {
        let table = Table::new();
        let shown = table.waiting(&[("a", &[Slot(1, 4)])]);
        assert_eq!(table.told(&shown, &table.waiting(&[]), vec![]), ["back: GarrisonSlot 4 to none"]);
    }

    #[test]
    fn two_plays_read_at_once_are_told_as_one_change_from_what_was_shown() {
        let table = Table::new();
        let now = table.waiting(&[("a", &[Slot(1, 4), Slot(2, 6)]), ("b", &[Slot(1, 5)])]);
        assert_eq!(table.told(&table.waiting(&[]), &now, vec![]), ["a: GarrisonSlot none to 6", "b: GarrisonSlot none to 5"]);
    }

    #[test]
    fn a_row_a_block_sets_and_a_waiting_play_leaves_as_it_is_is_told_once() {
        let mut table = Table::new();
        let shown = table.waiting(&[]);
        let block = table.confirm(11, &[Slot(1, 4)]);
        let now = table.waiting(&[("b", &[Slot(1, 4)])]);
        assert_eq!(table.told(&shown, &now, vec![block]), ["b: GarrisonSlot none to 4"]);
    }

    #[test]
    fn a_row_a_block_changes_beneath_a_play_that_changed_nothing_is_told_from_what_was_shown() {
        let mut table = Table::new();
        table.confirm(10, &[Slot(1, 4)]);
        let shown = table.waiting(&[("b", &[Slot(1, 4)])]);
        let block = table.confirm(11, &[Slot(1, 5)]);
        assert_eq!(table.told(&shown, &table.waiting(&[("b", &[Slot(1, 6)])]), vec![block]), ["b: GarrisonSlot 4 to 6"]);
    }

    #[test]
    fn a_row_a_play_has_shown_is_not_told_again_by_the_blocks_that_led_to_it() {
        let told = |last: u64| {
            let mut table = Table::new();
            table.confirm(10, &[Slot(1, 1)]);
            let shown = table.waiting(&[("a", &[Slot(1, 3)])]);
            let blocks = vec![table.confirm(11, &[Slot(1, 2)]), table.confirm(12, &[Slot(1, last)])];
            table.told(&shown, &table.waiting(&[]), blocks)
        };
        assert!(told(3).is_empty());
        assert_eq!(told(4), ["12: GarrisonSlot 3 to 4"]);
    }

    #[test]
    fn of_the_blocks_worked_together_only_the_last_tells_a_stored_row() {
        let mut table = Table::new();
        table.confirm(10, &[Slot(2, 4)]);
        let shown = table.waiting(&[]);
        let blocks = vec![table.confirm(11, &[Slot(1, 2), Fight(8, "11")]), table.confirm(12, &[Slot(1, 3), Fight(9, "12")]), table.confirm(13, &[SlotGone(2)])];
        assert_eq!(
            table.told(&shown, &table.waiting(&[]), blocks),
            ["11: Fight none to 11", "12: GarrisonSlot none to 3", "12: Fight none to 12", "13: GarrisonSlot 4 to none"]
        );
    }

    #[test]
    fn an_event_is_told_when_it_waits_and_when_its_block_closes_and_not_between() {
        let mut table = Table::new();
        let heard = table.waiting(&[("a", &[Fight(9, "open")])]);
        assert_eq!(table.told(&table.waiting(&[]), &heard, vec![]), ["a: Fight none to open"]);
        assert!(table.told(&heard, &table.waiting(&[("a", &[Fight(9, "open")])]), vec![]).is_empty());
        let block = table.confirm(11, &[Fight(9, "open")]);
        assert_eq!(table.told(&heard, &table.waiting(&[]), vec![block]), ["11: Fight open to open"]);
    }

    #[test]
    fn an_archived_game_takes_no_row_back_and_still_tells_its_last_block() {
        let mut table = Table::new();
        table.confirm(10, &[Slot(1, 4), Slot(2, 6)]);
        let shown = table.waiting(&[]);
        let block = table.confirm(11, &[Slot(1, 5)]);
        table.confirmed.evict_games(&[GAME]).unwrap();
        assert_eq!(table.told(&shown, &table.waiting(&[]), vec![block]), ["11: GarrisonSlot 4 to 5"]);
    }
}
