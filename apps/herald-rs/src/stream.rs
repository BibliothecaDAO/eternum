use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use tokio::sync::mpsc;

use crate::fold::Row;
use crate::handover::{HandedMessage, HandedStream};
use crate::scope::{self, RowKeys, scope_input_keys};
use crate::subscription::{Selection, Snapshot, Subscription, View};
use crate::tables::TABLES;
use crate::world::is_finalized;
use crate::values::Fact;

const REPLAY_BYTES: usize = 256 * 1024 * 1024;
const REPLAY_MAX_AGE: Duration = Duration::from_secs(10 * 60);
const HANDED_REPLAY_AGE: Duration = Duration::from_secs(30);
pub const SOCKET_FRAMES: usize = 4096;
const ACTING_SAMPLES: usize = 4096;

pub enum Outgoing {
    Text(Arc<str>),
    Close(u16, String),
}

pub struct Acting {
    pub actor: String,
    pub received: Instant,
}

#[derive(Default)]
struct ActingPath {
    receipts: u64,
    sender_unknown: u64,
    samples: VecDeque<Duration>,
}

impl ActingPath {
    fn record(&mut self, elapsed: Duration) {
        if self.samples.len() == ACTING_SAMPLES {
            self.samples.pop_front();
        }
        self.samples.push_back(elapsed);
    }

    fn percentile(sorted: &[Duration], share: f64) -> Option<f64> {
        let last = sorted.len().checked_sub(1)?;
        let index = ((last as f64) * share).round() as usize;
        Some((sorted[index].as_secs_f64() * 10_000.0).round() / 10.0)
    }

    fn health(&self) -> Value {
        let mut sorted: Vec<Duration> = self.samples.iter().copied().collect();
        sorted.sort_unstable();
        json!({
            "receipts": self.receipts,
            "sender_unknown": self.sender_unknown,
            "receipt_to_socket_ms": {
                "samples": sorted.len(),
                "p50": ActingPath::percentile(&sorted, 0.5),
                "p99": ActingPath::percentile(&sorted, 0.99),
            },
        })
    }
}

#[derive(Clone)]
pub struct SetRow {
    pub model: Arc<str>,
    pub row: Arc<Row>,
    fact: Arc<OnceLock<Fact>>,
}

impl SetRow {
    pub fn new(model: Arc<str>, row: Arc<Row>) -> SetRow {
        SetRow { model, row, fact: Arc::default() }
    }

    pub fn fact(&self) -> &Fact {
        self.fact.get_or_init(|| self.row.value())
    }

    pub fn identity(&self) -> DelRow {
        DelRow { model: self.model.clone(), key: self.row.key.clone() }
    }
}

#[derive(Clone, PartialEq, Eq, Hash)]
pub struct DelRow {
    pub model: Arc<str>,
    pub key: Arc<str>,
}

#[derive(Clone)]
pub struct Diff {
    pub block: Option<u64>,
    pub preconfirmed: bool,
    pub transaction_hash: Option<String>,
    pub set: Vec<SetRow>,
    pub del: Vec<DelRow>,
}

#[derive(Clone)]
pub enum Body {
    Diff(Diff),
    Head { block: u64, timestamp: i64, preconfirmed: bool },
    Tx(Value),
}

pub struct Hello {
    pub confirmed_block: u64,
    pub confirmed_timestamp: Option<i64>,
    pub preconfirmed_block: Option<u64>,
}

fn quoted(text: &str) -> String {
    serde_json::to_string(text).expect("string")
}

fn write_rows(out: &mut String, rows: &[SetRow], with_model: bool) {
    out.push('[');
    for (index, row) in rows.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push_str("{\"key\":");
        out.push_str(&quoted(&row.row.key));
        if with_model {
            out.push_str(",\"model\":");
            out.push_str(&quoted(&row.model));
        }
        out.push_str(",\"value\":");
        out.push_str(&row.row.json);
        out.push('}');
    }
    out.push(']');
}

fn wire(body: &Body, epoch: &str, seq: u64) -> String {
    let tail = format!(",\"epoch\":{},\"seq\":{seq}}}", quoted(epoch));
    match body {
        Body::Diff(diff) => {
            let mut out = String::with_capacity(256 + diff.set.iter().map(|row| row.row.json.len() + 64).sum::<usize>());
            out.push_str("{\"type\":\"diff\",\"block\":");
            out.push_str(&diff.block.map_or("null".to_string(), |block| block.to_string()));
            out.push_str(",\"preconfirmed\":");
            out.push_str(if diff.preconfirmed { "true" } else { "false" });
            if let Some(hash) = &diff.transaction_hash {
                out.push_str(",\"transaction_hash\":");
                out.push_str(&quoted(hash));
            }
            out.push_str(",\"set\":");
            write_rows(&mut out, &diff.set, true);
            out.push_str(",\"del\":[");
            for (index, row) in diff.del.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                out.push_str(&format!("{{\"key\":{},\"model\":{}}}", quoted(&row.key), quoted(&row.model)));
            }
            out.push(']');
            out.push_str(&tail);
            out
        }
        Body::Head { block, timestamp, preconfirmed } => {
            format!("{{\"type\":\"head\",\"block\":{block},\"preconfirmed\":{preconfirmed},\"timestamp\":{timestamp}{tail}")
        }
        Body::Tx(fields) => {
            let mut message = fields.clone();
            message["type"] = json!("tx");
            message["epoch"] = json!(epoch);
            message["seq"] = json!(seq);
            message.to_string()
        }
    }
}

pub fn row_stream_keys(row: &SetRow, spacing: Option<i64>) -> Result<Option<Vec<String>>, String> {
    if TABLES.scope_rule_models.iter().any(|model| **model == *row.model) {
        return Ok(None);
    }
    match scope::row_keys(&row.model, row.fact(), spacing)? {
        RowKeys::Shared => Ok(None),
        RowKeys::Keys(mut keys) => {
            keys.extend(scope_input_keys(&row.model, row.fact(), spacing)?);
            Ok(Some(keys))
        }
    }
}

enum Capture {
    State,
    Own(Box<Subscription>),
}

type Rendered = Vec<(Arc<str>, String)>;

const PARALLEL_FROM: usize = 64;
const SERVICE_RESTART: u16 = 1012;

fn in_parallel<T: Send, R: Send>(work: &mut [T], each: impl Fn(&mut T) -> R + Sync) -> Vec<R> {
    if work.len() < PARALLEL_FROM {
        return work.iter_mut().map(each).collect();
    }
    let workers = std::thread::available_parallelism().map_or(1, |workers| workers.get());
    let chunk = work.len().div_ceil(workers);
    let each = &each;
    std::thread::scope(|scope| {
        let parts: Vec<_> = work.chunks_mut(chunk).map(|part| scope.spawn(move || part.iter_mut().map(each).collect::<Vec<R>>())).collect();
        parts.into_iter().flat_map(|part| part.join().expect("stream worker")).collect()
    })
}

struct Projected {
    id: u64,
    projections: Result<Vec<Body>, String>,
    interest: Result<Interest, String>,
}

struct Interest {
    keys: Arc<HashSet<String>>,
    lost: Vec<String>,
    gained: Vec<String>,
}

impl Interest {
    fn between(previous: Option<Arc<HashSet<String>>>, keys: Arc<HashSet<String>>) -> Interest {
        let previous = previous.unwrap_or_default();
        if Arc::ptr_eq(&previous, &keys) {
            return Interest { keys, lost: Vec::new(), gained: Vec::new() };
        }
        let lost = previous.difference(&keys).cloned().collect();
        let gained = keys.difference(&previous).cloned().collect();
        Interest { keys, lost, gained }
    }
}

impl Projected {
    fn of(id: u64, subscription: &mut Subscription, body: &Body, view: &View) -> Projected {
        let previous = subscription.indexed_interest();
        let projections = subscription.project(body, view);
        let interest = match &projections {
            Ok(_) => subscription.interest(view).map(|keys| Interest::between(previous, keys)),
            Err(error) => Err(error.clone()),
        };
        Projected { id, projections, interest }
    }
}

pub struct Captured {
    actor: Option<String>,
    visit: Option<String>,
    subscription: Subscription,
    snapshot: Rendered,
    after: Vec<Body>,
    caught: Vec<Body>,
}

impl Captured {
    pub fn new(game: u32, actor: Option<String>, visit: Option<String>, view: &View) -> Result<Captured, String> {
        let mut subscription = Subscription::new(game, actor.clone(), visit.clone());
        let snapshot = render(subscription.snapshot(view)?);
        let after = subscription.overlay(view.overlay_diffs(game), view)?.into_iter().map(Body::Diff).collect();
        Ok(Captured { actor, visit, subscription, snapshot, after, caught: Vec::new() })
    }

    fn catch_up(&mut self, missed: &Body, view: &View) -> Result<(), String> {
        self.caught.extend(self.subscription.project(missed, view)?);
        Ok(())
    }
}

fn render(snapshot: Snapshot) -> Rendered {
    snapshot
        .into_iter()
        .map(|(model, rows)| {
            let mut out = String::new();
            write_rows(&mut out, &rows, false);
            (model, out)
        })
        .collect()
}

struct Session {
    state: u64,
    active: bool,
    boundary: u64,
    capture: Capture,
    snapshot: Option<Rendered>,
    after: Vec<Body>,
    sender: mpsc::Sender<Outgoing>,
}

struct State {
    epoch: String,
    key: String,
    game: u32,
    actor: Option<String>,
    subscription: Subscription,
    ring: BTreeMap<u64, (Arc<str>, usize)>,
    seq: u64,
    subscribers: HashSet<u64>,
    idle_since: Option<Instant>,
    indexed: Option<Arc<HashSet<String>>>,
}

#[derive(Default)]
struct GameStreams {
    states: BTreeMap<String, u64>,
    by_key: HashMap<String, HashSet<u64>>,
    published: u64,
    capturing: BTreeMap<u64, CaptureStart>,
    missed: VecDeque<(u64, Body)>,
}

#[derive(Clone, Copy)]
struct CaptureStart {
    published: u64,
    state: Option<(u64, u64)>,
}

impl GameStreams {
    fn is_unused(&self) -> bool {
        self.states.is_empty() && self.capturing.is_empty()
    }

    fn keep(&mut self, body: Body) {
        self.published += 1;
        if !self.capturing.is_empty() && !matches!(body, Body::Tx(_)) {
            self.missed.push_back((self.published, body));
        }
    }

    fn forget_seen(&mut self) {
        let oldest = self.capturing.values().map(|start| start.published).min().unwrap_or(self.published);
        while self.missed.front().is_some_and(|(seq, _)| *seq <= oldest) {
            self.missed.pop_front();
        }
    }
}

enum Found {
    Prepared(u64),
    Rebuilt(Box<Subscription>),
}

pub struct Adopted {
    pub streams: usize,
    pub rebuilt: usize,
}

struct Retained {
    state: u64,
    seq: u64,
    at: Instant,
}

pub struct Hub {
    epoch: String,
    incarnation: u64,
    next_id: u64,
    games: BTreeMap<u32, GameStreams>,
    states: HashMap<u64, State>,
    sessions: HashMap<u64, Session>,
    replay: VecDeque<Retained>,
    replay_bytes: usize,
    acting: ActingPath,
    caught_up: u64,
}

fn decimal(account: &str) -> String {
    crate::felt::Felt::parse(account).map_or_else(|| account.to_string(), |felt| felt.decimal())
}

fn stream_key(game: u32, actor: Option<&str>, visit: Option<&str>) -> String {
    let acting = format!("{game}:{}", actor.map(decimal).unwrap_or_default());
    match visit {
        Some(visit) => format!("{acting}:{}", decimal(visit)),
        None => acting,
    }
}

impl Default for Hub {
    fn default() -> Hub {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |elapsed| elapsed.as_nanos());
        Hub {
            epoch: format!("{nanos:x}-{:x}", std::process::id()),
            incarnation: 0,
            next_id: 0,
            games: BTreeMap::new(),
            states: HashMap::new(),
            sessions: HashMap::new(),
            replay: VecDeque::new(),
            replay_bytes: 0,
            acting: ActingPath::default(),
            caught_up: 0,
        }
    }
}

pub fn closing(error: &str) -> (u16, String) {
    if is_finalized(error) {
        (TABLES.finalized_close, "game_finalized".into())
    } else {
        (1011, error.chars().take(120).collect())
    }
}

impl Hub {
    pub fn streamed_games(&self) -> Vec<u32> {
        self.games.keys().copied().collect()
    }

    pub fn begin_capture(&mut self, game: u32, actor: Option<&str>, visit: Option<&str>) -> u64 {
        let ticket = self.next_id();
        let state = self.state_of(game, actor, visit).map(|id| (id, self.states[&id].seq));
        let streams = self.games.entry(game).or_default();
        streams.capturing.insert(ticket, CaptureStart { published: streams.published, state });
        ticket
    }

    fn state_of(&self, game: u32, actor: Option<&str>, visit: Option<&str>) -> Option<u64> {
        self.games.get(&game)?.states.get(&stream_key(game, actor, visit)).copied()
    }

    pub fn end_capture(&mut self, game: u32, ticket: u64) {
        let Some(streams) = self.games.get_mut(&game) else { return };
        if streams.capturing.remove(&ticket).is_some() {
            streams.forget_seen();
        }
        if streams.is_unused() {
            self.games.remove(&game);
        }
    }

    pub fn attach(&mut self, ticket: u64, game: u32, mut captured: Captured, sender: mpsc::Sender<Outgoing>, hello: Hello, view: &View) -> Result<u64, String> {
        let streams = self.games.get(&game).expect("capturing game");
        let start = streams.capturing[&ticket];
        let missed: Vec<Body> = streams.missed.iter().filter(|(seq, _)| *seq > start.published).map(|(_, body)| body.clone()).collect();
        for body in &missed {
            captured.catch_up(body, view)?;
        }
        self.caught_up += u64::from(!missed.is_empty());
        self.end_capture(game, ticket);
        let Captured { actor, visit, subscription, snapshot, after, caught } = captured;
        let existing = self.state_of(game, actor.as_deref(), visit.as_deref());
        let (state, capture) = self.state_for(game, actor, visit, subscription, view)?;
        let boundary = match (missed.is_empty(), start.state, existing) {
            (true, ..) => Some(self.states[&state].seq),
            (false, Some((then, seq)), Some(now)) if then == now => Some(seq),
            (false, _, None) => Some(self.sequence_all(state, &caught)),
            (false, ..) => None,
        };
        let id = self.next_id();
        let current = self.states[&state].seq;
        self.sessions.insert(id, Session { state, active: false, boundary: boundary.unwrap_or(current), capture, snapshot: Some(snapshot), after, sender });
        if boundary.is_none() {
            self.capture_again(id, view).inspect_err(|_| {
                self.sessions.remove(&id);
            })?;
        }
        self.join(id, state);
        let epoch = self.states[&state].epoch.clone();
        self.send(
            id,
            json!({
                "confirmed_block": hello.confirmed_block,
                "confirmed_timestamp": hello.confirmed_timestamp,
                "epoch": epoch,
                "preconfirmed_block": hello.preconfirmed_block,
                "seq": self.sessions[&id].boundary,
                "type": "hello",
            }),
        );
        Ok(id)
    }

    pub fn resume(&mut self, session: u64, epoch: &str, seq: u64, view: &View) -> Result<(), String> {
        let Some(current) = self.sessions.get(&session) else { return Ok(()) };
        if current.active {
            return Err("Stream session already resumed".into());
        }
        let state = current.state;
        self.prune();
        let can_resume = self.can_resume(state, epoch, seq);
        if !can_resume && !self.holds_after(state, self.sessions[&session].boundary) {
            let boundary = self.capture_again(session, view)?;
            if !self.holds_after(state, boundary) {
                self.close(session, 1013, "snapshot_replay_expired");
                return Ok(());
            }
        }
        let resume_from = if can_resume { seq } else { self.sessions[&session].boundary };
        if !can_resume {
            self.send_snapshot(session);
        }
        let current = self.sessions.get_mut(&session).expect("session");
        current.active = true;
        current.snapshot = None;
        current.after = Vec::new();
        current.capture = Capture::State;
        let entries: Vec<Arc<str>> = self.states[&state].ring.range(resume_from + 1..).map(|(_, (text, _))| text.clone()).collect();
        for text in entries {
            self.transmit(session, text);
        }
        Ok(())
    }

    pub fn select_actor(&mut self, session: u64, actor: String, visit: Option<String>, view: &View) -> Result<(), String> {
        let Some(current) = self.sessions.get(&session) else { return Ok(()) };
        if !current.active {
            return Err("Resume before selecting an actor".into());
        }
        let game = self.states[&current.state].game;
        let mut subscription = Subscription::new(game, Some(actor.clone()), visit.clone());
        let expedition = subscription.expedition(view)?;
        let snapshot = subscription.snapshot(view)?;
        let overlay = subscription.overlay(view.overlay_diffs(game), view)?;
        let (state, _) = self.state_for(game, Some(actor.clone()), visit.clone(), subscription, view)?;
        self.leave(session);
        let seq = self.states[&state].seq;
        let current = self.sessions.get_mut(&session).expect("session");
        current.state = state;
        current.boundary = seq;
        self.join(session, state);
        let mut set = Vec::new();
        for (model, rows) in &snapshot {
            if scope::is_scoped_model(model, expedition) {
                set.extend(rows.iter().cloned());
            }
        }
        let mut out = format!("{{\"type\":\"scope\",\"epoch\":{},\"seq\":{seq},\"actor\":{}", quoted(&self.states[&state].epoch), quoted(&actor));
        if let Some(visit) = &visit {
            out.push_str(&format!(",\"visit\":{}", quoted(visit)));
        }
        out.push_str(&format!(",\"expedition\":{expedition},\"set\":"));
        write_rows(&mut out, &set, true);
        out.push('}');
        self.transmit(session, Arc::from(out));
        let epoch = self.states[&state].epoch.clone();
        for diff in overlay {
            self.transmit(session, Arc::from(wire(&Body::Diff(diff), &epoch, seq)));
        }
        Ok(())
    }

    pub fn detach(&mut self, session: u64) {
        self.leave(session);
        self.sessions.remove(&session);
    }

    pub fn count_receipt(&mut self, sender_known: bool) {
        self.acting.receipts += 1;
        self.acting.sender_unknown += u64::from(!sender_known);
    }

    pub fn acting_health(&self) -> Value {
        self.acting.health()
    }

    pub fn snapshot_health(&self) -> Value {
        json!({ "caught_up": self.caught_up })
    }

    pub fn publish_diff(&mut self, game: u32, diff: Diff, previous: &[SetRow], spacing: Option<i64>, view: &View, acting: Option<&Acting>) -> Result<(), String> {
        let Some(streams) = self.games.get(&game) else { return Ok(()) };
        let mut named: Option<Vec<u64>> = Some(Vec::new());
        for row in diff.set.iter().chain(previous) {
            match row_stream_keys(row, spacing)? {
                None => {
                    named = None;
                    break;
                }
                Some(keys) => {
                    let named = named.as_mut().expect("named states");
                    for key in keys {
                        let routed = key.split_once('@').map_or(key.as_str(), |(routed, _)| routed);
                        named.extend(streams.by_key.get(routed).into_iter().flatten().copied());
                    }
                }
            }
        }
        let recipients = named.map(|mut states| {
            states.sort_unstable();
            states.dedup();
            states
        });
        self.publish(game, Body::Diff(diff), recipients, view, acting);
        Ok(())
    }

    pub fn publish_tx(&mut self, game: u32, message: Value, actors: &[&str], view: &View) {
        let Some(streams) = self.games.get(&game) else { return };
        let recipients = streams
            .states
            .values()
            .copied()
            .filter(|id| self.states[id].actor.as_deref().is_some_and(|actor| actors.contains(&decimal(actor).as_str())))
            .collect();
        self.publish(game, Body::Tx(message), Some(recipients), view, None);
    }

    pub fn publish_head(&mut self, game: u32, block: u64, timestamp: i64, preconfirmed: bool, view: &View) {
        self.publish(game, Body::Head { block, timestamp, preconfirmed }, None, view, None);
    }

    fn acting_first(&self, states: Vec<u64>, acting: Option<&Acting>) -> (Vec<u64>, usize) {
        let Some(actor) = acting.map(|acting| decimal(&acting.actor)) else { return (states, 0) };
        let (mut first, rest): (Vec<u64>, Vec<u64>) =
            states.into_iter().partition(|id| self.states.get(id).and_then(|state| state.actor.as_deref()).is_some_and(|own| decimal(own) == actor));
        let acting_states = first.len();
        first.extend(rest);
        (first, acting_states)
    }

    fn publish(&mut self, game: u32, body: Body, recipients: Option<Vec<u64>>, view: &View, acting: Option<&Acting>) {
        let states = match recipients {
            Some(states) => states,
            None => self.current_states(game),
        };
        let (states, acting_states) = self.acting_first(states, acting);
        let (first, rest) = states.split_at(acting_states);
        let mut reached_actor = false;
        for &id in first {
            let Some(state) = self.states.get_mut(&id) else { continue };
            let projected = Projected::of(id, &mut state.subscription, &body, view);
            if self.deliver(projected) && !reached_actor {
                reached_actor = true;
                self.acting.record(acting.expect("acting states imply an actor").received.elapsed());
            }
        }
        for projected in self.project_many(rest, &body, view) {
            self.deliver(projected);
        }
        if let Some(streams) = self.games.get_mut(&game) {
            streams.keep(body);
        }
    }

    fn project_many(&mut self, ids: &[u64], body: &Body, view: &View) -> Vec<Projected> {
        let order: HashMap<u64, usize> = ids.iter().enumerate().map(|(position, id)| (*id, position)).collect();
        let mut work: Vec<(usize, u64, &mut Subscription)> = self
            .states
            .iter_mut()
            .filter_map(|(id, state)| order.get(id).map(|position| (*position, *id, &mut state.subscription)))
            .collect();
        work.sort_unstable_by_key(|(position, ..)| *position);
        in_parallel(&mut work, |(_, id, subscription)| Projected::of(*id, subscription, body, view))
    }

    fn deliver(&mut self, projected: Projected) -> bool {
        let Projected { id, projections, interest } = projected;
        let projections = match projections {
            Ok(projections) => projections,
            Err(error) => {
                self.end(id, &error);
                return false;
            }
        };
        let mut reached = false;
        for projected in projections {
            let text = self.sequence(id, &projected);
            let subscribers: Vec<u64> = self.states[&id].subscribers.iter().copied().collect();
            for session in subscribers {
                if self.sessions.get(&session).is_some_and(|session| session.active) {
                    self.transmit(session, text.clone());
                    reached = true;
                }
            }
        }
        match interest {
            Ok(interest) => self.index_interest(id, interest),
            Err(error) => self.end(id, &error),
        }
        reached
    }

    fn sequence(&mut self, id: u64, body: &Body) -> Arc<str> {
        let state = self.states.get_mut(&id).expect("state");
        state.seq += 1;
        let seq = state.seq;
        let text: Arc<str> = Arc::from(wire(body, &state.epoch, seq));
        self.retain(id, seq, text.clone(), Instant::now());
        text
    }

    fn sequence_all(&mut self, id: u64, bodies: &[Body]) -> u64 {
        let boundary = self.states[&id].seq;
        for body in bodies {
            self.sequence(id, body);
        }
        boundary
    }

    fn next_id(&mut self) -> u64 {
        self.next_id += 1;
        self.next_id
    }

    fn state_for(
        &mut self,
        game: u32,
        actor: Option<String>,
        visit: Option<String>,
        subscription: Subscription,
        view: &View,
    ) -> Result<(u64, Capture), String> {
        let key = stream_key(game, actor.as_deref(), visit.as_deref());
        if let Some(&id) = self.games.get(&game).and_then(|streams| streams.states.get(&key)) {
            return Ok((id, Capture::Own(Box::new(subscription))));
        }
        let id = self.next_id();
        self.incarnation += 1;
        let epoch = format!("{}:{key}:{}", self.epoch, self.incarnation);
        self.states.insert(
            id,
            State {
                epoch,
                key: key.clone(),
                game,
                actor,
                subscription,
                ring: BTreeMap::new(),
                seq: 0,
                subscribers: HashSet::new(),
                idle_since: None,
                indexed: None,
            },
        );
        self.games.entry(game).or_default().states.insert(key, id);
        if let Err(error) = self.index(id, view) {
            self.forget(id);
            return Err(error);
        }
        Ok((id, Capture::State))
    }

    fn capture_again(&mut self, session: u64, view: &View) -> Result<u64, String> {
        let boundary = self.states[&self.sessions[&session].state].seq;
        let (snapshot, after) = self.recapture(session, view)?;
        let current = self.sessions.get_mut(&session).expect("session");
        current.boundary = boundary;
        current.snapshot = Some(snapshot);
        current.after = after;
        Ok(boundary)
    }

    fn recapture(&mut self, session: u64, view: &View) -> Result<(Rendered, Vec<Body>), String> {
        let state = self.sessions[&session].state;
        let game = self.states[&state].game;
        let subscription = match &mut self.sessions.get_mut(&session).expect("session").capture {
            Capture::Own(subscription) => subscription,
            Capture::State => &mut self.states.get_mut(&state).expect("state").subscription,
        };
        let snapshot = render(subscription.snapshot(view)?);
        let after = subscription.overlay(view.overlay_diffs(game), view)?.into_iter().map(Body::Diff).collect();
        Ok((snapshot, after))
    }

    fn join(&mut self, session: u64, state: u64) {
        let state = self.states.get_mut(&state).expect("state");
        state.subscribers.insert(session);
        state.idle_since = None;
    }

    fn leave(&mut self, session: u64) {
        let Some(current) = self.sessions.get(&session) else { return };
        let Some(state) = self.states.get_mut(&current.state) else { return };
        if state.subscribers.remove(&session) && state.subscribers.is_empty() {
            state.idle_since = Some(Instant::now());
        }
    }

    fn close(&mut self, session: u64, code: u16, reason: &str) {
        if let Some(current) = self.sessions.get(&session) {
            let _ = current.sender.try_send(Outgoing::Close(code, reason.to_string()));
        }
        self.leave(session);
        self.sessions.remove(&session);
    }

    fn end(&mut self, state: u64, error: &str) {
        let Some(ended) = self.states.get(&state) else { return };
        let reason = closing(error).1;
        eprintln!(
            "{}",
            json!({ "event": "herald_stream_ended", "gameId": ended.game.to_string(), "actor": ended.actor, "reason": reason })
        );
        let subscribers: Vec<u64> = ended.subscribers.iter().copied().collect();
        self.forget(state);
        let (code, reason) = closing(error);
        for session in subscribers {
            self.close(session, code, &reason);
        }
    }

    fn current_states(&mut self, game: u32) -> Vec<u64> {
        let Some(streams) = self.games.get(&game) else { return Vec::new() };
        let ids: Vec<u64> = streams.states.values().copied().collect();
        let abandoned: Vec<u64> = ids
            .iter()
            .copied()
            .filter(|id| self.states[id].idle_since.is_some_and(|since| since.elapsed() > REPLAY_MAX_AGE))
            .collect();
        for id in &abandoned {
            self.forget(*id);
        }
        ids.into_iter().filter(|id| !abandoned.contains(id)).collect()
    }

    fn forget(&mut self, id: u64) {
        let Some(state) = self.states.remove(&id) else { return };
        self.replay_bytes -= state.ring.values().map(|(_, bytes)| bytes).sum::<usize>();
        if let Some(streams) = self.games.get_mut(&state.game) {
            streams.states.remove(&state.key);
            for key in state.indexed.iter().flat_map(|keys| keys.iter()) {
                if let Some(states) = streams.by_key.get_mut(key) {
                    states.remove(&id);
                    if states.is_empty() {
                        streams.by_key.remove(key);
                    }
                }
            }
            if streams.is_unused() {
                self.games.remove(&state.game);
            }
        }
    }

    fn index(&mut self, id: u64, view: &View) -> Result<(), String> {
        let state = self.states.get_mut(&id).expect("state");
        let keys = state.subscription.interest(view)?;
        let interest = Interest::between(state.indexed.clone(), keys);
        self.index_interest(id, interest);
        Ok(())
    }

    fn index_interest(&mut self, id: u64, interest: Interest) {
        let Interest { keys, lost, gained } = interest;
        let state = self.states.get_mut(&id).expect("state");
        state.indexed = Some(keys);
        let streams = self.games.get_mut(&state.game).expect("game streams");
        for key in &lost {
            if let Some(states) = streams.by_key.get_mut(key) {
                states.remove(&id);
                if states.is_empty() {
                    streams.by_key.remove(key);
                }
            }
        }
        for key in gained {
            streams.by_key.entry(key).or_default().insert(id);
        }
    }

    fn can_resume(&self, state: u64, epoch: &str, seq: u64) -> bool {
        let state_ref = &self.states[&state];
        epoch == state_ref.epoch && seq <= state_ref.seq && self.holds_after(state, seq)
    }

    fn holds_after(&self, state: u64, seq: u64) -> bool {
        let state = &self.states[&state];
        let oldest = state.ring.keys().next().copied().unwrap_or(state.seq + 1);
        seq + 1 >= oldest
    }

    fn send_snapshot(&mut self, session: u64) {
        let current = &self.sessions[&session];
        let epoch = self.states[&current.state].epoch.clone();
        let boundary = current.boundary;
        let snapshot = self.sessions.get_mut(&session).expect("session").snapshot.take().unwrap_or_default();
        for (model, rows) in &snapshot {
            let out = format!("{{\"type\":\"snapshot\",\"epoch\":{},\"model\":{},\"rows\":{rows},\"seq\":{boundary}}}", quoted(&epoch), quoted(model));
            self.transmit(session, Arc::from(out));
        }
        self.transmit(session, Arc::from(format!("{{\"type\":\"snapshot_end\",\"epoch\":{},\"seq\":{boundary}}}", quoted(&epoch))));
        for body in std::mem::take(&mut self.sessions.get_mut(&session).expect("session").after) {
            self.transmit(session, Arc::from(wire(&body, &epoch, boundary)));
        }
    }

    pub fn hand_over(&self, view: &View) -> (Vec<HandedStream>, Vec<HandedMessage>) {
        let mut states: Vec<(u64, &State)> = self.states.iter().map(|(id, state)| (*id, state)).collect();
        let streams = in_parallel(&mut states, |(_, state)| {
            HandedStream { selection: state.subscription.selection(), epoch: state.epoch.clone(), seq: state.seq, shown: state.subscription.shown(view) }
        });
        let positions: HashMap<u64, usize> = states.iter().enumerate().map(|(position, (id, _))| (*id, position)).collect();
        let recent = self.replay.iter().filter(|retained| retained.at.elapsed() <= HANDED_REPLAY_AGE);
        let replay = recent.filter_map(|retained| {
            let (text, _) = self.states.get(&retained.state)?.ring.get(&retained.seq)?;
            Some(HandedMessage { stream: positions[&retained.state], seq: retained.seq, age_ms: retained.at.elapsed().as_millis() as u64, text: text.clone() })
        });
        (streams, replay.collect())
    }

    pub fn selections(&self) -> Vec<Selection> {
        self.states.values().map(|state| state.subscription.selection()).collect()
    }

    pub fn prepare(&mut self, mut selections: Vec<Selection>, view: &View) {
        let built = in_parallel(&mut selections, |selection| Subscription::standing(selection, view));
        for (Selection { game, actor, visit }, built) in selections.into_iter().zip(built) {
            if let Err(error) = built.and_then(|subscription| self.state_for(game, actor.clone(), visit, subscription, view)) {
                eprintln!("{}", json!({ "event": "herald_stream_not_prepared", "gameId": game.to_string(), "actor": actor, "error": error }));
            }
        }
    }

    pub fn adopt(&mut self, mut streams: Vec<HandedStream>, replay: Vec<HandedMessage>, view: &View) -> Adopted {
        self.forget_replay();
        let found = in_parallel(&mut streams, |stream| self.find(stream, view));
        let rebuilt = found.iter().filter(|found| !matches!(found, Ok(Found::Prepared(_)))).count();
        let adopted: Vec<Option<u64>> = streams.into_iter().zip(found).map(|(stream, found)| self.adopt_stream(stream, found, view)).collect();
        self.forget_all_but(&adopted.iter().flatten().copied().collect());
        for HandedMessage { stream, seq, age_ms, text } in replay {
            if let Some(state) = adopted[stream] {
                let at = Instant::now().checked_sub(Duration::from_millis(age_ms)).unwrap_or_else(Instant::now);
                self.retain(state, seq, text, at);
            }
        }
        Adopted { streams: adopted.iter().flatten().count(), rebuilt }
    }

    fn find(&self, stream: &HandedStream, view: &View) -> Result<Found, String> {
        let Selection { game, actor, visit } = &stream.selection;
        if let Some(id) = self.state_of(*game, actor.as_deref(), visit.as_deref()) {
            if self.states[&id].subscription.shown(view) == stream.shown {
                return Ok(Found::Prepared(id));
            }
        }
        let rebuilt = Subscription::standing(&stream.selection, view)?;
        match rebuilt.shown(view) == stream.shown {
            true => Ok(Found::Rebuilt(Box::new(rebuilt))),
            false => Err("it shows other rows here".into()),
        }
    }

    fn adopt_stream(&mut self, stream: HandedStream, found: Result<Found, String>, view: &View) -> Option<u64> {
        let HandedStream { selection: Selection { game, actor, visit }, epoch, seq, .. } = stream;
        let adopted = found.and_then(|found| match found {
            Found::Prepared(id) => Ok(id),
            Found::Rebuilt(subscription) => {
                if let Some(unlike) = self.state_of(game, actor.as_deref(), visit.as_deref()) {
                    self.forget(unlike);
                }
                self.state_for(game, actor.clone(), visit, *subscription, view).map(|(id, _)| id)
            }
        });
        match adopted {
            Ok(id) => {
                let state = self.states.get_mut(&id).expect("state");
                (state.epoch, state.seq, state.idle_since) = (epoch, seq, Some(Instant::now()));
                Some(id)
            }
            Err(error) => {
                eprintln!("{}", json!({ "event": "herald_stream_not_adopted", "gameId": game.to_string(), "actor": actor, "error": error }));
                None
            }
        }
    }

    fn forget_replay(&mut self) {
        self.states.values_mut().for_each(|state| state.ring.clear());
        self.replay.clear();
        self.replay_bytes = 0;
    }

    fn forget_all_but(&mut self, kept: &HashSet<u64>) {
        let others: Vec<u64> = self.states.keys().filter(|id| !kept.contains(id)).copied().collect();
        for id in others {
            self.forget(id);
        }
    }

    pub fn close_all(&mut self, reason: &str) {
        let sessions: Vec<u64> = self.sessions.keys().copied().collect();
        for session in sessions {
            self.close(session, SERVICE_RESTART, reason);
        }
    }

    fn retain(&mut self, state: u64, seq: u64, text: Arc<str>, at: Instant) {
        let bytes = text.len() * 2 + 256;
        self.states.get_mut(&state).expect("state").ring.insert(seq, (text, bytes));
        self.replay.push_back(Retained { state, seq, at });
        self.replay_bytes += bytes;
        self.prune();
    }

    fn prune(&mut self) {
        while let Some(oldest) = self.replay.front() {
            if self.replay_bytes <= REPLAY_BYTES && oldest.at.elapsed() <= REPLAY_MAX_AGE {
                break;
            }
            let oldest = self.replay.pop_front().expect("oldest entry");
            if let Some((_, bytes)) = self.states.get_mut(&oldest.state).and_then(|state| state.ring.remove(&oldest.seq)) {
                self.replay_bytes -= bytes;
            }
        }
    }

    fn send(&mut self, session: u64, message: Value) {
        self.transmit(session, Arc::from(message.to_string()));
    }

    fn transmit(&mut self, session: u64, text: Arc<str>) {
        let Some(current) = self.sessions.get(&session) else { return };
        if current.sender.try_send(Outgoing::Text(text)).is_err() {
            self.leave(session);
            self.sessions.remove(&session);
        }
    }
}
