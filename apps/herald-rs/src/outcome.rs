use futures_util::future::join_all;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::felt::Felt;
use crate::rpc::{Block, RawEvent, Rpc};
use crate::tables::TABLES;

const READ_CONCURRENCY: usize = 8;
const FINALITIES: [&str; 3] = ["PRE_CONFIRMED", "ACCEPTED_ON_L2", "ACCEPTED_ON_L1"];

pub struct Rejection {
    pub status_class: String,
    pub reason: String,
}

pub struct Receipt {
    hash: String,
    events: bool,
    rejection: Option<Rejection>,
}

pub struct BlockOutline {
    number: u64,
    finality: String,
    receipts: Vec<Receipt>,
}

pub struct Outcome {
    pub scopes: Vec<(u32, String)>,
    pub message: Value,
}

#[derive(Deserialize)]
pub struct Transaction {
    pub transaction_hash: Option<String>,
    pub sender_address: Option<String>,
    pub contract_address: Option<String>,
    pub calldata: Option<Vec<String>>,
}

impl Transaction {
    pub fn sender(&self) -> Option<String> {
        let address = self.sender_address.as_ref().or(self.contract_address.as_ref())?;
        Some(Felt::parse(address).map_or_else(|| address.clone(), |felt| felt.hex()))
    }
}

#[derive(Deserialize)]
struct TransactionStatus {
    finality_status: String,
    execution_status: Option<String>,
    failure_reason: Option<String>,
}

impl BlockOutline {
    pub fn hashes(&self) -> impl Iterator<Item = &str> {
        self.receipts.iter().map(|receipt| receipt.hash.as_str())
    }
}

pub fn outline(block: &Block) -> Result<BlockOutline, (String, String)> {
    let finality = block.status.clone().unwrap_or_default();
    let receipts = block
        .hashes
        .iter()
        .zip(&block.transactions)
        .map(|(hash, events)| {
            let rejection = gameplay_rejection(events, hash).map_err(|error| (hash.clone(), error))?;
            Ok::<_, (String, String)>(Receipt { hash: hash.clone(), events: !events.is_empty(), rejection })
        })
        .collect::<Result<_, _>>()?;
    Ok(BlockOutline { number: block.number, finality, receipts })
}

pub async fn read_outcomes(rpc: &Rpc, world: Felt, blocks: &[BlockOutline]) -> Result<Vec<Outcome>, String> {
    for block in blocks {
        if !FINALITIES.contains(&block.finality.as_str()) {
            return Err("starknet_getBlockWithTxHashes: invalid_finality".into());
        }
    }
    let mut receipts: Vec<(&BlockOutline, &Receipt)> = Vec::new();
    for block in blocks {
        receipts.extend(block.receipts.iter().map(|receipt| (block, receipt)));
    }
    let mut outcomes = Vec::with_capacity(receipts.len());
    for batch in receipts.chunks(READ_CONCURRENCY) {
        for outcome in join_all(batch.iter().map(|(block, receipt)| read_outcome(rpc, world, block, receipt))).await {
            outcomes.push(outcome?);
        }
    }
    Ok(outcomes)
}

async fn read_outcome(rpc: &Rpc, world: Felt, block: &BlockOutline, receipt: &Receipt) -> Result<Outcome, String> {
    let transaction: Transaction = rpc.request("starknet_getTransactionByHash", json!([receipt.hash])).await?;
    if transaction.transaction_hash.as_deref().and_then(Felt::parse).map(|hash| hash.hex()) != Some(receipt.hash.clone()) {
        return Err("starknet_getTransactionByHash: hash_mismatch".into());
    }
    let scopes = transaction_scopes(world, &transaction).unwrap_or_else(|error| {
        eprintln!(
            "{}",
            json!({ "event": "herald_native_transaction_routing_failed", "transactionHash": receipt.hash, "error": error })
        );
        Vec::new()
    });
    let mut execution = receipt.events.then(|| "SUCCEEDED".to_string());
    let mut revert_reason = None;
    if !receipt.events && !scopes.is_empty() {
        let status: TransactionStatus = rpc.request("starknet_getTransactionStatus", json!([receipt.hash])).await?;
        let executed = matches!(status.execution_status.as_deref(), Some("SUCCEEDED" | "REVERTED"));
        if !executed || !FINALITIES.contains(&status.finality_status.as_str()) {
            return Err("starknet_getTransactionStatus: not_executed".into());
        }
        execution = status.execution_status;
        revert_reason = status.failure_reason;
    }
    let reverted = execution.as_deref() == Some("REVERTED");
    let rejection = receipt.rejection.as_ref().filter(|_| !reverted);
    let status = match (reverted, rejection) {
        (true, _) => "REVERTED",
        (false, Some(_)) => "REJECTED",
        (false, None) => &block.finality,
    };
    let mut message = json!({ "block": block.number, "hash": receipt.hash, "status": status });
    if let Some(reason) = rejection.map(|rejection| rejection.reason.clone()).or(revert_reason) {
        message["revert_reason"] = json!(reason);
    }
    if let Some(rejection) = rejection {
        message["status_class"] = json!(rejection.status_class);
    }
    Ok(Outcome { scopes, message })
}

pub fn transaction_scopes(world: Felt, transaction: &Transaction) -> Result<Vec<(u32, String)>, String> {
    let (Some(calldata), Some(sender)) = (&transaction.calldata, &transaction.sender_address) else {
        return Ok(Vec::new());
    };
    if calldata.is_empty() {
        return Ok(Vec::new());
    }
    let calldata = calldata
        .iter()
        .map(|felt| Felt::parse(felt).ok_or("Malformed account calldata"))
        .collect::<Result<Vec<_>, _>>()?;
    let sender = Felt::parse(sender).ok_or("Malformed account calldata")?.decimal();
    let play = Felt::parse(&TABLES.play_selector).ok_or("Invalid play selector")?;
    let mut scopes: Vec<(u32, String)> = Vec::new();
    for (address, selector, arguments) in account_calls(&calldata)? {
        if address != world || selector != play {
            continue;
        }
        let game = arguments
            .first()
            .and_then(Felt::low_u64)
            .filter(|game| arguments[0].bits() <= 64 && *game > 0 && *game < 1 << 32)
            .ok_or("Malformed play call")? as u32;
        if !scopes.iter().any(|(known, actor)| *known == game && *actor == sender) {
            scopes.push((game, sender.clone()));
        }
    }
    Ok(scopes)
}

type AccountCall<'a> = (Felt, Felt, &'a [Felt]);

fn account_calls(calldata: &[Felt]) -> Result<Vec<AccountCall<'_>>, String> {
    let count = bounded_length(&calldata[0], calldata.len() / 3)?;
    let mut calls = Vec::new();
    let mut offset = 1;
    for _ in 0..count {
        let header: Vec<Felt> = (0..3).map(|index| calldata.get(offset + index).copied().unwrap_or_default()).collect();
        offset += 3;
        let size = bounded_length(&header[2], calldata.len().saturating_sub(offset))?;
        calls.push((header[0], header[1], &calldata[offset.min(calldata.len())..(offset + size).min(calldata.len())]));
        offset += size;
    }
    if offset != calldata.len() {
        return Err("Trailing account calldata".into());
    }
    Ok(calls)
}

fn bounded_length(value: &Felt, limit: usize) -> Result<usize, String> {
    value
        .low_u64()
        .filter(|length| value.bits() <= 53 && *length as usize <= limit)
        .map(|length| length as usize)
        .ok_or_else(|| "Malformed account calldata".into())
}

pub fn gameplay_rejection(events: &[RawEvent], hash: &str) -> Result<Option<Rejection>, String> {
    let selector = Felt::parse(&TABLES.gameplay_rejected_selector).ok_or("Invalid rejection selector")?;
    let transaction = Felt::parse(hash).ok_or("Invalid transaction hash")?;
    let found: Vec<&RawEvent> = events
        .iter()
        .filter(|event| event.keys.first() == Some(&selector) && event.keys.get(4) == Some(&transaction))
        .collect();
    if found.len() > 1 {
        return Err(format!("Ambiguous gameplay rejection: one transaction has {}", found.len()));
    }
    let Some(event) = found.first() else { return Ok(None) };
    let version = event.keys.get(1).and_then(Felt::low_u64);
    let game = event.keys.get(2).filter(|game| game.bits() <= 32).and_then(Felt::low_u64).unwrap_or(0);
    if event.keys.len() != 5 || version != Some(1) || event.keys[1].bits() > 64 || game == 0 {
        return Err("Malformed gameplay rejection".into());
    }
    let (status_class, reason) = event.data.split_first().ok_or("Malformed gameplay rejection")?;
    Ok(Some(Rejection {
        status_class: if status_class.is_zero() { String::new() } else { short_string(status_class) },
        reason: byte_array(reason)?,
    }))
}

fn byte_array(fields: &[Felt]) -> Result<String, String> {
    let count = fields
        .first()
        .filter(|count| count.bits() <= 53)
        .and_then(Felt::low_u64)
        .map(|count| count as usize)
        .filter(|count| fields.len() == count + 3)
        .ok_or("Malformed native rejection reason")?;
    let words = &fields[1..count + 1];
    let pending = fields[count + 1];
    let length = fields[count + 2].low_u64().filter(|_| fields[count + 2].bits() <= 64).unwrap_or(u64::MAX);
    if words.iter().any(|word| word.bits() > 248) || length >= 31 || pending.bits() > 8 * length as u32 {
        return Err("Invalid native rejection reason".into());
    }
    let mut text: String = words.iter().filter(|word| !word.is_zero()).map(short_string).collect();
    if !pending.is_zero() {
        text.push_str(&short_string(&pending));
    }
    Ok(text)
}

fn short_string(felt: &Felt) -> String {
    let hex = felt.hex();
    let digits = hex.trim_start_matches("0x").as_bytes();
    digits
        .chunks(2)
        .map(|pair| match pair {
            [_, _] => u8::from_str_radix(std::str::from_utf8(pair).expect("hex digits"), 16).map_or('?', char::from),
            [single] => char::from(*single),
            _ => unreachable!("chunks of two"),
        })
        .collect()
}
