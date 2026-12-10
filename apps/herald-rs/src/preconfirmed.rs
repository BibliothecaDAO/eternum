use futures_util::future::join_all;
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::Arc;

use crate::decode::Decoded;
use crate::felt::Felt;
use crate::fold::{Change, Fold, Row};
use crate::ingest::Ingestion;
use crate::live::{Follower, Pending, collapse};
use crate::outcome::{Transaction, gameplay_rejection, transaction_scopes};
use crate::overlay::{Held, OverlayTransaction, Publication, ReceiptStatus};
use crate::rpc::{Block, RawEvent, Rpc};
use crate::schema::Registry;
use crate::stream::Hub;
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

type Prepared = Vec<(String, Vec<Decoded>)>;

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

fn confirmed_row(registry: &Registry, confirmed: &Fold, held: &Held) -> Option<Arc<Row>> {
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

impl Follower {
    fn ingestion(&self) -> Ingestion<'_> {
        Ingestion { registry: &self.shared.registry, definitions: &self.shared.definitions }
    }

    pub async fn rebuild_overlay(&self) -> Result<(), String> {
        let block = self.rpc.read_preconfirmed(self.shared.registry.world).await?;
        let transactions = read_transactions(&self.rpc, &block.hashes).await?;
        let mut world = self.world.lock();
        let mut pending = self.pending.lock();
        let mut hub = self.shared.hub.lock();
        let confirmed = world.fold.clone();
        world.overlay.reset(&confirmed);
        pending.ledger.reset();
        match self.prepare(&world.overlay.fold, &block) {
            Ok(prepared) => self.apply_block(&mut world, &mut pending, &mut hub, &block, &transactions, prepared)?,
            Err((hash, error)) => self.reject(&mut world, Some(block.number), &hash, &error),
        }
        let registry = &self.shared.registry;
        let reverts = pending.ledger.settle_reverts(|held| confirmed_row(registry, &world.fold, held));
        self.shared.publish(&world);
        self.shared.broadcast(&mut hub, reverts, world.overlay.block, true, None)
    }

    fn prepare(&self, overlay: &Fold, block: &Block) -> Result<Prepared, (String, String)> {
        let ingestion = self.ingestion();
        let mut preview = overlay.clone();
        let mut prepared = Vec::new();
        for (index, (hash, events)) in block.hashes.iter().zip(&block.transactions).enumerate() {
            if events.is_empty() {
                continue;
            }
            let decoded = ingestion.decode_receipt(Some(block.number), hash, index, events).map_err(|error| (hash.clone(), error))?;
            ingestion.apply_receipt(&mut preview, &decoded, &mut Vec::new()).map_err(|error| (hash.clone(), error))?;
            prepared.push((hash.clone(), decoded));
        }
        Ok(prepared)
    }

    fn apply_block(&self, world: &mut World, pending: &mut Pending, hub: &mut Hub, block: &Block, transactions: &[Transaction], prepared: Prepared) -> Result<(), String> {
        world.overlay.block = Some(block.number);
        self.shared.publish(world);
        for (hash, transaction) in block.hashes.iter().zip(transactions) {
            let publications = self.record_route(pending, hash, transaction);
            self.shared.publish_statuses(hub, publications);
        }
        for (hash, decoded) in prepared {
            let mut changes = Vec::new();
            self.ingestion().apply_receipt(&mut world.overlay.fold, &decoded, &mut changes)?;
            self.publish_overlay_transaction(world, pending, hub, Some(block.number), hash, changes)?;
        }
        Ok(())
    }

    pub fn accept_receipt(&self, message: Value) -> Result<(), String> {
        let receipt: SubscribedReceipt = serde_json::from_value(message).map_err(|error| format!("Madara sent a malformed receipt: {error}"))?;
        let mut world = self.world.lock();
        if world.halted.is_some() || receipt.finality_status != "PRE_CONFIRMED" {
            return Ok(());
        }
        let hash = felt_hex(&receipt.transaction_hash);
        let events = world_events(&self.shared.registry, &receipt.events)?;
        let mut pending = self.pending.lock();
        let mut hub = self.shared.hub.lock();
        if !world.overlay.holds(&hash) && !self.apply_receipt(&mut world, &mut pending, &mut hub, &receipt, &hash, &events)? {
            return Ok(());
        }
        let status = receipt_status(&receipt, &events, &hash)?;
        let publications: Vec<Publication> = pending.routes.receipt(&hash, status).into_iter().collect();
        self.shared.publish_statuses(&mut hub, publications);
        Ok(())
    }

    fn apply_receipt(&self, world: &mut World, pending: &mut Pending, hub: &mut Hub, receipt: &SubscribedReceipt, hash: &str, events: &[RawEvent]) -> Result<bool, String> {
        let ingestion = self.ingestion();
        let reverted = receipt.execution_status.as_deref() == Some("REVERTED");
        let mut fold = world.overlay.fold.clone();
        let mut changes = Vec::new();
        let applied = if reverted { Ok(Vec::new()) } else { ingestion.decode_receipt(None, hash, 0, events) }
            .and_then(|decoded| ingestion.apply_receipt(&mut fold, &decoded, &mut changes));
        if let Err(error) = applied {
            self.reject(world, None, hash, &error);
            self.shared.publish(world);
            return Ok(false);
        }
        world.overlay.fold = fold;
        self.publish_overlay_transaction(world, pending, hub, None, hash.to_string(), changes)?;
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

    fn publish_overlay_transaction(&self, world: &mut World, pending: &mut Pending, hub: &mut Hub, block: Option<u64>, hash: String, changes: Vec<Change>) -> Result<(), String> {
        let registry = &self.shared.registry;
        let changes = collapse(changes);
        world.overlay.record(registry, OverlayTransaction { block, hash: hash.clone(), changes: changes.clone() });
        self.shared.publish(world);
        if changes.is_empty() {
            return Ok(());
        }
        let delta = pending.ledger.delta(changes, |held| confirmed_row(registry, &world.fold, held));
        self.shared.broadcast(hub, delta, block, true, Some(&hash))
    }

    fn reject(&self, world: &mut World, block: Option<u64>, hash: &str, error: &str) {
        eprintln!(
            "{}",
            json!({ "event": "herald_native_receipt_rejected", "block": block, "transactionHash": hash, "error": error, "confirmed": false, "foldHalted": false })
        );
        world.undecodable_events += 1;
    }
}
