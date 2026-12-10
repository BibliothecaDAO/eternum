use futures_util::{FutureExt, SinkExt, StreamExt};
use parking_lot::RwLock;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{Mutex, oneshot, watch};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::Message;

use crate::checkpoint::CheckpointStore;
use crate::directory::{DirectoryCache, DirectoryInput, RowCache};
use crate::ingest::{Ingestion, REPLAY_WINDOW_BLOCKS, ReplayError};
use crate::rpc::Rpc;
use crate::rules::ReleaseDefinitions;
use crate::schema::Registry;
use crate::world::{Halt, World};

const CHECKPOINT_EVERY_BLOCKS: u64 = 100;
const RECONNECT: Duration = Duration::from_millis(200);

pub struct Shared {
    pub registry: Registry,
    pub definitions: ReleaseDefinitions,
    pub world: RwLock<World>,
    pub chain: String,
    pub manifest: String,
    pub schemas: HashMap<String, String>,
    pub directory: parking_lot::Mutex<DirectoryCache>,
    pub directory_rows: RowCache,
    pub heads: watch::Sender<u64>,
}

impl Shared {
    pub fn directory_input<'w>(&'w self, world: &'w World) -> DirectoryInput<'w> {
        DirectoryInput { rows: &self.directory_rows, fold: &world.fold, registry: &self.registry, chain: &self.chain, confirmed_block: world.confirmed_block, timestamp: world.clock }
    }
}

pub struct Checkpoints {
    store: CheckpointStore,
    last_block: u64,
    in_flight: Option<JoinHandle<Result<(), String>>>,
}

#[derive(Deserialize)]
struct Head {
    block_number: u64,
    timestamp: u64,
}

impl Checkpoints {
    pub fn new(store: CheckpointStore, last_block: u64) -> Checkpoints {
        Checkpoints {
            store,
            last_block,
            in_flight: None,
        }
    }

    async fn settle(&mut self) -> Result<(), String> {
        match self.in_flight.take() {
            Some(write) => write.await.map_err(|error| error.to_string())?,
            None => Ok(()),
        }
    }

    fn save_if_due(&mut self, shared: &Arc<Shared>) -> Result<(), String> {
        if self
            .in_flight
            .as_ref()
            .is_some_and(|write| !write.is_finished())
        {
            return Ok(());
        }
        if let Some(write) = self.in_flight.take() {
            write
                .now_or_never()
                .expect("finished write")
                .map_err(|error| error.to_string())??;
        }
        let block = shared.world.read().confirmed_block;
        if block - self.last_block < CHECKPOINT_EVERY_BLOCKS {
            return Ok(());
        }
        self.last_block = block;
        let shared = shared.clone();
        let store = self.store.clone();
        self.in_flight = Some(tokio::spawn(async move {
            let started = std::time::Instant::now();
            let json = shared.world.read().fold.checkpoint_json(&shared.registry);
            store
                .save(&shared.chain, &shared.registry.world.hex(), block, json)
                .await?;
            println!(
                "{}",
                json!({ "confirmedBlock": block, "durationMs": started.elapsed().as_millis(), "event": "herald_checkpoint_saved" })
            );
            Ok(())
        }));
        Ok(())
    }

    pub async fn save_now(&mut self, shared: &Shared) -> Result<(), String> {
        self.settle().await?;
        let (block, json) = {
            let world = shared.world.read();
            (
                world.confirmed_block,
                world.fold.checkpoint_json(&shared.registry),
            )
        };
        self.store
            .save(&shared.chain, &shared.registry.world.hex(), block, json)
            .await?;
        self.last_block = block;
        Ok(())
    }
}

pub struct Follower {
    pub shared: Arc<Shared>,
    pub rpc: Rpc,
    pub checkpoints: Arc<Mutex<Checkpoints>>,
}

impl Follower {
    async fn reconcile(&self, head: Head) -> Result<(), String> {
        if self.shared.world.read().halted.is_some() {
            return Ok(());
        }
        let ingestion = Ingestion {
            registry: &self.shared.registry,
            definitions: &self.shared.definitions,
        };
        loop {
            let confirmed = self.shared.world.read().confirmed_block;
            if confirmed >= head.block_number {
                break;
            }
            let to = (confirmed + REPLAY_WINDOW_BLOCKS).min(head.block_number);
            let window = match ingestion.read_window(&self.rpc, confirmed + 1, to).await {
                Ok(window) => window,
                Err(ReplayError::Read(error)) => return Err(error),
                Err(ReplayError::Rejected(rejected)) => {
                    self.halt(rejected.block, rejected.transaction_hash, rejected.reason);
                    return Ok(());
                }
            };
            let mut world = self.shared.world.write();
            match ingestion.apply_window(&mut world.fold, &window) {
                Ok(()) => world.confirmed_block = window.through_block,
                Err(rejected) => {
                    world.confirmed_block = rejected.block - 1;
                    drop(world);
                    self.halt(rejected.block, rejected.transaction_hash, rejected.reason);
                    return Ok(());
                }
            }
        }
        {
            let mut world = self.shared.world.write();
            world.clock = world.clock.max(head.timestamp as i64);
        }
        self.shared.heads.send_replace(head.block_number);
        self.checkpoints.lock().await.save_if_due(&self.shared)
    }

    fn halt(&self, block: u64, transaction_hash: String, error: String) {
        eprintln!(
            "{}",
            json!({ "event": "herald_native_receipt_rejected", "block": block, "transactionHash": transaction_hash, "error": error, "confirmed": true, "foldHalted": true })
        );
        let mut world = self.shared.world.write();
        world.undecodable_events += 1;
        world.halted = Some(Halt {
            block,
            transaction_hash,
            error,
        });
    }

    async fn reconcile_current(&self) -> Result<(), String> {
        let number = self.rpc.block_number().await?;
        let header = self.rpc.header(number).await?;
        self.reconcile(Head {
            block_number: header.block_number,
            timestamp: header.timestamp,
        })
        .await
    }

    pub async fn follow(self, ws_url: String, ready: oneshot::Sender<()>) -> Result<(), String> {
        let mut ready = Some(ready);
        loop {
            let Ok((socket, _)) = tokio_tungstenite::connect_async(ws_url.as_str()).await else {
                tokio::time::sleep(RECONNECT).await;
                continue;
            };
            let (mut sink, mut stream) = socket.split();
            let subscribe = json!({ "id": 1, "jsonrpc": "2.0", "method": "starknet_subscribeNewHeads", "params": {} });
            if sink
                .send(Message::text(subscribe.to_string()))
                .await
                .is_err()
            {
                tokio::time::sleep(RECONNECT).await;
                continue;
            }
            let mut pending: Vec<Head> = Vec::new();
            let mut subscribed = false;
            while let Some(Ok(message)) = stream.next().await {
                let Message::Text(text) = message else {
                    continue;
                };
                let payload: Value =
                    serde_json::from_str(&text).map_err(|error| error.to_string())?;
                if payload.get("id").is_some() {
                    if let Some(error) = payload.get("error") {
                        return Err(format!(
                            "Madara subscription {} failed: {error}",
                            payload["id"]
                        ));
                    }
                    if !payload["result"].is_string() {
                        return Err(format!(
                            "Madara subscription {} returned no id",
                            payload["id"]
                        ));
                    }
                    subscribed = true;
                    self.reconcile_current().await?;
                    if let Some(ready) = ready.take() {
                        let _ = ready.send(());
                    }
                    for head in pending.drain(..) {
                        self.accept_head(head).await?;
                    }
                    continue;
                }
                if payload["method"] != "starknet_subscriptionNewHeads" {
                    return Err(format!(
                        "Unexpected Madara notification {}",
                        payload["method"]
                    ));
                }
                let head: Head = serde_json::from_value(payload["params"]["result"].clone())
                    .map_err(|error| format!("Madara sent a head without a result: {error}"))?;
                if subscribed {
                    self.accept_head(head).await?;
                } else {
                    pending.push(head);
                }
            }
            tokio::time::sleep(RECONNECT).await;
        }
    }

    async fn accept_head(&self, head: Head) -> Result<(), String> {
        if head.block_number <= self.shared.world.read().confirmed_block {
            return Ok(());
        }
        self.reconcile(head).await
    }
}
