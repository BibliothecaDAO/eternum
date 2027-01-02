use crate::decode::{Decoded, field};
use crate::felt::Felt;
use crate::tables::TABLES;
use herald::rpc::{Call, ExecutionStatus};
use herald::stream::Batch;
use serde_json::{Value, json};

pub struct Outcome {
    pub scopes: Vec<(u32, String)>,
    pub message: Value,
}

pub fn outcomes(
    batch: &Batch,
    shown: &[std::sync::Arc<herald::overlay::OverlayTransaction>],
) -> Result<Vec<Outcome>, String> {
    let mut result = Vec::new();
    for receipt in &batch.receipts {
        if !batch.confirmed && shown.iter().any(|tx| tx.hash == receipt.hash) {
            continue;
        }
        let scopes = match transaction_scopes(batch.registry.world, &receipt.call) {
            Ok(scopes) => scopes,
            Err(error) => {
                eprintln!(
                    "{}",
                    json!({"event":"herald_native_transaction_routing_failed","transactionHash":receipt.hash,"error":error})
                );
                continue;
            }
        };
        if scopes.is_empty() {
            continue;
        }
        let mut message = json!({"block":batch.block,"hash":receipt.hash,"status":batch.finality});
        if receipt.execution_status == ExecutionStatus::Reverted {
            message["status"] = json!("REVERTED");
            if let Some(reason) = &receipt.revert_reason {
                message["revert_reason"] = json!(reason);
            }
        } else if let Some(tx) = batch
            .transactions
            .iter()
            .find(|tx| tx.index == receipt.index)
        {
            for event in &tx.events {
                let Decoded::Event { name, fields, .. } = event.decoded.as_ref() else {
                    continue;
                };
                if name != "GameplayRejected" {
                    continue;
                }
                let status = crate::decode::scalar_field(fields, "status_class")
                    .ok_or("Missing rejection status")?;
                message["status"] = json!("REJECTED");
                message["status_class"] = json!(short_string(&status));
                message["revert_reason"] = serde_json::from_str(
                    field(fields, "reason").ok_or("Missing rejection reason")?,
                )
                .map_err(|error| format!("{error}"))?;
            }
        }
        result.push(Outcome { scopes, message });
    }
    Ok(result)
}

pub fn transaction_scopes(world: Felt, transaction: &Call) -> Result<Vec<(u32, String)>, String> {
    let (Some(calldata), Some(sender)) = (&transaction.calldata, &transaction.sender_address)
    else {
        return Ok(Vec::new());
    };
    if calldata.is_empty() {
        return Ok(Vec::new());
    }
    let calldata = calldata
        .iter()
        .map(|felt| Felt::parse(felt).ok_or("Malformed account calldata"))
        .collect::<Result<Vec<_>, _>>()?;
    let sender = Felt::parse(sender)
        .ok_or("Malformed account calldata")?
        .decimal();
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
        if !scopes
            .iter()
            .any(|(known, actor)| *known == game && *actor == sender)
        {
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
        let header: Vec<Felt> = (0..3)
            .map(|index| calldata.get(offset + index).copied().unwrap_or_default())
            .collect();
        offset += 3;
        let size = bounded_length(&header[2], calldata.len().saturating_sub(offset))?;
        calls.push((
            header[0],
            header[1],
            &calldata[offset.min(calldata.len())..(offset + size).min(calldata.len())],
        ));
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

fn short_string(felt: &Felt) -> String {
    if felt.is_zero() {
        return String::new();
    }
    let hex = felt.hex();
    let digits = hex.trim_start_matches("0x").as_bytes();
    digits
        .chunks(2)
        .map(|pair| match pair {
            [_, _] => u8::from_str_radix(std::str::from_utf8(pair).expect("hex digits"), 16)
                .map_or('?', char::from),
            [single] => char::from(*single),
            _ => unreachable!("chunks of two"),
        })
        .collect()
}

#[test]
fn rejection_status_uses_an_empty_class_for_zero() {
    assert_eq!(short_string(&Felt::ZERO), "");
    assert_eq!(short_string(&Felt::from_u64(0x424144)), "BAD");
}
