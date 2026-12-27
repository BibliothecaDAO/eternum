use futures_util::{FutureExt, SinkExt, StreamExt, stream};
use arc_swap::ArcSwap;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::IpAddr;
use std::convert::Infallible;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::{Mutex, Semaphore, mpsc, oneshot, watch};
use tokio::task::{JoinError, JoinHandle, JoinSet};
use tokio_tungstenite::tungstenite::Message;

use crate::checkpoint::CheckpointStore;
use crate::frontier::{DayClosing, opening_timestamp};
use crate::history::History;
use crate::review_freeze;
use crate::places::{Place, Places};
use crate::query::Queries;
use crate::directory::{DirectoryCache, DirectoryInput, RowCache};
use crate::felt::Felt;
use crate::fold::{Change, Fold, Row};
use crate::outcome::{Outcome, read_outcomes};
use crate::overlay::{Confirmed, Ledger, Publication, Routes};
use crate::handover::{Handed, Meeting, Successor};
use crate::home_ring::{HomeRing, RingDay, RingRequests, ring_call, ring_rows};
use crate::ingest::{BlockChanges, Ingestion, ReplayError, Window};
use crate::stream::{Acting, Captured, DelRow, Diff, Hub, Outgoing, SetRow};
use crate::subscription::{Selection, View};
use crate::roster::{RosterMember, build_aspect_roster};
use crate::rpc::Rpc;
use crate::rules::ReleaseDefinitions;
use crate::schema::Registry;
use crate::watch::{DiffLatency, HeadPhases, Phase};
use crate::world::{Halt, World};

const CHECKPOINT_EVERY_BLOCKS: u64 = 100;
const SNAPSHOT_WORKERS: usize = 8;
const HOME_RING_READERS: usize = 8;
const HOME_RING_WAIT: Duration = Duration::from_secs(2);
const RECONNECT: Duration = Duration::from_millis(200);
const DATABASE_RETRY: Duration = Duration::from_secs(1);
const CHAIN_CLOCK: Duration = Duration::from_millis(500);

pub struct Shared {
    pub registry: Registry,
    pub definitions: ReleaseDefinitions,
    head: ArcSwap<Head>,
    pub chain: String,
    pub manifest: String,
    pub schemas: HashMap<String, String>,
    pub heads: watch::Sender<u64>,
    pub hub: parking_lot::Mutex<Hub>,
    pub history: History,
    pub queries: Queries,
    pub places: Places,
    ring: HomeRing,
    snapshot_workers: Arc<Semaphore>,
    pub latency: DiffLatency,
    database_failure: parking_lot::Mutex<Option<String>>,
    pub duty: watch::Sender<Duty>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Duty {
    Streaming,
    HandingOver,
    HandedOver,
}

pub const REPLACED: &str = "herald_replaced";

type Roster = Arc<Option<Vec<RosterMember>>>;
type Rosters = parking_lot::Mutex<HashMap<(u32, i64), Arc<OnceLock<Result<Roster, String>>>>>;

pub struct Head {
    pub world: World,
    pub preconfirmed: World,
    pub directory: Arc<DirectoryCache>,
    directory_rows: Arc<RowCache>,
    rosters: Arc<Rosters>,
}

impl Head {
    fn new(world: World) -> Head {
        Head { preconfirmed: world.preconfirmed(), world, directory: Default::default(), directory_rows: Default::default(), rosters: Default::default() }
    }

    fn after(&self, world: World) -> Head {
        let same_rows = self.world.fold.shares_rows(&world.fold);
        let same_directory = same_rows && self.world.confirmed_block == world.confirmed_block && self.world.clock == world.clock;
        Head {
            preconfirmed: world.preconfirmed(),
            directory: if same_directory { self.directory.clone() } else { Default::default() },
            directory_rows: if same_rows { self.directory_rows.clone() } else { Default::default() },
            rosters: if same_rows { self.rosters.clone() } else { Default::default() },
            world,
        }
    }

    pub fn roster(&self, registry: &Registry, game: u32, aspect: i64) -> Result<Roster, String> {
        let built = self.rosters.lock().entry((game, aspect)).or_default().clone();
        let roster = built.get_or_init(|| build_aspect_roster(&self.world.fold, registry, game, aspect).map(Arc::new)).clone();
        if !matches!(&roster, Ok(members) if members.is_some()) {
            self.rosters.lock().remove(&(game, aspect));
        }
        roster
    }

    pub fn directory_input<'h>(&'h self, shared: &'h Shared) -> DirectoryInput<'h> {
        let world = &self.world;
        DirectoryInput {
            rows: &self.directory_rows,
            fold: &world.fold,
            registry: &shared.registry,
            chain: &shared.chain,
            confirmed_block: world.confirmed_block,
            timestamp: world.clock,
        }
    }
}

impl Shared {
    pub fn database_failure(&self) -> Option<String> {
        self.database_failure.lock().clone()
    }

    pub async fn recover_store(&self, error: String, retried: &mut bool) -> Result<(), String> {
        if self.history.reachable().await {
            return if std::mem::replace(retried, true) { Err(error) } else { Ok(()) };
        }
        eprintln!("{}", json!({ "event": "herald_database_unreachable", "error": error }));
        *self.database_failure.lock() = Some(error);
        while !self.history.reachable().await {
            tokio::time::sleep(DATABASE_RETRY).await;
        }
        *self.database_failure.lock() = None;
        println!("{}", json!({ "event": "herald_database_reachable" }));
        *retried = false;
        Ok(())
    }

    pub fn new(registry: Registry, definitions: ReleaseDefinitions, history: History, manifest: String, schemas: HashMap<String, String>, world: World, trusted_proxy: Option<IpAddr>) -> (Shared, RingRequests) {
        let chain = history.chain.clone();
        let (ring, requests) = HomeRing::new();
        let shared = Shared { registry, definitions, head: ArcSwap::from_pointee(Head::new(world)), chain, manifest, schemas, heads: watch::channel(0).0, hub: Default::default(), history, queries: Queries::new(trusted_proxy), places: Places::default(), ring, snapshot_workers: Arc::new(Semaphore::new(SNAPSHOT_WORKERS)), latency: DiffLatency::default(), database_failure: Default::default(), duty: watch::channel(Duty::Streaming).0 };
        (shared, requests)
    }

    fn view<'a>(&'a self, head: &'a Head) -> View<'a> {
        View { head, registry: &self.registry, ring: &self.ring }
    }

    pub async fn streaming_hub(&self) -> Result<parking_lot::MutexGuard<'_, Hub>, String> {
        let mut duty = self.duty.subscribe();
        loop {
            let settled = *duty.wait_for(|duty| *duty != Duty::HandingOver).await.map_err(|error| error.to_string())?;
            if settled == Duty::HandedOver {
                return Err(REPLACED.into());
            }
            let hub = self.hub.lock();
            if *self.duty.borrow() == Duty::Streaming {
                return Ok(hub);
            }
        }
    }

    pub fn streams(&self) -> bool {
        *self.duty.borrow() == Duty::Streaming
    }

    pub async fn handed_over(&self) {
        let _ = self.duty.subscribe().wait_for(|duty| *duty == Duty::HandedOver).await;
    }

    pub fn meeting(&self) -> Meeting {
        let hub = self.hub.lock();
        let head = self.head();
        Meeting { confirmed_block: head.world.confirmed_block, clock: head.world.clock, rings: self.ring.hand_over(), streams: hub.selections() }
    }

    pub fn prepare(&self, meeting: Meeting) -> Result<(), String> {
        self.ring.adopt(&self.registry, meeting.rings)?;
        let head = self.head();
        self.hub.lock().prepare(meeting.streams, &self.view(&head));
        Ok(())
    }

    pub fn take_over(&self, world: &World, changes: Vec<BlockChanges>, handed: Handed) -> Result<(), String> {
        self.ring.adopt(&self.registry, handed.rings)?;
        let mut hub = self.hub.lock();
        self.publish(world);
        for (block, changes) in rows_in_their_last_block(changes, |model| self.registry.model(model).is_none()) {
            self.broadcast(&mut hub, changes, Some(block), false, None, None)?;
        }
        self.publish_heads(&mut hub, world.confirmed_block, world.clock, false);
        let (streams, messages) = (handed.streams.len(), handed.replay.len());
        let head = self.head();
        let adopted = hub.adopt(handed.streams, handed.replay, &self.view(&head));
        println!("{}", json!({ "event": "herald_streams_adopted", "streams": streams, "adopted": adopted.streams, "rebuilt": adopted.rebuilt, "messages": messages }));
        Ok(())
    }

    async fn read_ring(&self, rpc: &Rpc, day: RingDay, timestamp: i64) {
        let block = self.head().world.confirmed_block;
        let read = rpc
            .request::<Vec<String>>("starknet_call", ring_call(&self.registry, day, timestamp, block))
            .await
            .and_then(|felts| felts.iter().map(|felt| Felt::parse(felt).ok_or_else(|| format!("Invalid felt {felt}"))).collect::<Result<Vec<_>, _>>())
            .and_then(|felts| ring_rows(&self.registry, day.game, &felts).map(|rows| (felts, rows)));
        let (felts, rows) = match read {
            Ok(read) => read,
            Err(error) => return self.ring.fail(day, timestamp, &error),
        };
        let Ok(mut hub) = self.streaming_hub().await else { return };
        self.ring.accept(day, felts, rows.clone());
        let head = self.head();
        let diff = Diff { block: Some(head.world.confirmed_block), preconfirmed: false, transaction_hash: None, set: rows, del: Vec::new() };
        let published = head
            .world
            .fold
            .expedition_rules(day.game)
            .and_then(|rules| hub.publish_diff(day.game, diff, &[], rules.map(|rules| rules.spacing), &self.view(&head), None));
        if let Err(error) = published {
            eprintln!("{}", json!({ "event": "herald_home_ring_failed", "gameId": day.game.to_string(), "regionId": day.region, "error": error }));
        }
    }

    pub fn head(&self) -> Arc<Head> {
        self.head.load_full()
    }

    pub fn publish(&self, world: &World) {
        let head = self.head.load().after(world.clone());
        self.head.store(Arc::new(head));
    }

    pub async fn hello(&self, selection: &Selection) -> Result<String, String> {
        let hub = self.streaming_hub().await?;
        let world = &self.head().world;
        world.refuse_finalized(&self.registry, selection.game)?;
        let (epoch, seq) = hub.position(selection);
        Ok(json!({
            "confirmed_block": world.confirmed_block,
            "confirmed_timestamp": world.confirmed_timestamp,
            "epoch": epoch,
            "preconfirmed_block": world.overlay.block,
            "seq": seq,
            "type": "hello",
        })
        .to_string())
    }

    pub async fn resume(self: &Arc<Self>, selection: &Selection, epoch: &str, seq: u64, place: &Arc<Place>, sender: mpsc::Sender<Outgoing>) -> Result<u64, String> {
        let resumed = self.streaming_hub().await?.resume(selection, epoch, seq, &sender);
        if let Some(session) = resumed {
            return Ok(session);
        }
        let (capturing, captured) = self.capture(selection.clone(), place).await?;
        let mut hub = self.streaming_hub().await?;
        let head = self.head();
        hub.attach(capturing.ticket, selection, captured, sender, &self.view(&head))
    }

    async fn home_ring_read(&self, selection: &Selection) -> Result<(), String> {
        let head = self.head();
        let scope = self.view(&head).scope(selection.game, selection.actor.as_deref(), selection.visit.as_deref())?;
        let read = self.ring.until_read(selection.game, &scope);
        tokio::time::timeout(HOME_RING_WAIT, read).await.unwrap_or(Ok(()))
    }

    async fn capture(self: &Arc<Self>, selection: Selection, place: &Arc<Place>) -> Result<(Capturing, Captured), String> {
        self.home_ring_read(&selection).await?;
        let turn = place.snapshot_turn().await?;
        let worker = self.snapshot_workers.clone().acquire_owned().await.map_err(|error| error.to_string())?;
        let shared = self.clone();
        tokio::task::spawn_blocking(move || {
            let _held_until_built = (turn, worker);
            let (ticket, head) = {
                let mut hub = shared.hub.lock();
                (hub.begin_capture(&selection), shared.head())
            };
            let capturing = Capturing { shared: shared.clone(), game: selection.game, ticket };
            let captured = Captured::new(&selection, &shared.view(&head))?;
            Ok((capturing, captured))
        })
        .await
        .map_err(|error| error.to_string())?
    }

    pub async fn select_actor(&self, session: u64, actor: Option<String>, visit: Option<String>) -> Result<(), String> {
        let mut hub = self.streaming_hub().await?;
        let head = self.head();
        hub.select_actor(session, actor, visit, &self.view(&head))
    }

    pub fn broadcast(&self, hub: &mut Hub, changes: Vec<Change>, block: Option<u64>, preconfirmed: bool, hash: Option<&str>, acting: Option<&Acting>) -> Result<(), String> {
        let streamed = hub.streamed_games();
        if streamed.is_empty() || changes.is_empty() {
            return Ok(());
        }
        let head = self.head();
        let view = self.view(&head);
        for (game, (set, del, previous)) in group_by_game(changes, &streamed) {
            let diff = Diff { block, preconfirmed, transaction_hash: hash.map(str::to_string), set, del };
            let published = head.world.fold.expedition_rules(game).and_then(|rules| hub.publish_diff(game, diff, &previous, rules.map(|rules| rules.spacing), &view, acting));
            if let Err(error) = published {
                hub.end_game(game, &error);
            }
        }
        Ok(())
    }

    pub fn publish_statuses(&self, hub: &mut Hub, publications: Vec<Publication>) {
        let head = self.head();
        let view = self.view(&head);
        for Publication { hash, scopes, status } in publications {
            let mut message = json!({ "block": status.block, "hash": hash, "status": status.status });
            if let Some(reason) = status.revert_reason {
                message["revert_reason"] = json!(reason);
            }
            if let Some(class) = status.status_class {
                message["status_class"] = json!(class);
            }
            let mut games: Vec<u32> = Vec::new();
            for (game, _) in &scopes {
                if !games.contains(game) {
                    games.push(*game);
                }
            }
            for game in games {
                let actors: Vec<&str> = scopes.iter().filter(|(scoped, _)| *scoped == game).map(|(_, actor)| actor.as_str()).collect();
                hub.publish_tx(game, message.clone(), &actors, &view);
            }
        }
    }

    fn publish_outcomes(&self, hub: &mut Hub, outcomes: Vec<Outcome>) {
        let head = self.head();
        let view = self.view(&head);
        for outcome in outcomes {
            let mut games: Vec<u32> = outcome.scopes.iter().map(|(game, _)| *game).collect();
            games.dedup();
            for game in games {
                let actors: Vec<&str> = outcome.scopes.iter().filter(|(scoped, _)| *scoped == game).map(|(_, actor)| actor.as_str()).collect();
                hub.publish_tx(game, outcome.message.clone(), &actors, &view);
            }
        }
    }

    fn publish_heads(&self, hub: &mut Hub, block: u64, timestamp: i64, preconfirmed: bool) {
        let head = self.head();
        let view = self.view(&head);
        for game in hub.streamed_games() {
            hub.publish_head(game, block, timestamp, preconfirmed, &view);
        }
        self.ring.retry(&hub.streamed_games());
    }
}

struct Capturing {
    shared: Arc<Shared>,
    game: u32,
    ticket: u64,
}

impl Drop for Capturing {
    fn drop(&mut self) {
        self.shared.hub.lock().end_capture(self.game, self.ticket);
    }
}

pub async fn read_rings(shared: Arc<Shared>, rpc: Rpc, mut requests: RingRequests) {
    stream::poll_fn(|context| requests.poll_recv(context))
        .for_each_concurrent(HOME_RING_READERS, |(day, timestamp)| shared.read_ring(&rpc, day, timestamp))
        .await;
}

pub fn collapse(changes: Vec<Change>) -> Vec<Change> {
    let mut order: Vec<(Arc<str>, Arc<str>)> = Vec::new();
    let mut latest: HashMap<(Arc<str>, Arc<str>), Change> = HashMap::new();
    for change in changes {
        let identity = (change.model.clone(), change.entity.clone());
        match latest.get_mut(&identity) {
            Some(first) => {
                let previous = first.previous.take().or(change.previous.clone());
                *first = Change { previous, ..change };
            }
            None => {
                order.push(identity.clone());
                latest.insert(identity, change);
            }
        }
    }
    order.into_iter().filter_map(|identity| latest.remove(&identity)).collect()
}

fn rows_in_their_last_block(blocks: Vec<BlockChanges>, is_event: impl Fn(&str) -> bool) -> Vec<BlockChanges> {
    let identity = |change: &Change| (change.model.clone(), change.entity.clone());
    let mut blocks: Vec<BlockChanges> = blocks.into_iter().map(|(block, changes)| (block, collapse(changes))).collect();
    let mut written: HashMap<(Arc<str>, Arc<str>), (u64, Option<Arc<Row>>)> = HashMap::new();
    for (block, changes) in &blocks {
        for change in changes.iter().filter(|change| !is_event(&change.model)) {
            written.entry(identity(change)).and_modify(|(last, _)| *last = *block).or_insert((*block, change.previous.clone()));
        }
    }
    for (block, changes) in &mut blocks {
        changes.retain_mut(|change| match written.get(&identity(change)) {
            Some((last, previous)) => {
                change.previous = previous.clone();
                last == block
            }
            None => true,
        });
    }
    blocks
}

type GameChanges = (Vec<SetRow>, Vec<DelRow>, Vec<SetRow>);

fn group_by_game(changes: Vec<Change>, streamed: &[u32]) -> Vec<(u32, GameChanges)> {
    let mut order: Vec<u32> = Vec::new();
    let mut grouped: HashMap<u32, GameChanges> = HashMap::new();
    for change in changes {
        let games: Vec<u32> = match change.game {
            Some(game) if streamed.contains(&game) => vec![game],
            Some(_) => continue,
            None => streamed.to_vec(),
        };
        let set = change.row.map(|row| SetRow::new(change.model.clone(), row));
        let previous = change.previous.map(|row| SetRow::new(change.model.clone(), row));
        for game in games {
            let entry = grouped.entry(game).or_insert_with(|| {
                order.push(game);
                Default::default()
            });
            match &set {
                Some(row) => entry.0.push(row.clone()),
                None => entry.1.push(DelRow { model: change.model.clone(), key: change.entity.clone() }),
            }
            if let Some(row) = &previous {
                entry.2.push(row.clone());
            }
        }
    }
    order.into_iter().map(|game| (game, grouped.remove(&game).expect("grouped game"))).collect()
}

const SUBSCRIPTIONS: usize = 3;

fn subscriptions() -> [(u64, &'static str, Value); SUBSCRIPTIONS] {
    let preconfirmed = json!({ "finality_status": ["PRE_CONFIRMED"] });
    [
        (1, "starknet_subscribeNewHeads", json!({})),
        (3, "starknet_subscribeNewTransactionReceipts", preconfirmed.clone()),
        (4, "starknet_subscribeNewTransactions", preconfirmed),
    ]
}

fn acknowledgement(payload: &Value) -> Result<u64, String> {
    let id = payload["id"].as_u64().unwrap_or_default();
    if let Some(error) = payload.get("error") {
        return Err(format!("Madara subscription {id} failed: {error}"));
    }
    if !payload["result"].is_string() {
        return Err(format!("Madara subscription {id} returned no id"));
    }
    Ok(id)
}

pub struct Checkpoints {
    store: CheckpointStore,
    last_block: u64,
    in_flight: Option<JoinHandle<Result<(), String>>>,
}

#[derive(Deserialize)]
struct ChainHead {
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
        let head = shared.head();
        let block = head.world.confirmed_block;
        if block - self.last_block < CHECKPOINT_EVERY_BLOCKS {
            return Ok(());
        }
        self.last_block = block;
        let shared = shared.clone();
        let store = self.store.clone();
        self.in_flight = Some(tokio::spawn(async move {
            let started = std::time::Instant::now();
            let registry = shared.clone();
            let json = tokio::task::spawn_blocking(move || head.world.fold.checkpoint_json(&registry.registry))
                .await
                .map_err(|error| error.to_string())?;
            let json = Arc::new(json);
            let mut retried = false;
            while let Err(error) = store.save(&shared.chain, &shared.registry.world.hex(), block, json.clone()).await {
                shared.recover_store(error, &mut retried).await?;
            }
            println!(
                "{}",
                json!({ "confirmedBlock": block, "durationMs": started.elapsed().as_millis(), "event": "herald_checkpoint_saved" })
            );
            Ok(())
        }));
        Ok(())
    }

    fn stop(&mut self) {
        if let Some(write) = self.in_flight.take() {
            write.abort();
        }
    }

    pub async fn save_now(&mut self, shared: &Shared) -> Result<(), String> {
        self.stop();
        let head = shared.head();
        let (block, json) = (head.world.confirmed_block, head.world.fold.checkpoint_json(&shared.registry));
        self.store
            .save(&shared.chain, &shared.registry.world.hex(), block, Arc::new(json))
            .await?;
        self.last_block = block;
        Ok(())
    }
}

#[derive(Default)]
pub struct Pending {
    pub ledger: Ledger,
    pub routes: Routes,
    pub confirmed: Confirmed,
}

type Applied = (Fold, Vec<BlockChanges>);

enum HeadWork {
    Current,
    Head(ChainHead),
}

fn newest_waiting(mut work: HeadWork, queued: &mut mpsc::UnboundedReceiver<HeadWork>) -> HeadWork {
    while let Ok(next) = queued.try_recv() {
        if matches!(work, HeadWork::Head(_)) {
            work = next;
        }
    }
    work
}

fn reader_end(read: Result<Result<Infallible, Ended>, JoinError>) -> Ended {
    match read {
        Ok(Err(ended)) => ended,
        Err(error) => Ended::Failed(format!("The node reader stopped: {error}")),
    }
}

pub enum Ended {
    HandedOver,
    Failed(String),
}

impl From<String> for Ended {
    fn from(error: String) -> Ended {
        Ended::Failed(error)
    }
}

impl From<&str> for Ended {
    fn from(error: &str) -> Ended {
        Ended::Failed(error.into())
    }
}

pub struct Follower {
    pub world: parking_lot::Mutex<World>,
    pub pending: parking_lot::Mutex<Pending>,
    pub shared: Arc<Shared>,
    pub rpc: Rpc,
    pub checkpoints: Arc<Mutex<Checkpoints>>,
    pub window_timestamp: parking_lot::Mutex<Option<i64>>,
}

impl Follower {
    async fn reconcile(&self, head: ChainHead) -> Result<(), String> {
        if !self.accepts(&head) {
            return Ok(());
        }
        let phases = HeadPhases::start();
        let violations_before = self.world.lock().fold.invariant_violations;
        let mut published = false;
        let ingestion = Ingestion {
            registry: &self.shared.registry,
            definitions: &self.shared.definitions,
        };
        while let Some(window) = phases.wait(Phase::Fold, self.next_window(&ingestion, &head)).await? {
            let outcomes = phases.wait(Phase::Fold, self.window_outcomes(&window)).await?;
            let mut closing = DayClosing::new(phases.wait(Phase::Fold, self.opening_timestamp(&window)).await?);
            let Some((mut fold, changes)) = phases.time(Phase::Fold, || self.apply_window(&ingestion, &window, &mut closing)) else { continue };
            published |= changes.iter().any(|(_, block)| !block.is_empty());
            let history = &self.shared.history;
            let mut retried = false;
            while let Err(error) = phases.wait(Phase::Fold, history.record_window(&self.shared.registry, &window, &closing)).await {
                self.shared.recover_store(error, &mut retried).await?;
            }
            phases.time(Phase::Fold, || review_freeze::archive_finalized(&self.shared, &mut fold, window.through_block))?;
            phases.time(Phase::Publish, || self.commit_window(&window, (fold, changes), outcomes, head.timestamp))?;
        }
        if self.world.lock().halted.is_some() {
            return Ok(());
        }
        self.rebuild_overlay(&phases).await?;
        phases.time(Phase::Publish, || self.publish_confirmed_head(&head));
        let violations = self.world.lock().fold.invariant_violations - violations_before;
        if published || violations > 0 {
            self.shared.latency.record_head(&phases, violations);
        }
        self.shared.heads.send_replace(head.block_number);
        self.checkpoints.lock().await.save_if_due(&self.shared)
    }

    fn accepts(&self, head: &ChainHead) -> bool {
        let mut world = self.world.lock();
        if world.halted.is_some() || head.block_number < world.confirmed_block {
            return false;
        }
        if head.block_number == world.confirmed_block {
            world.confirmed_timestamp = Some(head.timestamp as i64);
        }
        true
    }

    async fn next_window(&self, ingestion: &Ingestion<'_>, head: &ChainHead) -> Result<Option<Window>, String> {
        let confirmed = {
            let world = self.world.lock();
            if world.halted.is_some() || world.confirmed_block >= head.block_number {
                return Ok(None);
            }
            world.confirmed_block
        };
        match ingestion.read_window(&self.rpc, confirmed + 1, head.block_number).await {
            Ok(window) => Ok(Some(window)),
            Err(ReplayError::Read(error)) => Err(error),
            Err(ReplayError::Rejected(rejected)) => {
                self.halt(rejected.block, rejected.transaction_hash, rejected.reason);
                Ok(None)
            }
        }
    }

    async fn window_outcomes(&self, window: &Window) -> Result<Vec<Outcome>, String> {
        if self.shared.hub.lock().streamed_games().is_empty() {
            return Ok(Vec::new());
        }
        read_outcomes(&self.rpc, self.shared.registry.world, &window.outlines).await
    }

    async fn opening_timestamp(&self, window: &Window) -> Result<i64, String> {
        if let Some(timestamp) = *self.window_timestamp.lock() {
            return Ok(timestamp);
        }
        let fold = self.world.lock().fold.clone();
        opening_timestamp(&self.rpc, &fold, &self.shared.registry, window.from).await
    }

    fn apply_window(&self, ingestion: &Ingestion<'_>, window: &Window, closing: &mut DayClosing) -> Option<Applied> {
        let mut fold = self.world.lock().fold.clone();
        match ingestion.apply_window(&mut fold, window, closing) {
            Ok(changes) => Some((fold, changes)),
            Err(rejected) => {
                self.halt(rejected.block, rejected.transaction_hash, rejected.reason);
                None
            }
        }
    }

    fn commit_window(&self, window: &Window, (fold, changes): Applied, outcomes: Vec<Outcome>, head_timestamp: u64) -> Result<(), String> {
        let mut world = self.world.lock();
        world.fold = fold;
        world.confirmed_block = window.through_block;
        world.confirmed_timestamp = Some(window.timestamp.unwrap_or(head_timestamp) as i64);
        *self.window_timestamp.lock() = world.confirmed_timestamp;
        let mut pending = self.pending.lock();
        let mut hub = self.shared.hub.lock();
        for hash in window.outlines.iter().flat_map(|outline| outline.hashes()) {
            pending.routes.forget(hash);
            pending.confirmed.insert(hash);
        }
        let carried = self.carry_overlay(&mut world, &mut pending);
        self.shared.publish(&world);
        for (game, stop) in world.fold.stops() {
            hub.end_game(*game, &stop.error);
        }
        let registry = &self.shared.registry;
        let is_event = |model: &str| registry.model(model).is_none();
        for (block, changes) in rows_in_their_last_block(changes, is_event) {
            let settled = pending.ledger.settle_confirmed(changes, is_event);
            self.shared.broadcast(&mut hub, settled, Some(block), false, None, None)?;
        }
        self.shared.publish_outcomes(&mut hub, outcomes);
        self.publish_refolded(&world, &mut pending, &mut hub, carried)?;
        world.overlay.block = Some(window.through_block + 1);
        Ok(())
    }

    fn publish_confirmed_head(&self, head: &ChainHead) {
        let mut world = self.world.lock();
        world.clock = world.clock.max(head.timestamp as i64);
        let mut hub = self.shared.hub.lock();
        self.shared.publish(&world);
        self.shared.publish_heads(&mut hub, head.block_number, head.timestamp as i64, false);
    }

    fn halt(&self, block: u64, transaction_hash: String, error: String) {
        eprintln!(
            "{}",
            json!({ "event": "herald_native_receipt_rejected", "block": block, "transactionHash": transaction_hash, "error": error, "confirmed": true, "foldHalted": true })
        );
        let mut world = self.world.lock();
        world.undecodable_events += 1;
        world.halted = Some(Halt {
            block,
            transaction_hash,
            error,
        });
        self.shared.publish(&world);
    }

    async fn reconcile_current(&self) -> Result<(), String> {
        let number = self.rpc.block_number().await?;
        let header = self.rpc.header(number).await?;
        self.reconcile(ChainHead {
            block_number: header.block_number,
            timestamp: header.timestamp,
        })
        .await
    }

    pub async fn follow(self, ws_url: String, ready: oneshot::Sender<()>, successors: mpsc::Receiver<Successor>) -> Ended {
        let (heads, queued) = mpsc::unbounded_channel();
        let follower = Arc::new(self);
        let mut reader = JoinSet::new();
        reader.spawn({
            let (follower, heads) = (follower.clone(), heads.clone());
            async move { follower.read_node(&ws_url, heads).await }
        });
        tokio::select! {
            Some(read) = reader.join_next() => reader_end(read),
            Err(ended) = follower.reconcile_heads(queued, ready, successors) => ended,
        }
    }

    async fn hand_over(&self, successor: Successor) -> Result<(), Ended> {
        let started = Instant::now();
        self.checkpoints.lock().await.stop();
        let handed = self.stop_streaming()?;
        let streams = handed.streams.len();
        match successor.serves(&handed).await {
            Ok(()) => {
                self.shared.duty.send_replace(Duty::HandedOver);
                println!("{}", json!({ "event": "herald_handed_over", "confirmedBlock": handed.confirmed_block, "streams": streams, "durationMs": started.elapsed().as_millis() }));
                Err(Ended::HandedOver)
            }
            Err(error) => {
                self.shared.duty.send_replace(Duty::Streaming);
                eprintln!("{}", json!({ "event": "herald_handover_failed", "error": error, "durationMs": started.elapsed().as_millis() }));
                Ok(self.reconcile_current().await?)
            }
        }
    }

    fn stop_streaming(&self) -> Result<Handed, String> {
        let mut world = self.world.lock();
        let mut pending = self.pending.lock();
        let mut hub = self.shared.hub.lock();
        let confirmed = world.fold.clone();
        world.overlay.restart(&confirmed);
        pending.ledger.reset();
        self.shared.publish(&world);
        self.publish_refolded(&world, &mut pending, &mut hub, Vec::new())?;
        self.shared.duty.send_replace(Duty::HandingOver);
        let head = self.shared.head();
        let (streams, replay) = hub.hand_over(&self.shared.view(&head));
        Ok(Handed { confirmed_block: world.confirmed_block, confirmed_timestamp: world.confirmed_timestamp, clock: world.clock, rings: self.shared.ring.hand_over(), streams, replay })
    }

    async fn read_node(&self, ws_url: &str, heads: mpsc::UnboundedSender<HeadWork>) -> Result<Infallible, Ended> {
        loop {
            let Ok((socket, _)) = tokio_tungstenite::connect_async(ws_url).await else {
                tokio::time::sleep(RECONNECT).await;
                continue;
            };
            let (mut sink, mut stream) = socket.split();
            let mut sent = true;
            for (id, method, params) in subscriptions() {
                let subscribe = json!({ "id": id, "jsonrpc": "2.0", "method": method, "params": params });
                sent = sent && sink.send(Message::text(subscribe.to_string())).await.is_ok();
            }
            if !sent {
                tokio::time::sleep(RECONNECT).await;
                continue;
            }
            let mut held: Vec<(Value, Instant)> = Vec::new();
            let mut acknowledged: Vec<u64> = Vec::new();
            while let Some(Ok(message)) = stream.next().await {
                let received = Instant::now();
                let Message::Text(text) = message else {
                    continue;
                };
                let payload: Value = serde_json::from_str(&text).map_err(|error| error.to_string())?;
                if payload.get("id").is_none() {
                    if acknowledged.len() == SUBSCRIPTIONS {
                        self.dispatch(payload, received, &heads)?;
                        tokio::task::yield_now().await;
                    } else {
                        held.push((payload, received));
                    }
                    continue;
                }
                acknowledged.push(acknowledgement(&payload)?);
                if acknowledged.len() < SUBSCRIPTIONS {
                    continue;
                }
                heads.send(HeadWork::Current).map_err(|error| error.to_string())?;
                for (payload, received) in held.drain(..) {
                    self.dispatch(payload, received, &heads)?;
                }
            }
            tokio::time::sleep(RECONNECT).await;
        }
    }

    async fn reconcile_heads(
        &self,
        mut queued: mpsc::UnboundedReceiver<HeadWork>,
        ready: oneshot::Sender<()>,
        mut successors: mpsc::Receiver<Successor>,
    ) -> Result<Infallible, Ended> {
        let mut ready = Some(ready);
        let mut clock = tokio::time::interval(CHAIN_CLOCK);
        loop {
            let work = tokio::select! {
                work = queued.recv() => newest_waiting(work.ok_or("The node reader stopped")?, &mut queued),
                Some(successor) = successors.recv(), if ready.is_none() => {
                    self.hand_over(successor).await?;
                    continue;
                }
                _ = clock.tick(), if ready.is_none() => {
                    self.publish_clock().await;
                    continue;
                }
            };
            match work {
                HeadWork::Current => {
                    self.reconcile_current().await?;
                    if let Some(ready) = ready.take() {
                        let _ = ready.send(());
                    }
                }
                HeadWork::Head(head) => self.accept_head(head).await?,
            }
        }
    }

    fn dispatch(&self, payload: Value, received: Instant, heads: &mpsc::UnboundedSender<HeadWork>) -> Result<(), String> {
        let method = payload["method"].as_str().unwrap_or("an unnamed notification").to_string();
        let result = payload["params"]["result"].clone();
        if result.is_null() {
            return Err(format!("Madara sent {method} without a result"));
        }
        match method.as_str() {
            "starknet_subscriptionNewHeads" => {
                let head: ChainHead = serde_json::from_value(result).map_err(|error| format!("Madara sent a malformed head: {error}"))?;
                heads.send(HeadWork::Head(head)).map_err(|error| error.to_string())
            }
            "starknet_subscriptionNewTransactionReceipts" => self.accept_receipt(result, received),
            "starknet_subscriptionNewTransaction" | "starknet_subscriptionNewTransactions" => self.accept_transaction(result),
            other => Err(format!("Unexpected Madara notification {other}")),
        }
    }

    async fn publish_clock(&self) {
        if self.world.lock().halted.is_some() || self.shared.hub.lock().streamed_games().is_empty() {
            return;
        }
        let header = match self.rpc.preconfirmed_header().await {
            Ok(header) => header,
            Err(error) => return eprintln!("{}", json!({ "event": "herald_chain_clock_failed", "error": error })),
        };
        let mut world = self.world.lock();
        if header.timestamp as i64 <= world.clock {
            return;
        }
        world.clock = header.timestamp as i64;
        let mut hub = self.shared.hub.lock();
        self.shared.publish(&world);
        self.shared.publish_heads(&mut hub, header.block_number, header.timestamp as i64, true);
    }

    async fn accept_head(&self, head: ChainHead) -> Result<(), String> {
        if head.block_number <= self.world.lock().confirmed_block {
            return Ok(());
        }
        self.reconcile(head).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn head(block_number: u64) -> HeadWork {
        HeadWork::Head(ChainHead { block_number, timestamp: block_number })
    }

    fn taken(waiting: Vec<HeadWork>) -> Option<u64> {
        let (heads, mut queued) = mpsc::unbounded_channel();
        for work in waiting {
            assert!(heads.send(work).is_ok());
        }
        let first = queued.try_recv().ok().unwrap();
        let work = newest_waiting(first, &mut queued);
        assert!(queued.try_recv().is_err());
        match work {
            HeadWork::Head(head) => Some(head.block_number),
            HeadWork::Current => None,
        }
    }

    #[test]
    fn of_the_waiting_blocks_the_newest_is_worked_to() {
        assert_eq!(taken(vec![head(7), head(8), head(9)]), Some(9));
    }

    #[test]
    fn a_new_connection_among_them_reads_the_nodes_own_head() {
        assert_eq!(taken(vec![head(7), HeadWork::Current, head(9)]), None);
        assert_eq!(taken(vec![HeadWork::Current, head(8)]), None);
    }

    fn row(value: &str) -> Option<Arc<Row>> {
        (!value.is_empty()).then(|| Arc::new(Row::from_json_parts("7".into(), 1, "{}", &format!("{{\"x\":{value}}}"))))
    }

    fn written(model: &str, before: &str, after: &str) -> Change {
        Change { game: Some(1), model: model.into(), entity: "7".into(), row: row(after), previous: row(before) }
    }

    #[test]
    fn a_row_a_play_has_shown_is_not_told_again_by_the_blocks_that_led_to_it() {
        let told = |last: &str| -> usize {
            let mut ledger = crate::overlay::Ledger::default();
            assert_eq!(ledger.delta(vec![written("Army", "1", "3")], |_| row("1")).len(), 1);
            ledger.reset();
            let blocks = vec![(11, vec![written("Army", "1", "2")]), (12, vec![written("Army", "2", last)])];
            rows_in_their_last_block(blocks, |_| false)
                .into_iter()
                .map(|(_, changes)| ledger.settle_confirmed(changes, |_| false).len())
                .sum()
        };
        assert_eq!((told("3"), told("4")), (0, 1));
    }

    #[test]
    fn of_the_blocks_worked_together_only_the_last_tells_a_stored_row() {
        let blocks = vec![
            (11, vec![written("Army", "1", "2"), written("Fight", "", "2")]),
            (12, vec![written("Army", "2", "3"), written("Fight", "", "3")]),
            (13, vec![written("Home", "4", "5")]),
            (14, vec![written("Home", "5", "")]),
        ];
        let json = |row: &Option<Arc<Row>>| row.as_ref().map_or("none".to_string(), |row| row.json.to_string());
        let told: Vec<String> = rows_in_their_last_block(blocks, |model| model == "Fight")
            .iter()
            .flat_map(|(block, changes)| changes.iter().map(move |change| format!("{block} {} {} to {}", change.model, json(&change.previous), json(&change.row))))
            .collect();
        assert_eq!(
            told,
            ["11 Fight none to {\"x\":2}", "12 Army {\"x\":1} to {\"x\":3}", "12 Fight none to {\"x\":3}", "14 Home {\"x\":4} to none"]
        );
    }

    #[tokio::test]
    async fn the_end_of_the_reader_says_why() {
        let reason = |ended| match ended {
            Ended::Failed(reason) => reason,
            Ended::HandedOver => "handed over".to_string(),
        };
        let mut reader: JoinSet<Result<Infallible, Ended>> = JoinSet::new();
        reader.spawn(async { Err(Ended::Failed("a malformed head".into())) });
        assert_eq!(reason(reader_end(reader.join_next().await.unwrap())), "a malformed head");
        reader.spawn(async { panic!("the reader broke") });
        assert!(reason(reader_end(reader.join_next().await.unwrap())).contains("the reader broke"));
    }
}
