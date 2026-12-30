use futures_util::future::join_all;
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::Arc;
use std::time::Instant;

use crate::felt::Felt;
use crate::fold::{Change, Fold};
use crate::ingest::Ingestion;
use crate::live::Follower;
use crate::outcome::{Transaction, gameplay_rejection, transaction_scopes};
use crate::overlay::{Overlay, Publication, Receipt, ReceiptStatus, Routes, Untold, collapse};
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
    block_number: u64,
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

fn receipt_status(receipt: &SubscribedReceipt, events: &[RawEvent], hash: &str) -> Result<ReceiptStatus, String> {
    let block = Some(receipt.block_number);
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

fn is_the_next_block(world: &World, open: &Block) -> bool {
    open.number == world.confirmed_block + 1
}

struct Arrival {
    receipt: SubscribedReceipt,
    hash: String,
    events: Vec<RawEvent>,
    received: Instant,
}

impl Follower {
    fn ingestion(&self) -> Ingestion<'_> {
        Ingestion { registry: &self.shared.registry, definitions: &self.shared.definitions }
    }

    pub async fn rebuild_overlay(&self, phases: &HeadPhases) -> Result<(), String> {
        let block = phases.wait(Phase::Overlay, self.rpc.read_preconfirmed(self.shared.registry.world)).await?;
        if !is_the_next_block(&self.world.lock(), &block) {
            return Ok(());
        }
        let transactions = phases.wait(Phase::Overlay, read_transactions(&self.rpc, &block.hashes)).await?;
        phases.time(Phase::Overlay, || self.fold_overlay(block, transactions));
        Ok(())
    }

    pub fn fold_overlay(&self, block: Block, transactions: Vec<Transaction>) {
        let mut world = self.world.lock();
        if world.halted.is_some() || !is_the_next_block(&world, &block) {
            return;
        }
        let mut routes = self.routes.lock();
        let mut hub = self.shared.hub.lock();
        let prepared = self.prepare(&world.fold, &block).unwrap_or_else(|(hash, error)| {
            self.reject(&mut world, Some(block.number), &hash, &error);
            Vec::new()
        });
        let confirmed = world.fold.clone();
        let shown = world.overlay.restart(&confirmed);
        world.overlay.block = Some(block.number);
        self.shared.publish(&world);
        for (hash, transaction) in block.hashes.iter().zip(&transactions) {
            let publications = self.record_route(&mut routes, hash, transaction);
            self.shared.publish_statuses(&mut hub, publications);
        }
        let carried = shown.receipts().filter(|receipt| !prepared.iter().any(|block_receipt| block_receipt.hash == receipt.hash));
        self.refold(&mut world, prepared.iter().chain(carried));
        self.shared.publish(&world);
        let untold = Untold::between(&self.shared.registry, &shown, &world.overlay, Vec::new());
        self.shared.publish_waiting(&mut hub, world.overlay.block, untold.plays, untold.taken_back);
    }

    pub fn carry_overlay(&self, world: &mut World) -> Overlay {
        let confirmed = world.fold.clone();
        let shown = world.overlay.restart(&confirmed);
        let confirmed_block = world.confirmed_block;
        self.refold(world, shown.receipts().filter(|receipt| receipt.waits_for > confirmed_block));
        shown
    }

    fn refold<'r>(&self, world: &mut World, receipts: impl Iterator<Item = &'r Receipt>) {
        for receipt in receipts {
            let Some(applied) = self.apply(world, receipt) else { continue };
            world.overlay.record(&self.shared.registry, receipt.clone(), applied);
        }
    }

    fn apply(&self, world: &mut World, receipt: &Receipt) -> Option<(Fold, Vec<Change>)> {
        let mut fold = world.overlay.fold.clone();
        let mut changes = Vec::new();
        if let Err(error) = self.ingestion().apply_receipt(&mut fold, (world.confirmed_block + 1, &receipt.hash), &receipt.decoded, &mut changes) {
            self.reject(world, receipt.block, &receipt.hash, &error);
            return None;
        }
        Some((fold, collapse(changes)))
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
            prepared.push(Receipt { hash: hash.clone(), block: Some(block.number), waits_for: block.number, decoded: Arc::new(decoded) });
        }
        Ok(prepared)
    }

    pub fn accept_receipt(&self, message: Value, received: Instant) -> Result<(), String> {
        let receipt: SubscribedReceipt = serde_json::from_value(message).map_err(|error| format!("Madara sent a malformed receipt: {error}"))?;
        let mut world = self.world.lock();
        if world.halted.is_some() || !self.shared.streams() || receipt.finality_status != "PRE_CONFIRMED" || receipt.block_number <= world.confirmed_block {
            return Ok(());
        }
        let arrival = Arrival {
            hash: felt_hex(&receipt.transaction_hash),
            events: world_events(&self.shared.registry, &receipt.events)?,
            receipt,
            received,
        };
        let mut routes = self.routes.lock();
        let mut hub = self.shared.hub.lock();
        let first = !world.overlay.holds(&arrival.hash);
        if first && !self.fold_receipt(&mut world, &routes, &mut hub, &arrival) {
            return Ok(());
        }
        let status = receipt_status(&arrival.receipt, &arrival.events, &arrival.hash)?;
        let publications: Vec<Publication> = routes.receipt(&arrival.hash, status).into_iter().collect();
        self.shared.publish_statuses(&mut hub, publications);
        drop((hub, routes, world));
        if first {
            self.shared.latency.record_receipt(received.elapsed());
        }
        Ok(())
    }

    fn fold_receipt(&self, world: &mut World, routes: &Routes, hub: &mut Hub, arrival: &Arrival) -> bool {
        let hash = arrival.hash.as_str();
        let reverted = arrival.receipt.execution_status.as_deref() == Some("REVERTED");
        let decoded = if reverted { Ok(Vec::new()) } else { self.ingestion().decode_receipt(None, hash, 0, &arrival.events) };
        let decoded = match decoded {
            Ok(decoded) => decoded,
            Err(error) => {
                self.reject(world, None, hash, &error);
                self.shared.publish(world);
                return false;
            }
        };
        let receipt = Receipt { hash: hash.to_string(), block: None, waits_for: arrival.receipt.block_number, decoded: Arc::new(decoded) };
        let Some(applied) = self.apply(world, &receipt) else {
            self.shared.publish(world);
            return false;
        };
        let untold = world.overlay.hear(&self.shared.registry, receipt, applied);
        self.shared.publish(world);
        let acting = routes.sender(hash).map(|actor| Acting { actor, received: arrival.received });
        hub.count_receipt(acting.is_some());
        self.shared.broadcast(hub, untold, None, true, Some(hash), acting.as_ref());
        true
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
        let mut routes = self.routes.lock();
        let mut hub = self.shared.hub.lock();
        let publications = self.record_route(&mut routes, &felt_hex(&hash), &transaction);
        self.shared.publish_statuses(&mut hub, publications);
        Ok(())
    }

    fn record_route(&self, routes: &mut Routes, hash: &str, transaction: &Transaction) -> Vec<Publication> {
        let scopes = transaction_scopes(self.shared.registry.world, transaction)
            .inspect_err(|error| eprintln!("{}", json!({ "event": "herald_native_transaction_routing_failed", "transactionHash": hash, "error": error })))
            .ok();
        routes.record(hash, transaction.sender(), scopes)
    }

    fn reject(&self, world: &mut World, block: Option<u64>, hash: &str, error: &str) {
        eprintln!(
            "{}",
            json!({ "event": "herald_native_receipt_rejected", "block": block, "transactionHash": hash, "error": error, "confirmed": false, "foldHalted": false })
        );
        world.undecodable_events += 1;
    }
}
