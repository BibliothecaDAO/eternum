mod checkpoint;
mod database;
mod days;
mod decode;
mod deployment;
mod directory;
mod directory_index;
mod facts;
mod felt;
mod fold;
mod frontier;
mod history;
mod history_routes;
mod query;
mod hash;
mod http;
mod ingest;
mod live;
mod manifest;
mod names;
mod node;
mod outcome;
mod overlay;
mod preconfirmed;
mod quests;
mod review_freeze;
mod roster;
mod rpc;
mod rules;
mod schema;
mod holdings;
mod home_ring;
mod scope;
mod socket;
mod stream;
mod subscription;
mod tables;
mod troops;
mod values;
mod watch;
mod world;

use mimalloc::MiMalloc;
use serde_json::json;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{Mutex, oneshot};

use checkpoint::{CheckpointStore, StoredCheckpoint};
use felt::Felt;
use fold::Fold;
use frontier::{DayClosing, opening_timestamp};
use history::History;
use overlay::Overlay;
use ingest::{Ingestion, REPLAY_WINDOW_BLOCKS, ReplayError};
use live::{Checkpoints, Follower, Shared};
use rpc::Rpc;
use rules::{ReleaseDefinitions, restore_release_rules};
use schema::{Registry, WorldDocument};
use world::{Halt, World};

#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

struct Config {
    database_url: String,
    manifest_path: String,
    port: u16,
    public_rpc_url: String,
    rpc_url: String,
    trusted_proxy: Option<IpAddr>,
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
        port: required("PORT")?
            .parse()
            .ok()
            .filter(|port| *port > 0)
            .ok_or("Invalid PORT")?,
        public_rpc_url: required("HERALD_PUBLIC_RPC_URL")?,
        rpc_url: required("HERALD_RPC_URL")?,
        trusted_proxy: trusted_proxy()?,
    })
}

fn trusted_proxy() -> Result<Option<IpAddr>, String> {
    match std::env::var("RPC_TRUSTED_PROXY").map(|value| value.trim().to_string()) {
        Ok(value) if !value.is_empty() => value.parse::<IpAddr>().map(|proxy| Some(proxy.to_canonical())).map_err(|_| "RPC_TRUSTED_PROXY must be one IP address".to_string()),
        _ => Ok(None),
    }
}

fn websocket_url(rpc_url: &str) -> String {
    match rpc_url.split_once("://") {
        Some(("https", rest)) => format!("wss://{rest}"),
        Some((_, rest)) => format!("ws://{rest}"),
        None => rpc_url.to_string(),
    }
}

fn load_registry(text: &str) -> Result<Registry, String> {
    let document: WorldDocument = serde_json::from_str(text).map_err(|error| error.to_string())?;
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

struct Loaded {
    fold: Fold,
    confirmed_block: u64,
    checkpoint_block: Option<u64>,
    halted: Option<Halt>,
    store: CheckpointStore,
    history: History,
}

async fn load_world(
    config: &Config,
    registry: &Registry,
    definitions: &ReleaseDefinitions,
) -> Result<Loaded, String> {
    let started = Instant::now();
    let rpc = Rpc::new(&config.rpc_url);
    let chain = rpc.chain_id().await?;
    assert_shard_chain(registry, &chain)?;
    let world = registry.world.hex();
    let store = CheckpointStore::connect(&config.database_url).await?;
    let history = History::connect(&config.database_url, &chain, &world, registry.schema.events.iter().map(|event| event.name.clone()).collect()).await?;
    let stored = resumable(store.load(&chain, &world).await?, &history).await?;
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
    let mut halted = None;
    let mut checkpoint_block = confirmed;
    let mut from = confirmed.map_or(0, |block| block + 1);
    while from <= target {
        let to = (from + REPLAY_WINDOW_BLOCKS - 1).min(target);
        let window = match ingestion.read_window(&rpc, from, to).await {
            Ok(window) => window,
            Err(ReplayError::Read(error)) => return Err(error),
            Err(ReplayError::Rejected(rejected)) => {
                halted = Some(reject(rejected));
                break;
            }
        };
        let mut closing = DayClosing::new(opening_timestamp(&rpc, &fold, registry, from).await?);
        let mut applied = fold.clone();
        if let Err(rejected) = ingestion.apply_window(&mut applied, &window, &mut closing) {
            halted = Some(reject(rejected));
            break;
        }
        history.record_window(registry, &window, &closing).await?;
        fold = applied;
        decoded_events += window.decoded_events;
        store
            .save(
                &chain,
                &world,
                window.through_block,
                std::sync::Arc::new(fold.checkpoint_json(registry)),
            )
            .await?;
        confirmed = Some(window.through_block);
        checkpoint_block = confirmed;
        from = window.through_block + 1;
    }
    println!(
        "{}",
        json!({
            "event": "herald_native_loaded",
            "checkpointBlock": checkpoint_block,
            "restoredMs": restored_ms,
            "startupMs": started.elapsed().as_millis(),
            "decoded_events": decoded_events,
            "retained_rows": fold.retained_rows(),
            "invariant_violations": fold.invariant_violations,
        })
    );
    review_freeze::evict_frozen(&history, registry, &mut fold)?;
    Ok(Loaded {
        fold,
        confirmed_block: confirmed.unwrap_or(0),
        checkpoint_block,
        halted,
        store,
        history,
    })
}

async fn resumable(stored: Option<StoredCheckpoint>, history: &History) -> Result<Option<StoredCheckpoint>, String> {
    let Some(stored) = stored else { return Ok(None) };
    let through = history.progress(true).await?;
    Ok(through.is_some_and(|through| through >= stored.confirmed_block).then_some(stored))
}

fn reject(rejected: ingest::Rejected) -> Halt {
    eprintln!(
        "{}",
        json!({ "event": "herald_native_receipt_rejected", "block": rejected.block, "transactionHash": rejected.transaction_hash, "error": rejected.reason, "confirmed": true, "foldHalted": true })
    );
    Halt {
        block: rejected.block,
        transaction_hash: rejected.transaction_hash,
        error: rejected.reason,
    }
}

#[tokio::main]
async fn main() {
    if let Err(error) = run().await {
        eprintln!("{}", json!({ "event": "herald_fatal", "error": error }));
        std::process::exit(1);
    }
}

async fn shutdown_signal() {
    let mut terminate = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        .expect("signal handler");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = terminate.recv() => {}
    }
}

async fn run() -> Result<(), String> {
    if std::env::args().nth(1).as_deref() == Some("move-history") {
        return history::move_history(&required("DATABASE_URL")?).await;
    }
    let config = read_config()?;
    let document = deployment::deployed_document(&config.manifest_path, config.port, &config.public_rpc_url).await?;
    let registry = load_registry(&document)?;
    let manifest = manifest::build_shard_manifest(&document, &config.public_rpc_url)?;
    let schemas = manifest::published_schemas(&document)?;
    let definitions = ReleaseDefinitions::load()?;
    let loaded = load_world(&config, &registry, &definitions).await?;
    let halted = loaded.halted.is_some();
    let world = World {
        overlay: Overlay::new(&loaded.fold),
        fold: loaded.fold,
        confirmed_block: loaded.confirmed_block,
        confirmed_timestamp: None,
        clock: 0,
        halted: loaded.halted,
        undecodable_events: u64::from(halted),
    };
    let (shared, ring_requests) = Shared::new(registry, definitions, loaded.history, manifest, schemas, world.clone(), config.trusted_proxy);
    let shared = Arc::new(shared);
    let reading_rings = tokio::spawn(live::read_rings(shared.clone(), Arc::new(Rpc::new(&config.rpc_url)), ring_requests));
    let checkpoints = Arc::new(Mutex::new(Checkpoints::new(
        loaded.store,
        loaded.checkpoint_block.unwrap_or(0),
    )));
    let follower = Follower {
        world: parking_lot::Mutex::new(world),
        pending: Default::default(),
        shared: shared.clone(),
        rpc: Rpc::new(&config.rpc_url),
        checkpoints: checkpoints.clone(),
        window_timestamp: Default::default(),
    };
    let (ready, subscribed) = oneshot::channel();
    let mut following = tokio::spawn(follower.follow(websocket_url(&config.rpc_url), ready));
    tokio::select! {
        _ = subscribed => {}
        ended = &mut following => return Err(ended.map_err(|error| error.to_string())?.err().unwrap_or_default()),
    }
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", config.port))
        .await
        .map_err(|error| error.to_string())?;
    let app = axum::Router::new()
        .fallback(http::answer)
        .with_state(shared.clone());
    let serving = tokio::spawn(async move { axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).await });
    println!(
        "{}",
        json!({ "event": "herald_ready", "chain": shared.chain, "confirmedBlock": shared.head().world.confirmed_block, "port": config.port })
    );
    let outcome = tokio::select! {
        _ = shutdown_signal() => Ok(()),
        ended = &mut following => Err(ended.map_err(|error| error.to_string())?.err().unwrap_or_default()),
    };
    following.abort();
    serving.abort();
    reading_rings.abort();
    checkpoints.lock().await.save_now(&shared).await?;
    outcome
}
