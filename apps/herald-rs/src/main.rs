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
mod handover;
mod hash;
mod history;
mod history_routes;
mod holdings;
mod home_ring;
mod http;
mod ingest;
mod layout;
mod live;
mod manifest;
mod names;
mod node;
mod outcome;
mod overlay;
mod places;
mod port;
mod preconfirmed;
mod query;
mod quests;
mod review_freeze;
mod roster;
mod rpc;
mod rules;
mod schema;
mod scope;
mod socket;
mod stream;
mod subscription;
mod tables;
mod troops;
mod values;
mod watch;
mod watched;
mod world;

use mimalloc::MiMalloc;
use serde_json::json;
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{Mutex, mpsc, oneshot};

use checkpoint::{CheckpointStore, StoredCheckpoint};
use felt::Felt;
use fold::Fold;
use frontier::{DayClosing, opening_timestamp};
use handover::{Predecessor, Seat, TAKE_OVER_LIMIT, Turn};
use history::History;
use overlay::Overlay;
use ingest::{BlockChanges, Ingestion, REPLAY_WINDOW_BLOCKS, ReplayError};
use live::{Checkpoints, Ended, Follower, Shared};
use port::Serving;
use rpc::Rpc;
use rules::{ReleaseDefinitions, restore_release_rules};
use schema::{Registry, WorldDocument};
use world::{Halt, World};

#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

struct Config {
    database_url: String,
    handover_directory: PathBuf,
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
        handover_directory: required("HANDOVER_DIRECTORY")?.into(),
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
    standing: Standing,
    store: CheckpointStore,
    history: History,
}

struct Standing {
    fold: Fold,
    confirmed_block: Option<u64>,
    checkpoint_block: Option<u64>,
    halted: Option<Halt>,
}

#[derive(Clone, Copy)]
struct Recorder<'a> {
    store: &'a CheckpointStore,
    history: &'a History,
}

async fn load_world(config: &Config, registry: &Registry, definitions: &ReleaseDefinitions, seat: &Seat) -> Result<Loaded, String> {
    let started = Instant::now();
    let rpc = Rpc::new(&config.rpc_url);
    let chain = rpc.chain_id().await?;
    assert_shard_chain(registry, &chain)?;
    let world = registry.world.hex();
    let (alone, target) = match seat {
        Seat::Alone(alone) => (Some(alone), rpc.block_number().await?),
        Seat::After(before) => (None, before.meeting.confirmed_block),
    };
    let story_models = registry.schema.events.iter().map(|event| event.name.clone()).collect();
    let store = CheckpointStore::connect(&config.database_url).await?;
    let history = History::connect(&config.database_url, &chain, &world, story_models, alone).await?;
    let stored = resumable(store.load(&chain, &world).await?, &history).await?;
    let (fold, confirmed_block) = match stored {
        Some(stored) => {
            if stored.confirmed_block > rpc.block_number().await? {
                return Err("Native checkpoint is ahead of chain".into());
            }
            let mut fold = Fold::restore(registry, &stored.json)?;
            restore_release_rules(registry, definitions, &mut fold)?;
            (fold, Some(stored.confirmed_block))
        }
        None => (Fold::new(registry), None),
    };
    let restored_ms = started.elapsed().as_millis();
    let mut standing = Standing { fold, confirmed_block, checkpoint_block: confirmed_block, halted: None };
    let recorder = alone.map(|_| Recorder { store: &store, history: &history });
    let ingestion = Ingestion { registry, definitions };
    standing.resume_stopped(&rpc, &ingestion, recorder).await?;
    let decoded_events = standing.catch_up(&rpc, &ingestion, target, recorder, |_| ()).await?;
    println!(
        "{}",
        json!({
            "event": "herald_native_loaded",
            "checkpointBlock": standing.checkpoint_block,
            "restoredMs": restored_ms,
            "startupMs": started.elapsed().as_millis(),
            "decoded_events": decoded_events,
            "retained_rows": standing.fold.retained_rows(),
            "invariant_violations": standing.fold.invariant_violations,
        })
    );
    review_freeze::evict_frozen(&history, registry, &mut standing.fold)?;
    Ok(Loaded { standing, store, history })
}

impl Standing {
    async fn resume_stopped(&mut self, rpc: &Rpc, ingestion: &Ingestion<'_>, recorder: Option<Recorder<'_>>) -> Result<(), String> {
        let stopped: Vec<(u32, u64)> = self.fold.stops().iter().map(|(game, stop)| (*game, stop.block)).collect();
        for (game, block) in stopped {
            self.resume_game(rpc, ingestion, recorder, game, block).await?;
        }
        Ok(())
    }

    async fn resume_game(&mut self, rpc: &Rpc, ingestion: &Ingestion<'_>, recorder: Option<Recorder<'_>>, game: u32, stopped_at: u64) -> Result<(), String> {
        let confirmed = self.confirmed_block.unwrap_or(0);
        let mut fold = self.fold.clone();
        fold.resume_only(game);
        let mut from = stopped_at;
        while from <= confirmed && fold.follows(Some(game)) {
            let to = (from + REPLAY_WINDOW_BLOCKS - 1).min(confirmed);
            let window = match ingestion.read_window(rpc, from, to).await {
                Ok(window) => window,
                Err(ReplayError::Read(error)) => return Err(error),
                Err(ReplayError::Rejected(rejected)) => return Err(rejected.reason),
            };
            let mut closing = DayClosing::new(opening_timestamp(rpc, &fold, ingestion.registry, from).await?);
            ingestion.apply_window(&mut fold, &window, &mut closing).map_err(|rejected| rejected.reason)?;
            if let Some(Recorder { history, .. }) = recorder {
                history.record_window(ingestion.registry, &window, &closing).await?;
            }
            from = window.through_block + 1;
        }
        println!("{}", json!({ "event": "herald_game_resumed", "gameId": game.to_string(), "fromBlock": stopped_at, "throughBlock": from - 1, "stopped": !fold.follows(Some(game)) }));
        fold.resume_all();
        self.fold = fold;
        Ok(())
    }

    async fn catch_up(
        &mut self,
        rpc: &Rpc,
        ingestion: &Ingestion<'_>,
        target: u64,
        recorder: Option<Recorder<'_>>,
        mut changed: impl FnMut(Vec<BlockChanges>),
    ) -> Result<usize, String> {
        let registry = ingestion.registry;
        let mut decoded_events = 0usize;
        let mut from = self.confirmed_block.map_or(0, |block| block + 1);
        while from <= target {
            let to = (from + REPLAY_WINDOW_BLOCKS - 1).min(target);
            let window = match ingestion.read_window(rpc, from, to).await {
                Ok(window) => window,
                Err(ReplayError::Read(error)) => return Err(error),
                Err(ReplayError::Rejected(rejected)) => {
                    self.halted = Some(reject(rejected));
                    break;
                }
            };
            let mut closing = DayClosing::new(opening_timestamp(rpc, &self.fold, registry, from).await?);
            let mut applied = self.fold.clone();
            let changes = match ingestion.apply_window(&mut applied, &window, &mut closing) {
                Ok(changes) => changes,
                Err(rejected) => {
                    self.halted = Some(reject(rejected));
                    break;
                }
            };
            if let Some(Recorder { history, .. }) = recorder {
                history.record_window(registry, &window, &closing).await?;
            }
            changed(changes);
            self.fold = applied;
            decoded_events += window.decoded_events;
            if let Some(Recorder { store, history }) = recorder {
                let checkpoint = Arc::new(self.fold.checkpoint_json(registry));
                store.save(&history.chain, &registry.world.hex(), window.through_block, checkpoint).await?;
                self.checkpoint_block = Some(window.through_block);
            }
            self.confirmed_block = Some(window.through_block);
            from = window.through_block + 1;
        }
        Ok(decoded_events)
    }

    async fn reach(&mut self, rpc: &Rpc, ingestion: &Ingestion<'_>, block: u64) -> Result<Vec<BlockChanges>, String> {
        let mut changes = Vec::new();
        self.catch_up(rpc, ingestion, block, None, |window| changes.extend(window)).await?;
        match self.confirmed_block == Some(block) {
            true => Ok(changes),
            false => Err(format!("this Herald stands at block {:?}, the one before at {block}", self.confirmed_block)),
        }
    }

    fn world(&self, clock: i64, confirmed_timestamp: Option<i64>) -> World {
        World {
            overlay: Overlay::new(&self.fold),
            fold: self.fold.clone(),
            confirmed_block: self.confirmed_block.unwrap_or(0),
            confirmed_timestamp,
            clock,
            halted: self.halted.clone(),
            undecodable_events: u64::from(self.halted.is_some()),
        }
    }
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
    let turn = Turn::wait(config.handover_directory.clone()).await?;
    let seat = Seat::take(&turn).await?;
    let Loaded { mut standing, store, history } = load_world(&config, &registry, &definitions, &seat).await?;
    let (alone, before) = match seat {
        Seat::Alone(alone) => (Some(alone), None),
        Seat::After(before) => (None, Some(before)),
    };
    let world = standing.world(before.as_ref().map_or(0, |before| before.meeting.clock), None);
    let (shared, ring_requests) = Shared::new(registry, definitions, history, manifest, schemas, world.clone(), config.trusted_proxy);
    let shared = Arc::new(shared);
    let reading_rings = tokio::spawn(live::read_rings(shared.clone(), Arc::new(Rpc::new(&config.rpc_url)), ring_requests));
    let (world, taken) = match before {
        Some(before) => {
            let (world, serving) = take_over(before, &mut standing, &shared, &config).await?;
            (world, Some(serving))
        }
        None => (world, None),
    };
    let checkpoints = Arc::new(Mutex::new(Checkpoints::new(store, standing.checkpoint_block.unwrap_or(0))));
    drop(standing);
    let follower = Follower {
        world: parking_lot::Mutex::new(world),
        pending: Default::default(),
        shared: shared.clone(),
        rpc: Rpc::new(&config.rpc_url),
        checkpoints: checkpoints.clone(),
        window_timestamp: Default::default(),
    };
    let (ready, subscribed) = oneshot::channel();
    let (successors, met) = mpsc::channel(1);
    let follow = follower.follow(websocket_url(&config.rpc_url), ready, met);
    let (serving, mut following) = match taken {
        Some(serving) => (serving, tokio::spawn(follow)),
        None => {
            let mut following = tokio::spawn(follow);
            tokio::select! {
                _ = subscribed => {}
                ended = &mut following => return Err(failure(ended)),
            }
            (Serving::open(config.port, &shared)?, following)
        }
    };
    let mut meeting = tokio::spawn(handover::meet_successors(turn, alone, shared.clone(), successors));
    println!(
        "{}",
        json!({ "event": "herald_ready", "chain": shared.chain, "confirmedBlock": shared.head().world.confirmed_block, "port": config.port })
    );
    let outcome = tokio::select! {
        _ = shutdown_signal() => Ok(()),
        ended = &mut following => match ended {
            Ok(Ended::HandedOver) => {
                serving.leave(&shared).await;
                return Ok(());
            }
            ended => Err(failure(ended)),
        },
        met = &mut meeting => Err(met.map_err(|error| error.to_string())?.err().unwrap_or_default()),
    };
    following.abort();
    meeting.abort();
    serving.stop();
    reading_rings.abort();
    checkpoints.lock().await.save_now(&shared).await?;
    outcome
}

fn failure(ended: Result<Ended, tokio::task::JoinError>) -> String {
    match ended {
        Ok(Ended::Failed(error)) => error,
        Ok(Ended::HandedOver) => "handed over before it was serving".into(),
        Err(error) => error.to_string(),
    }
}

async fn take_over(mut before: Predecessor, standing: &mut Standing, shared: &Arc<Shared>, config: &Config) -> Result<(World, Serving), String> {
    let preparing = Instant::now();
    shared.prepare(std::mem::take(&mut before.meeting))?;
    let prepared_ms = preparing.elapsed().as_millis();
    let handed = before.hand_over().await?;
    let started = Instant::now();
    let limit = tokio::spawn(async {
        tokio::time::sleep(TAKE_OVER_LIMIT).await;
        eprintln!("{}", json!({ "event": "herald_fatal", "error": "the handover took too long" }));
        std::process::exit(1);
    });
    let ingestion = Ingestion { registry: &shared.registry, definitions: &shared.definitions };
    let changes = standing.reach(&Rpc::new(&config.rpc_url), &ingestion, handed.confirmed_block).await?;
    let reached_ms = started.elapsed().as_millis();
    let world = standing.world(handed.clock, handed.confirmed_timestamp);
    shared.take_over(&world, changes, handed)?;
    let serving = Serving::open(config.port, shared)?;
    before.release().await?;
    limit.abort();
    println!("{}", json!({ "event": "herald_took_over", "preparedMs": prepared_ms, "reachedMs": reached_ms, "durationMs": started.elapsed().as_millis() }));
    Ok((world, serving))
}
