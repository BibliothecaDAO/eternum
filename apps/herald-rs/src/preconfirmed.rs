use futures_util::future::join_all;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;

use crate::felt::Felt;
use crate::fold::{Change, Fold, Row};
use crate::ingest::Ingestion;
use crate::live::{Follower, Pending, collapse};
use crate::outcome::{Transaction, gameplay_rejection, transaction_scopes};
use crate::overlay::{Held, Publication, Receipt, ReceiptStatus};
use crate::rpc::{Block, RawEvent, Rpc};
use crate::schema::Registry;
use crate::stream::{Acting, Hub};
use crate::watch::{HeadPhases, Phase};
use crate::world::World;

const TRANSACTION_READ_CONCURRENCY: usize = 16;

#[derive(Deserialize)]
struct ReceiptEvent {
    from_address: String,
    keys: Vec<String>,
    data: Vec<String>,
    event_index: Option<u64>,
}

#[derive(Deserialize)]
struct SubscribedReceipt {
    transaction_hash: String,
    finality_status: String,
    execution_status: Option<String>,
    revert_reason: Option<String>,
    block_number: Option<u64>,
    events: Vec<ReceiptEvent>,
}

fn felt_hex(value: &str) -> String {
    Felt::parse(value).map_or_else(|| value.to_string(), |felt| felt.hex())
}

fn felts(values: &[String]) -> Result<Vec<Felt>, String> {
    values.iter().map(|value| Felt::parse(value).ok_or_else(|| format!("Not a felt: {value}"))).collect()
}

fn world_events(registry: &Registry, events: &[ReceiptEvent]) -> Result<Vec<RawEvent>, String> {
    let mut owned = Vec::new();
    for (position, event) in events.iter().enumerate() {
        if Felt::parse(&event.from_address) == Some(registry.world) {
            let index = event.event_index.unwrap_or(position as u64);
            owned.push(RawEvent { index, keys: felts(&event.keys)?, data: felts(&event.data)? });
        }
    }
    Ok(owned)
}

pub fn confirmed_row(registry: &Registry, confirmed: &Fold, held: &Held) -> Option<Arc<Row>> {
    let model = registry.model(&held.model)?;
    confirmed.current(model, held.game.unwrap_or(0), &held.key).cloned()
}

fn receipt_status(receipt: &SubscribedReceipt, events: &[RawEvent], hash: &str) -> Result<ReceiptStatus, String> {
    let block = receipt.block_number;
    if receipt.execution_status.as_deref() == Some("REVERTED") {
        return Ok(ReceiptStatus { block, status: "REVERTED".into(), revert_reason: receipt.revert_reason.clone(), status_class: None });
    }
    Ok(match gameplay_rejection(events, hash)? {
        Some(rejection) => ReceiptStatus { block, status: "REJECTED".into(), revert_reason: Some(rejection.reason), status_class: Some(rejection.status_class) },
        None => ReceiptStatus { block, status: receipt.finality_status.clone(), revert_reason: receipt.revert_reason.clone(), status_class: None },
    })
}

async fn read_transactions(rpc: &Rpc, hashes: &[String]) -> Result<Vec<Transaction>, String> {
    let mut transactions = Vec::with_capacity(hashes.len());
    for batch in hashes.chunks(TRANSACTION_READ_CONCURRENCY) {
        let reads = batch.iter().map(|hash| rpc.request::<Transaction>("starknet_getTransactionByHash", json!([hash])));
        for (hash, read) in batch.iter().zip(join_all(reads).await) {
            let transaction = read?;
            if transaction.transaction_hash.as_deref().and_then(Felt::parse) != Felt::parse(hash) {
                return Err("starknet_getTransactionByHash: hash_mismatch".into());
            }
            transactions.push(transaction);
        }
    }
    Ok(transactions)
}

struct Arrival {
    receipt: SubscribedReceipt,
    hash: String,
    events: Vec<RawEvent>,
    received: Instant,
}

type Refolded = Vec<(Receipt, Vec<Change>)>;

impl Follower {
    fn ingestion(&self) -> Ingestion<'_> {
        Ingestion { registry: &self.shared.registry, definitions: &self.shared.definitions }
    }

    pub async fn rebuild_overlay(&self, phases: &HeadPhases) -> Result<(), String> {
        let block = phases.wait(Phase::Overlay, self.rpc.read_preconfirmed(self.shared.registry.world)).await?;
        if self.is_past_the_next_block(&block) {
            return Ok(());
        }
        let transactions = phases.wait(Phase::Overlay, read_transactions(&self.rpc, &block.hashes)).await?;
        phases.time(Phase::Overlay, || self.fold_overlay(block, transactions))
    }

    fn is_past_the_next_block(&self, open: &Block) -> bool {
        open.number > self.world.lock().confirmed_block + 1
    }

    fn fold_overlay(&self, block: Block, transactions: Vec<Transaction>) -> Result<(), String> {
        let mut world = self.world.lock();
        if world.halted.is_some() {
            return Ok(());
        }
        let mut pending = self.pending.lock();
        let mut hub = self.shared.hub.lock();
        let prepared = self.prepare(&world.fold, &block).unwrap_or_else(|(hash, error)| {
            self.reject(&mut world, Some(block.number), &hash, &error);
            Vec::new()
        });
        let confirmed = world.fold.clone();
        let held = world.overlay.restart(&confirmed);
        world.overlay.block = Some(block.number);
        self.shared.publish(&world);
        for (hash, transaction) in block.hashes.iter().zip(&transactions) {
            let publications = self.record_route(&mut pending, hash, transaction);
            self.shared.publish_statuses(&mut hub, publications);
        }
        let carried = held.into_iter().filter(|receipt| !prepared.iter().any(|block_receipt| block_receipt.hash == receipt.hash));
        let receipts = prepared.iter().cloned().chain(carried).collect();
        let refolded = self.refold(&mut world, &mut pending, receipts);
        self.shared.publish(&world);
        self.publish_refolded(&world, &mut pending, &mut hub, refolded)
    }

    pub fn carry_overlay(&self, world: &mut World, pending: &mut Pending) -> Refolded {
        let confirmed = world.fold.clone();
        let held = world.overlay.restart(&confirmed);
        let receipts = held.into_iter().filter(|receipt| !pending.confirmed.contains(&receipt.hash)).collect();
        self.refold(world, pending, receipts)
    }

    fn refold(&self, world: &mut World, pending: &mut Pending, receipts: Vec<Receipt>) -> Refolded {
        let registry = &self.shared.registry;
        pending.ledger.reset();
        let mut applied = Vec::new();
        for receipt in receipts {
            let Some(changes) = self.apply(world, &receipt) else { continue };
            world.overlay.record(receipt.clone(), changes.clone());
            applied.push((receipt, changes));
        }
        let last_writer: HashMap<(Arc<str>, Arc<str>), usize> =
            applied.iter().enumerate().flat_map(|(position, (_, changes))| changes.iter().map(move |change| ((change.model.clone(), change.entity.clone()), position))).collect();
        applied
            .into_iter()
            .enumerate()
            .map(|(position, (receipt, changes))| {
                let last = changes.into_iter().filter(|change| last_writer[&(change.model.clone(), change.entity.clone())] == position).collect();
                (receipt, pending.ledger.delta(last, |held| confirmed_row(registry, &world.fold, held)))
            })
            .collect()
    }

    pub fn publish_refolded(&self, world: &World, pending: &mut Pending, hub: &mut Hub, refolded: Refolded) -> Result<(), String> {
        for (receipt, delta) in refolded {
            self.shared.broadcast(hub, delta, receipt.block, true, Some(&receipt.hash), None)?;
        }
        let registry = &self.shared.registry;
        let reverts = pending.ledger.settle_reverts(|held| confirmed_row(registry, &world.fold, held));
        self.shared.broadcast(hub, reverts, world.overlay.block, true, None, None)
    }

    fn apply(&self, world: &mut World, receipt: &Receipt) -> Option<Vec<Change>> {
        let mut fold = world.overlay.fold.clone();
        let mut changes = Vec::new();
        if let Err(error) = self.ingestion().apply_receipt(&mut fold, (world.confirmed_block + 1, &receipt.hash), &receipt.decoded, &mut changes) {
            self.reject(world, receipt.block, &receipt.hash, &error);
            return None;
        }
        world.overlay.fold = fold;
        Some(collapse(changes))
    }

    fn prepare(&self, confirmed: &Fold, block: &Block) -> Result<Vec<Receipt>, (String, String)> {
        let ingestion = self.ingestion();
        let mut preview = confirmed.clone();
        let mut prepared = Vec::new();
        for (index, (hash, events)) in block.hashes.iter().zip(&block.transactions).enumerate() {
            if events.is_empty() {
                continue;
            }
            let decoded = ingestion.decode_receipt(Some(block.number), hash, index, events).map_err(|error| (hash.clone(), error))?;
            ingestion.apply_receipt(&mut preview, (block.number, hash), &decoded, &mut Vec::new()).map_err(|error| (hash.clone(), error))?;
            prepared.push(Receipt { hash: hash.clone(), block: Some(block.number), decoded: Arc::new(decoded) });
        }
        Ok(prepared)
    }

    pub fn accept_receipt(&self, message: Value, received: Instant) -> Result<(), String> {
        let receipt: SubscribedReceipt = serde_json::from_value(message).map_err(|error| format!("Madara sent a malformed receipt: {error}"))?;
        let mut world = self.world.lock();
        if world.halted.is_some() || !self.shared.streams() || receipt.finality_status != "PRE_CONFIRMED" {
            return Ok(());
        }
        let arrival = Arrival {
            hash: felt_hex(&receipt.transaction_hash),
            events: world_events(&self.shared.registry, &receipt.events)?,
            receipt,
            received,
        };
        let mut pending = self.pending.lock();
        if pending.confirmed.contains(&arrival.hash) {
            return Ok(());
        }
        let mut hub = self.shared.hub.lock();
        let first = !world.overlay.holds(&arrival.hash);
        if first && !self.fold_receipt(&mut world, &mut pending, &mut hub, &arrival)? {
            return Ok(());
        }
        let status = receipt_status(&arrival.receipt, &arrival.events, &arrival.hash)?;
        let publications: Vec<Publication> = pending.routes.receipt(&arrival.hash, status).into_iter().collect();
        self.shared.publish_statuses(&mut hub, publications);
        drop((hub, pending, world));
        if first {
            self.shared.latency.record_receipt(received.elapsed());
        }
        Ok(())
    }

    fn fold_receipt(&self, world: &mut World, pending: &mut Pending, hub: &mut Hub, arrival: &Arrival) -> Result<bool, String> {
        let hash = arrival.hash.as_str();
        let reverted = arrival.receipt.execution_status.as_deref() == Some("REVERTED");
        let decoded = if reverted { Ok(Vec::new()) } else { self.ingestion().decode_receipt(None, hash, 0, &arrival.events) };
        let decoded = match decoded {
            Ok(decoded) => decoded,
            Err(error) => {
                self.reject(world, None, hash, &error);
                self.shared.publish(world);
                return Ok(false);
            }
        };
        let receipt = Receipt { hash: hash.to_string(), block: None, decoded: Arc::new(decoded) };
        let Some(changes) = self.apply(world, &receipt) else {
            self.shared.publish(world);
            return Ok(false);
        };
        let registry = &self.shared.registry;
        let delta = pending.ledger.delta(changes.clone(), |held| confirmed_row(registry, &world.fold, held));
        world.overlay.record(receipt, changes);
        self.shared.publish(world);
        let acting = pending.routes.sender(hash).map(|actor| Acting { actor, received: arrival.received });
        hub.count_receipt(acting.is_some());
        self.shared.broadcast(hub, delta, None, true, Some(hash), acting.as_ref())?;
        Ok(true)
    }
    pub fn accept_transaction(&self, message: Value) -> Result<(), String> {
        let body = message.get("transaction").filter(|transaction| transaction.is_object()).unwrap_or(&message);
        let transaction: Transaction = serde_json::from_value(body.clone()).map_err(|error| format!("Madara sent a malformed transaction: {error}"))?;
        let hash = message
            .get("transaction_hash")
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| transaction.transaction_hash.clone())
            .ok_or("Subscribed transaction has no transaction hash")?;
        let _world = self.world.lock();
        if !self.shared.streams() {
            return Ok(());
        }
        let mut pending = self.pending.lock();
        let mut hub = self.shared.hub.lock();
        let publications = self.record_route(&mut pending, &felt_hex(&hash), &transaction);
        self.shared.publish_statuses(&mut hub, publications);
        Ok(())
    }

    fn record_route(&self, pending: &mut Pending, hash: &str, transaction: &Transaction) -> Vec<Publication> {
        let scopes = transaction_scopes(self.shared.registry.world, transaction)
            .inspect_err(|error| eprintln!("{}", json!({ "event": "herald_native_transaction_routing_failed", "transactionHash": hash, "error": error })))
            .ok();
        pending.routes.record(hash, transaction.sender(), scopes)
    }

    fn reject(&self, world: &mut World, block: Option<u64>, hash: &str, error: &str) {
        eprintln!(
            "{}",
            json!({ "event": "herald_native_receipt_rejected", "block": block, "transactionHash": hash, "error": error, "confirmed": false, "foldHalted": false })
        );
        world.undecodable_events += 1;
    }
}
