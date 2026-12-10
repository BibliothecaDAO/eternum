mod checkpoint;
mod decode;
mod felt;
mod fold;
mod ingest;
mod rpc;
mod rules;
mod schema;
mod troops;

use mimalloc::MiMalloc;
use serde_json::json;
use std::time::Instant;

use checkpoint::CheckpointStore;
use felt::Felt;
use fold::Fold;
use ingest::{Ingestion, REPLAY_WINDOW_BLOCKS, ReplayError};
use rpc::Rpc;
use rules::{ReleaseDefinitions, restore_release_rules};
use schema::{Registry, WorldDocument};

#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

struct Config {
    database_url: String,
    manifest_path: String,
    rpc_url: String,
}

fn required(name: &str) -> Result<String, String> {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("{name} is required"))
}

fn read_config() -> Result<Config, String> {
    Ok(Config {
        database_url: required("DATABASE_URL")?,
        manifest_path: required("NATIVE_WORLD_MANIFEST")?,
        rpc_url: required("HERALD_RPC_URL")?,
    })
}

fn load_registry(path: &str) -> Result<Registry, String> {
    let text = std::fs::read_to_string(path).map_err(|error| format!("{path}: {error}"))?;
    let document: WorldDocument = serde_json::from_str(&text).map_err(|error| error.to_string())?;
    Registry::load(document)
}

fn assert_shard_chain(registry: &Registry, chain: &str) -> Result<(), String> {
    let declared = registry
        .shard_chain_id
        .as_deref()
        .ok_or("Incomplete pending shard identity")?;
    if Felt::parse(declared) != Felt::parse(chain) {
        return Err(format!(
            "Herald's node reports chain {chain} but the shard manifest declares {declared}"
        ));
    }
    Ok(())
}

async fn load_world(
    config: &Config,
    registry: &Registry,
    definitions: &ReleaseDefinitions,
) -> Result<(Fold, u64), String> {
    let started = Instant::now();
    let rpc = Rpc::new(&config.rpc_url);
    let chain = rpc.chain_id().await?;
    assert_shard_chain(registry, &chain)?;
    let world = registry.world.hex();
    let store = CheckpointStore::connect(&config.database_url).await?;
    let stored = store.load(&chain, &world).await?;
    let target = rpc.block_number().await?;
    let (mut fold, mut confirmed) = match stored {
        Some(stored) => {
            if stored.confirmed_block > target {
                return Err("Native checkpoint is ahead of chain".into());
            }
            let mut fold = Fold::restore(registry, &stored.json)?;
            restore_release_rules(registry, definitions, &mut fold)?;
            (fold, Some(stored.confirmed_block))
        }
        None => (Fold::new(registry), None),
    };
    let restored_ms = started.elapsed().as_millis();
    let ingestion = Ingestion {
        registry,
        definitions,
    };
    let mut decoded_events = 0usize;
    let mut from = confirmed.map_or(0, |block| block + 1);
    while from <= target {
        let to = (from + REPLAY_WINDOW_BLOCKS - 1).min(target);
        match ingestion.replay_window(&rpc, &mut fold, from, to).await {
            Ok(window) => {
                decoded_events += window.decoded_events;
                store
                    .save(
                        &chain,
                        &world,
                        window.through_block,
                        fold.checkpoint_json(registry),
                    )
                    .await?;
                confirmed = Some(window.through_block);
                from = window.through_block + 1;
            }
            Err(ReplayError::Rejected(rejected)) => {
                eprintln!(
                    "{}",
                    json!({ "event": "herald_receipt_rejected", "block": rejected.block, "transaction_index": rejected.transaction_index, "reason": rejected.reason })
                );
                break;
            }
            Err(ReplayError::Read(error)) => return Err(error),
        }
    }
    println!(
        "{}",
        json!({
            "event": "herald_native_loaded",
            "checkpointBlock": confirmed,
            "restoredMs": restored_ms,
            "startupMs": started.elapsed().as_millis(),
            "decoded_events": decoded_events,
            "retained_rows": fold.retained_rows(),
            "invariant_violations": fold.invariant_violations,
        })
    );
    Ok((fold, confirmed.unwrap_or(0)))
}

#[tokio::main]
async fn main() {
    if let Err(error) = run().await {
        eprintln!("{}", json!({ "event": "herald_fatal", "error": error }));
        std::process::exit(1);
    }
}

async fn run() -> Result<(), String> {
    let config = read_config()?;
    let registry = load_registry(&config.manifest_path)?;
    let definitions = ReleaseDefinitions::load()?;
    let (_fold, _confirmed) = load_world(&config, &registry, &definitions).await?;
    Ok(())
}
