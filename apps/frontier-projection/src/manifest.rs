use serde_json::{Map, Value, json};
use std::collections::HashMap;

fn hex_at_most(value: &Value, digits: usize) -> Option<&str> {
    let text = value.as_str()?;
    let hex = text
        .strip_prefix("0x")
        .or_else(|| text.strip_prefix("0X"))?;
    (!hex.is_empty() && hex.len() <= digits && hex.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .then_some(text)
}

fn is_nonzero_hex(value: &Value, digits: usize) -> bool {
    hex_at_most(value, digits).is_some_and(|text| text[2..].bytes().any(|byte| byte != b'0'))
}

fn prepared_shard(document: &Value) -> Result<&Value, String> {
    let shard = document
        .get("shard")
        .filter(|shard| shard.is_object())
        .ok_or("Deployment document has no shard record; redeploy with the current deployer")?;
    if hex_at_most(&shard["guardianPublicKey"], 64).is_none() {
        return Err(
            "Shard record has no guardian public key; initialize the shard with one".into(),
        );
    }
    if !is_nonzero_hex(&shard["l2GasBound"], 16) {
        return Err(
            "Shard record has no l2GasBound; initialize the shard with its play gas bound".into(),
        );
    }
    if !["x", "y"]
        .iter()
        .all(|axis| is_nonzero_hex(&shard["vrfPublicKey"][axis], 64))
    {
        return Err(
            "Shard record has no VRF public point; initialize the shard with its key".into(),
        );
    }
    Ok(shard)
}

pub fn build_shard_manifest(document: &str, rpc_url: &str) -> Result<String, String> {
    let document: Value = serde_json::from_str(document).map_err(|error| error.to_string())?;
    if !document["native"]["releases"].is_object() {
        return Err("Deployment document lists no releases with their families; redeploy with the current deployer".into());
    }
    let shard = prepared_shard(&document)?;
    let mut contracts: Map<String, Value> =
        shard["contracts"].as_object().cloned().unwrap_or_default();
    contracts.insert("games".into(), document["world"]["address"].clone());
    Ok(json!({
        "version": 1,
        "chainId": shard["chainId"],
        "releases": document["native"]["releases"],
        "rpcUrl": rpc_url,
        "accountClassHash": shard["accountClassHash"],
        "contracts": contracts,
        "guardianPublicKey": shard["guardianPublicKey"],
        "l2GasBound": shard["l2GasBound"],
    })
    .to_string())
}

pub fn pending_shard_manifest(document: &str, rpc_url: &str) -> Result<String, String> {
    let document: Value = serde_json::from_str(document).map_err(|error| error.to_string())?;
    let shard = prepared_shard(&document)?;
    if !["chainId", "accountClassHash"].iter().all(|field| is_nonzero_hex(&shard[field], 64)) {
        return Err("Incomplete pending shard identity".into());
    }
    Ok(json!({
        "version": 1,
        "chainId": shard["chainId"],
        "rpcUrl": rpc_url,
        "accountClassHash": shard["accountClassHash"],
        "contracts": {},
        "guardianPublicKey": shard["guardianPublicKey"],
        "l2GasBound": shard["l2GasBound"],
    })
    .to_string())
}

pub fn names_world(document: &str) -> Result<bool, String> {
    let document: Value = serde_json::from_str(document).map_err(|error| error.to_string())?;
    Ok(document["native"].is_object() && document["world"]["address"].is_string())
}

pub fn published_schemas(document: &str) -> Result<HashMap<String, String>, String> {
    let document: Value = serde_json::from_str(document).map_err(|error| error.to_string())?;
    let schemas = document["native"]["schemas"].as_object().ok_or("The native release publishes no schemas")?;
    Ok(schemas.iter().map(|(identity, schema)| (identity.clone(), schema.to_string())).collect())
}
