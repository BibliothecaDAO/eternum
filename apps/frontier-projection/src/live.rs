use futures_util::{StreamExt, stream};
use arc_swap::ArcSwap;
use serde_json::json;
use std::collections::{HashMap, HashSet};
use std::net::IpAddr;
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tokio::sync::{Semaphore, mpsc, watch};
use crate::history::History;
use crate::places::{Place, Places};
use crate::query::Queries;
use crate::directory::{DirectoryCache, DirectoryInput, RowCache};
use crate::felt::Felt;
use crate::outcome::Outcome;
use crate::overlay::Told;
use crate::handover::Handed;
use crate::home_ring::{HomeRing, RingDay, RingRequests, ring_call, ring_rows};
use crate::stream::{Acting, Captured, DelRow, Diff, Hub, Outgoing, SetRow};
use crate::scope::Reaches;
use crate::subscription::{Selection, View, moves_views};
use crate::roster::{RosterMember, build_aspect_roster};
use crate::rpc::Rpc;
use crate::rules::ReleaseDefinitions;
use crate::schema::Registry;
use crate::watch::DiffLatency;
use crate::world::World;

const SNAPSHOT_WORKERS: usize = 8;
const HOME_RING_READERS: usize = 8;
const HOME_RING_WAIT: Duration = Duration::from_secs(2);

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
    pub worlds: OnceLock<std::sync::Weak<herald::Worlds>>,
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
    pub ready: bool,
    pub world: World,
    pub preconfirmed: World,
    pub directory: Arc<DirectoryCache>,
    directory_rows: Arc<RowCache>,
    rosters: Arc<Rosters>,
}

impl Head {
    pub fn new(world: World) -> Head {
        Head { ready: false, preconfirmed: world.preconfirmed(), world, directory: Default::default(), directory_rows: Default::default(), rosters: Default::default() }
    }

    fn after(&self, world: World) -> Head {
        let same_rows = self.world.fold.shares_rows(&world.fold);
        let same_directory = same_rows && self.world.confirmed_block == world.confirmed_block && self.world.clock == world.clock;
        Head {
            ready: true,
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
    pub fn worlds(&self) -> Arc<herald::Worlds> {
        self.worlds.get().and_then(std::sync::Weak::upgrade).expect("registered routes")
    }
    pub fn database_failure(&self) -> Option<String> {
        self.worlds().db_failure()
    }

    pub fn new(registry: Registry, definitions: ReleaseDefinitions, history: History, manifest: String, schemas: HashMap<String, String>, world: World, trusted_proxy: Option<IpAddr>) -> (Shared, RingRequests) {
        let chain = history.chain.clone();
        let (ring, requests) = HomeRing::new();
        let shared = Shared { registry, definitions, head: ArcSwap::from_pointee(Head::new(world)), chain, manifest, schemas, heads: watch::channel(0).0, hub: Default::default(), history, queries: Queries::new(trusted_proxy), places: Places::default(), ring, snapshot_workers: Arc::new(Semaphore::new(SNAPSHOT_WORKERS)), latency: DiffLatency::default(), worlds: Default::default(), duty: watch::channel(Duty::Streaming).0 };
        (shared, requests)
    }

    pub(crate) fn view<'a>(&'a self, head: &'a Head) -> View<'a> {
        View { head, registry: &self.registry, ring: &self.ring, reaches: Reaches::default() }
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

    pub async fn handed_over(&self) {
        let _ = self.duty.subscribe().wait_for(|duty| *duty == Duty::HandedOver).await;
    }

    pub fn export(&self) -> Handed {
        let hub = self.hub.lock();
        let head = self.head();
        let world = &head.world;
        let (identities, streams, texts) = hub.hand_over(&self.view(&head));
        Handed { confirmed_block: world.confirmed_block, confirmed_timestamp: world.confirmed_timestamp, clock: world.clock, rings: self.ring.hand_over(), identities, streams, texts }
    }

    pub fn adopt(&self, handed: Handed) -> Result<(), String> {
        self.ring.adopt(&self.registry, handed.rings)?;
        let head = self.head();
        let streams = handed.streams.len();
        let messages: usize = handed.texts.iter().map(|text| text.told.len()).sum();
        let adopted = self.hub.lock().adopt(&handed.identities,handed.streams, handed.texts, &self.view(&head));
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
        let diff = Diff { block: Some(head.world.confirmed_block), preconfirmed: false, transaction_hash: None, moves_views: true, set: rows, del: Vec::new() };
        if let Err(error) = hub.publish_diff(day.game, diff, &[], &self.view(&head), None) {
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

    pub fn broadcast(&self, hub: &mut Hub, changes: Vec<Told>, block: Option<u64>, preconfirmed: bool, hash: Option<&str>, acting: Option<&Acting>) {
        let streamed = hub.streamed_games();
        if streamed.is_empty() || changes.is_empty() {
            return;
        }
        let head = self.head();
        let view = self.view(&head);
        for (game, (mut set, del, previous)) in group_by_game(changes, &streamed) {
            let published = view.spacing(game).and_then(|spacing| {
                let moves_views = moves_views(&set, &del, &previous, spacing)?;
                let told: HashSet<DelRow> = set.iter().map(SetRow::identity).collect();
                let rows = view.rows_with_other_keys(game, set.iter().chain(&previous))?;
                set.extend(rows.into_iter().filter(|row| !told.contains(&row.identity())));
                let diff = Diff { block, preconfirmed, transaction_hash: hash.map(str::to_string), moves_views, set, del };
                hub.publish_diff(game, diff, &previous, &view, acting)
            });
            if let Err(error) = published {
                hub.end_game(game, &error);
            }
        }
    }

    pub fn publish_outcomes(&self, hub: &mut Hub, outcomes: Vec<Outcome>) {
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

    pub fn publish_heads(&self, hub: &mut Hub, block: u64, timestamp: i64, preconfirmed: bool) {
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

type GameChanges = (Vec<SetRow>, Vec<DelRow>, Vec<SetRow>);

fn group_by_game(changes: Vec<Told>, streamed: &[u32]) -> Vec<(u32, GameChanges)> {
    let mut order: Vec<u32> = Vec::new();
    let mut grouped: HashMap<u32, GameChanges> = HashMap::new();
    for Told { change, previous } in changes {
        let games: Vec<u32> = match change.game {
            Some(game) if streamed.contains(&game) => vec![game],
            Some(_) => continue,
            None => streamed.to_vec(),
        };
        let set = change.row.map(|row| SetRow::new(change.model.clone(), row));
        let previous = previous.map(|row| SetRow::new(change.model.clone(), row));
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
