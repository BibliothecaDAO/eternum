use std::collections::hash_map::Entry;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use parking_lot::Mutex;
use serde_json::{Value, json};
use tokio::sync::mpsc;

use crate::fold::Row;
use crate::handover::{HandedPlace, HandedStream, HandedText};
use crate::scope::{self, Reach, RowKeys, ScopeReader, scope_input_keys};
use crate::subscription::{OwnInterest, Selection, Snapshot, Subscription, View};
use crate::tables::TABLES;
use crate::world::is_finalized;
use crate::values::Fact;

const REPLAY_BYTES: usize = 256 * 1024 * 1024;
const REPLAY_MAX_AGE: Duration = Duration::from_secs(10 * 60);
const HANDED_REPLAY_AGE: Duration = Duration::from_secs(30);
pub const SOCKET_FRAMES: usize = 4096;
const ACTING_SAMPLES: usize = 4096;

#[derive(Clone)]
pub struct Told {
    place: Arc<str>,
    rest: Arc<str>,
}

impl Told {
    fn at(epoch: &str, seq: u64, rest: Arc<str>) -> Told {
        Told { place: Arc::from(format!("{{\"epoch\":{},\"seq\":{seq},", quoted(epoch))), rest }
    }

    pub fn text(&self) -> String {
        [&*self.place, &*self.rest].concat()
    }
}

pub enum Outgoing {
    Text(Told),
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
    keys: Arc<OnceLock<Result<RowKeys, String>>>,
}

impl SetRow {
    pub fn new(model: Arc<str>, row: Arc<Row>) -> SetRow {
        SetRow { model, row, fact: Arc::default(), keys: Arc::default() }
    }

    pub fn fact(&self) -> &Fact {
        self.fact.get_or_init(|| self.row.value())
    }

    pub fn keys(&self, spacing: Option<i64>, read: &dyn ScopeReader) -> Result<&RowKeys, String> {
        self.keys.get_or_init(|| scope::row_keys_with_allies(&self.model, self.fact(), spacing, read)).as_ref().map_err(String::clone)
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
    pub moves_views: bool,
    pub set: Vec<SetRow>,
    pub del: Vec<DelRow>,
}

#[derive(Clone)]
pub enum Body {
    Diff(Diff),
    Head { block: u64, timestamp: i64, preconfirmed: bool },
    Tx(Value),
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

fn rest_of(body: &Body) -> Arc<str> {
    match body {
        Body::Diff(diff) => {
            let mut out = String::with_capacity(256 + diff.set.iter().map(|row| row.row.json.len() + 64).sum::<usize>());
            out.push_str("\"type\":\"diff\",\"block\":");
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
            out.push_str("]}");
            Arc::from(out)
        }
        Body::Head { block, timestamp, preconfirmed } => {
            Arc::from(format!("\"type\":\"head\",\"block\":{block},\"preconfirmed\":{preconfirmed},\"timestamp\":{timestamp}}}"))
        }
        Body::Tx(fields) => {
            let mut message = fields.clone();
            message["type"] = json!("tx");
            Arc::from(&message.to_string()[1..])
        }
    }
}

#[derive(PartialEq, Eq, Hash)]
enum Rows {
    Changed { set: Vec<usize>, del: Vec<DelRow> },
    Unchanged,
}

impl Rows {
    fn of(body: &Body) -> Rows {
        match body {
            Body::Diff(diff) => Rows::Changed { set: diff.set.iter().map(|row| Arc::as_ptr(&row.row) as usize).collect(), del: diff.del.clone() },
            Body::Head { .. } | Body::Tx(_) => Rows::Unchanged,
        }
    }
}

fn shared_texts<'t>(told: impl Iterator<Item = (usize, u64, u64, &'t Told)>) -> Vec<HandedText> {
    let mut texts: Vec<HandedText> = Vec::new();
    let mut places: HashMap<*const u8, usize> = HashMap::new();
    for (order, (stream, seq, age_ms, Told { rest, .. })) in told.enumerate() {
        let place = *places.entry(rest.as_ptr()).or_insert_with(|| {
            texts.push(HandedText { age_ms, rest: rest.clone(), told: Vec::new() });
            texts.len() - 1
        });
        texts[place].told.push(HandedPlace(order, stream, seq));
    }
    texts
}

fn told_in_order(texts: &[HandedText]) -> Vec<(HandedPlace, usize)> {
    let mut told: Vec<(HandedPlace, usize)> = texts.iter().enumerate().flat_map(|(index, text)| text.told.iter().map(move |place| (*place, index))).collect();
    told.sort_unstable();
    told
}

struct Written {
    rest: Arc<str>,
    _rows: Body,
}

#[derive(Default)]
struct Texts(Mutex<HashMap<Rows, Written>>);

impl Texts {
    fn write(&self, body: Body) -> (Arc<str>, bool) {
        match self.0.lock().entry(Rows::of(&body)) {
            Entry::Occupied(written) => (written.get().rest.clone(), false),
            Entry::Vacant(place) => (place.insert(Written { rest: rest_of(&body), _rows: body }).rest.clone(), true),
        }
    }
}

pub fn row_stream_keys(row: &SetRow, spacing: Option<i64>, read: &dyn ScopeReader) -> Result<Option<Vec<String>>, String> {
    if TABLES.scope_rule_models.iter().any(|model| **model == *row.model) {
        return Ok(None);
    }
    match row.keys(spacing, read)? {
        RowKeys::Shared => Ok(None),
        RowKeys::Keys(keys) => {
            let mut keys = keys.clone();
            keys.extend(scope_input_keys(&row.model, row.fact(), spacing)?);
            Ok(Some(keys))
        }
    }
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
    projections: Result<Vec<Body>, String>,
    interest: Result<Interest, String>,
}

struct Interest {
    now: OwnInterest,
    lost: Vec<String>,
    gained: Vec<String>,
}

impl Interest {
    fn between(previous: Option<OwnInterest>, now: OwnInterest) -> Interest {
        let previous = previous.map(|interest| interest.keys).unwrap_or_default();
        if Arc::ptr_eq(&previous, &now.keys) {
            return Interest { now, lost: Vec::new(), gained: Vec::new() };
        }
        let lost = previous.difference(&now.keys).cloned().collect();
        let gained = now.keys.difference(&previous).cloned().collect();
        Interest { now, lost, gained }
    }
}

impl Projected {
    fn of(subscription: &mut Subscription, body: &Body, view: &View) -> Projected {
        let previous = subscription.indexed_interest();
        let projections = subscription.project(body, view);
        let interest = match &projections {
            Ok(_) => subscription.interest(view).map(|now| Interest::between(previous, now)),
            Err(error) => Err(error.clone()),
        };
        Projected { projections, interest }
    }
}

struct Kept {
    seq: u64,
    at: Instant,
    bytes: usize,
}

#[derive(Default)]
struct Heard {
    reached: bool,
    kept: Vec<Kept>,
    unreachable: Vec<u64>,
    moved: Option<Interest>,
    failed: Option<String>,
}

pub struct Captured {
    subscription: Subscription,
    snapshot: Rendered,
    after: Vec<Body>,
    caught: Vec<Body>,
}

impl Captured {
    pub fn new(selection: &Selection, view: &View) -> Result<Captured, String> {
        let mut subscription = Subscription::new(selection.clone());
        let snapshot = render(subscription.snapshot(view)?);
        let after = subscription.overlay(view.overlay_diffs(selection.game), view)?.into_iter().map(Body::Diff).collect();
        Ok(Captured { subscription, snapshot, after, caught: Vec::new() })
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
    sender: mpsc::Sender<Outgoing>,
}

impl Session {
    fn takes(&self, told: Told) -> bool {
        self.sender.try_send(Outgoing::Text(told)).is_ok()
    }
}

struct State {
    epoch: String,
    key: String,
    game: u32,
    actor: Option<String>,
    subscription: Subscription,
    ring: BTreeMap<u64, (Told, usize)>,
    seq: u64,
    subscribers: HashSet<u64>,
    idle_since: Option<Instant>,
    indexed: Option<OwnInterest>,
}

impl State {
    fn hear(&mut self, body: &Body, view: &View, texts: &Texts, sessions: &HashMap<u64, Session>) -> Heard {
        let mut heard = Heard::default();
        let Projected { projections, interest } = Projected::of(&mut self.subscription, body, view);
        match projections {
            Ok(bodies) => bodies.into_iter().for_each(|body| self.tell(texts.write(body), sessions, &mut heard)),
            Err(error) => return Heard { failed: Some(error), ..heard },
        }
        match interest {
            Ok(interest) if self.is_indexed(&interest) => self.indexed = Some(interest.now),
            Ok(interest) => heard.moved = Some(interest),
            Err(error) => heard.failed = Some(error),
        }
        heard
    }

    fn tell(&mut self, (rest, is_new): (Arc<str>, bool), sessions: &HashMap<u64, Session>, heard: &mut Heard) {
        let (told, kept) = self.sequence(rest, is_new);
        heard.kept.push(kept);
        for id in &self.subscribers {
            heard.reached = true;
            if !heard.unreachable.contains(id) && sessions.get(id).is_some_and(|session| !session.takes(told.clone())) {
                heard.unreachable.push(*id);
            }
        }
    }

    fn is_indexed(&self, interest: &Interest) -> bool {
        self.indexed.as_ref().is_some_and(|indexed| Arc::ptr_eq(&indexed.scope, &interest.now.scope))
    }

    fn sequence(&mut self, rest: Arc<str>, is_new: bool) -> (Told, Kept) {
        self.seq += 1;
        let told = Told::at(&self.epoch, self.seq, rest);
        let kept = self.keep(self.seq, told.clone(), is_new, Instant::now());
        (told, kept)
    }

    fn keep(&mut self, seq: u64, told: Told, is_new: bool, at: Instant) -> Kept {
        let written = if is_new { told.rest.len() } else { 0 };
        let bytes = (told.place.len() + written) * 2 + 256;
        self.ring.insert(seq, (told, bytes));
        Kept { seq, at, bytes }
    }
}

#[derive(Default)]
struct ReachViews {
    reach: Arc<Reach>,
    views: HashSet<u64>,
}

#[derive(Default)]
struct GameStreams {
    states: BTreeMap<String, u64>,
    by_key: HashMap<String, HashSet<u64>>,
    reaches: HashMap<String, ReachViews>,
    reaches_by_key: HashMap<String, HashSet<String>>,
    published: u64,
    capturing: BTreeMap<u64, CaptureStart>,
    missed: VecDeque<(u64, Body)>,
}

#[derive(Clone, Copy)]
struct CaptureStart {
    published: u64,
    state: Option<(u64, u64)>,
}

fn unlist<T: Eq + std::hash::Hash>(listed: &mut HashMap<String, HashSet<T>>, key: &str, entry: &T) {
    if let Some(entries) = listed.get_mut(key) {
        entries.remove(entry);
        if entries.is_empty() {
            listed.remove(key);
        }
    }
}

impl GameStreams {
    fn views_of<'s>(&'s self, key: &str) -> impl Iterator<Item = u64> + 's {
        let through = self.reaches_by_key.get(key).into_iter().flatten().flat_map(|region| &self.reaches[region].views);
        self.by_key.get(key).into_iter().flatten().chain(through).copied()
    }

    fn enter_reach(&mut self, view: u64, region: &str, reach: &Arc<Reach>) {
        let held = self.reaches.entry(region.to_string()).or_default();
        held.views.insert(view);
        if Arc::ptr_eq(&held.reach, reach) {
            return;
        }
        let was = std::mem::replace(&mut held.reach, reach.clone());
        for key in was.interest.difference(&reach.interest) {
            unlist(&mut self.reaches_by_key, key, &region.to_string());
        }
        for key in reach.interest.difference(&was.interest) {
            self.reaches_by_key.entry(key.clone()).or_default().insert(region.to_string());
        }
    }

    fn leave_reach(&mut self, view: u64, region: &str) {
        let Some(held) = self.reaches.get_mut(region) else { return };
        held.views.remove(&view);
        if !held.views.is_empty() {
            return;
        }
        for key in &self.reaches.remove(region).expect("held reach").reach.interest {
            unlist(&mut self.reaches_by_key, key, &region.to_string());
        }
    }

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
    snapshots: u64,
    caught_up: u64,
    resumed: u64,
}

fn decimal(account: &str) -> String {
    crate::felt::Felt::parse(account).map_or_else(|| account.to_string(), |felt| felt.decimal())
}

fn stream_key(Selection { game, actor, visit }: &Selection) -> String {
    let acting = format!("{game}:{}", actor.as_deref().map(decimal).unwrap_or_default());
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
            snapshots: 0,
            caught_up: 0,
            resumed: 0,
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

    pub fn begin_capture(&mut self, selection: &Selection) -> u64 {
        self.snapshots += 1;
        let ticket = self.next_id();
        let state = self.state_of(selection).map(|id| (id, self.states[&id].seq));
        let streams = self.games.entry(selection.game).or_default();
        streams.capturing.insert(ticket, CaptureStart { published: streams.published, state });
        ticket
    }

    fn state_of(&self, selection: &Selection) -> Option<u64> {
        self.games.get(&selection.game)?.states.get(&stream_key(selection)).copied()
    }

    pub fn position(&self, selection: &Selection) -> (&str, u64) {
        self.state_of(selection).map_or((&self.epoch, 0), |id| (&self.states[&id].epoch, self.states[&id].seq))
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

    pub fn resume(&mut self, selection: &Selection, epoch: &str, seq: u64, sender: &mpsc::Sender<Outgoing>) -> Option<u64> {
        self.prune();
        let state = self.state_of(selection)?;
        let current = &self.states[&state];
        if epoch != current.epoch || seq > current.seq || !self.holds_after(state, seq) {
            return None;
        }
        let session = self.join(state, sender.clone());
        self.replay_after(session, seq);
        self.resumed += 1;
        Some(session)
    }

    pub fn attach(&mut self, ticket: u64, selection: &Selection, mut captured: Captured, sender: mpsc::Sender<Outgoing>, view: &View) -> Result<u64, String> {
        let streams = self.games.get(&selection.game).expect("capturing game");
        let start = streams.capturing[&ticket];
        let missed: Vec<Body> = streams.missed.iter().filter(|(seq, _)| *seq > start.published).map(|(_, body)| body.clone()).collect();
        for body in &missed {
            captured.catch_up(body, view)?;
        }
        self.caught_up += u64::from(!missed.is_empty());
        self.end_capture(selection.game, ticket);
        self.prune();
        let (state, boundary) = match (self.state_of(selection), start.state) {
            (None, _) => {
                let state = self.state_for(captured.subscription, view)?;
                (state, self.sequence_all(state, &captured.caught))
            }
            (Some(state), _) if missed.is_empty() => (state, self.states[&state].seq),
            (Some(state), Some((then, seq))) if then == state && self.holds_after(state, seq) => (state, seq),
            (Some(state), _) => {
                captured = Captured::new(selection, view)?;
                (state, self.states[&state].seq)
            }
        };
        let session = self.join(state, sender);
        self.send_snapshot(session, boundary, &captured.snapshot, &captured.after);
        self.replay_after(session, boundary);
        Ok(session)
    }

    fn replay_after(&mut self, session: u64, seq: u64) {
        let Some(current) = self.sessions.get(&session) else { return };
        let held: Vec<Told> = self.states[&current.state].ring.range(seq + 1..).map(|(_, (told, _))| told.clone()).collect();
        for told in held {
            self.transmit(session, told);
        }
    }

    pub fn select_actor(&mut self, session: u64, actor: Option<String>, visit: Option<String>, view: &View) -> Result<(), String> {
        let Some(current) = self.sessions.get(&session) else { return Ok(()) };
        let game = self.states[&current.state].game;
        let mut subscription = Subscription::new(Selection { game, actor: actor.clone(), visit: visit.clone() });
        let expedition = subscription.expedition(view)?;
        let snapshot = subscription.snapshot(view)?;
        let overlay = subscription.overlay(view.overlay_diffs(game), view)?;
        let state = self.state_for(subscription, view)?;
        self.leave(session);
        let seq = self.states[&state].seq;
        self.sessions.get_mut(&session).expect("session").state = state;
        self.subscribe(session, state);
        let mut set = Vec::new();
        for (model, rows) in &snapshot {
            if scope::is_scoped_model(model, expedition) {
                set.extend(rows.iter().cloned());
            }
        }
        let epoch = self.states[&state].epoch.clone();
        let mut out = String::from("\"type\":\"scope\"");
        if let Some(actor) = &actor {
            out.push_str(&format!(",\"actor\":{}", quoted(actor)));
        }
        if let Some(visit) = &visit {
            out.push_str(&format!(",\"visit\":{}", quoted(visit)));
        }
        out.push_str(&format!(",\"expedition\":{expedition},\"set\":"));
        write_rows(&mut out, &set, true);
        out.push('}');
        self.transmit(session, Told::at(&epoch, seq, Arc::from(out)));
        for diff in overlay {
            self.transmit(session, Told::at(&epoch, seq, rest_of(&Body::Diff(diff))));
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
        json!({ "built": self.snapshots, "caught_up": self.caught_up, "resumed": self.resumed })
    }

    pub fn publish_diff(&mut self, game: u32, diff: Diff, previous: &[SetRow], view: &View, acting: Option<&Acting>) -> Result<(), String> {
        let Some(streams) = self.games.get(&game) else { return Ok(()) };
        let spacing = view.spacing(game)?;
        let mut named: Option<Vec<u64>> = Some(Vec::new());
        for row in diff.set.iter().chain(previous) {
            match row_stream_keys(row, spacing, &view.reader(game))? {
                None => {
                    named = None;
                    break;
                }
                Some(keys) => {
                    let named = named.as_mut().expect("named states");
                    for key in keys {
                        let routed = key.split_once('@').map_or(key.as_str(), |(routed, _)| routed);
                        named.extend(streams.views_of(routed));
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
            .filter(|id| self.states[id].actor.as_deref().is_some_and(|actor| actors.contains(&actor)))
            .collect();
        self.publish(game, Body::Tx(message), Some(recipients), view, None);
    }

    pub fn publish_head(&mut self, game: u32, block: u64, timestamp: i64, preconfirmed: bool, view: &View) {
        self.publish(game, Body::Head { block, timestamp, preconfirmed }, None, view, None);
    }

    fn acting_first(&self, states: Vec<u64>, acting: Option<&Acting>) -> (Vec<u64>, usize) {
        let Some(actor) = acting.map(|acting| decimal(&acting.actor)) else { return (states, 0) };
        let (mut first, rest): (Vec<u64>, Vec<u64>) =
            states.into_iter().partition(|id| self.states.get(id).and_then(|state| state.actor.as_deref()).is_some_and(|own| own == actor));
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
        let texts = Texts::default();
        for &id in first {
            let Some(state) = self.states.get_mut(&id) else { continue };
            let heard = state.hear(&body, view, &texts, &self.sessions);
            if self.settle(id, heard) && !reached_actor {
                reached_actor = true;
                self.acting.record(acting.expect("acting states imply an actor").received.elapsed());
            }
        }
        for (id, heard) in self.tell_many(rest, &body, view, &texts) {
            self.settle(id, heard);
        }
        if let Some(streams) = self.games.get_mut(&game) {
            streams.keep(body);
        }
    }

    fn tell_many(&mut self, ids: &[u64], body: &Body, view: &View, texts: &Texts) -> Vec<(u64, Heard)> {
        let sessions = &self.sessions;
        let order: HashMap<u64, usize> = ids.iter().enumerate().map(|(position, id)| (*id, position)).collect();
        let mut work: Vec<(usize, u64, &mut State)> =
            self.states.iter_mut().filter_map(|(id, state)| order.get(id).map(|position| (*position, *id, state))).collect();
        work.sort_unstable_by_key(|(position, ..)| *position);
        in_parallel(&mut work, |(_, id, state)| (*id, state.hear(body, view, texts, sessions)))
    }

    fn settle(&mut self, id: u64, heard: Heard) -> bool {
        heard.kept.into_iter().for_each(|kept| self.remember(id, kept));
        heard.unreachable.into_iter().for_each(|session| self.drop_session(session));
        if let Some(interest) = heard.moved {
            self.index_interest(id, interest);
        }
        if let Some(error) = heard.failed {
            self.end(id, &error);
        }
        heard.reached
    }

    fn sequence_all(&mut self, id: u64, bodies: &[Body]) -> u64 {
        let boundary = self.states[&id].seq;
        for body in bodies {
            let (_, kept) = self.states.get_mut(&id).expect("state").sequence(rest_of(body), true);
            self.remember(id, kept);
        }
        boundary
    }

    fn next_id(&mut self) -> u64 {
        self.next_id += 1;
        self.next_id
    }

    fn state_for(&mut self, subscription: Subscription, view: &View) -> Result<u64, String> {
        let selection = subscription.selection();
        let key = stream_key(&selection);
        if let Some(id) = self.state_of(&selection) {
            return Ok(id);
        }
        let Selection { game, actor, .. } = selection;
        let id = self.next_id();
        self.incarnation += 1;
        let epoch = format!("{}:{key}:{}", self.epoch, self.incarnation);
        self.states.insert(
            id,
            State {
                epoch,
                key: key.clone(),
                game,
                actor: actor.as_deref().map(decimal),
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
        Ok(id)
    }

    fn join(&mut self, state: u64, sender: mpsc::Sender<Outgoing>) -> u64 {
        let session = self.next_id();
        self.sessions.insert(session, Session { state, sender });
        self.subscribe(session, state);
        session
    }

    fn subscribe(&mut self, session: u64, state: u64) {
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
        self.drop_session(session);
    }

    fn end(&mut self, state: u64, error: &str) {
        let Some(ended) = self.states.get(&state) else { return };
        let reason = closing(error).1;
        eprintln!(
            "{}",
            json!({ "event": "herald_stream_ended", "gameId": ended.game.to_string(), "actor": ended.subscription.selection().actor, "reason": reason })
        );
        let subscribers: Vec<u64> = ended.subscribers.iter().copied().collect();
        self.forget(state);
        let (code, reason) = closing(error);
        for session in subscribers {
            self.close(session, code, &reason);
        }
    }

    pub fn end_game(&mut self, game: u32, error: &str) {
        for state in self.current_states(game) {
            self.end(state, error);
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
            if let Some(indexed) = &state.indexed {
                for key in indexed.keys.iter() {
                    unlist(&mut streams.by_key, key, &id);
                }
                for (region, _) in indexed.scope.reaches() {
                    streams.leave_reach(id, region);
                }
            }
            if streams.is_unused() {
                self.games.remove(&state.game);
            }
        }
    }

    fn index(&mut self, id: u64, view: &View) -> Result<(), String> {
        let state = self.states.get_mut(&id).expect("state");
        let now = state.subscription.interest(view)?;
        let interest = Interest::between(state.indexed.clone(), now);
        self.index_interest(id, interest);
        Ok(())
    }

    fn index_interest(&mut self, id: u64, interest: Interest) {
        let Interest { now, lost, gained } = interest;
        let state = self.states.get_mut(&id).expect("state");
        let was = state.indexed.replace(now.clone()).map(|was| was.scope);
        if was.as_ref().is_some_and(|was| Arc::ptr_eq(was, &now.scope)) {
            return;
        }
        let streams = self.games.get_mut(&state.game).expect("game streams");
        for (region, _) in was.iter().flat_map(|was| was.reaches()) {
            if now.scope.expedition.as_ref().is_none_or(|expedition| !expedition.reaches.contains_key(region)) {
                streams.leave_reach(id, region);
            }
        }
        for (region, reach) in now.scope.reaches() {
            streams.enter_reach(id, region, reach);
        }
        for key in &lost {
            unlist(&mut streams.by_key, key, &id);
        }
        for key in gained {
            streams.by_key.entry(key).or_default().insert(id);
        }
    }

    fn holds_after(&self, state: u64, seq: u64) -> bool {
        let state = &self.states[&state];
        let oldest = state.ring.keys().next().copied().unwrap_or(state.seq + 1);
        seq + 1 >= oldest
    }

    fn send_snapshot(&mut self, session: u64, boundary: u64, snapshot: &Rendered, after: &[Body]) {
        let epoch = self.states[&self.sessions[&session].state].epoch.clone();
        for (model, rows) in snapshot {
            let rest = format!("\"type\":\"snapshot\",\"model\":{},\"rows\":{rows}}}", quoted(model));
            self.transmit(session, Told::at(&epoch, boundary, Arc::from(rest)));
        }
        self.transmit(session, Told::at(&epoch, boundary, Arc::from("\"type\":\"snapshot_end\"}")));
        for body in after {
            self.transmit(session, Told::at(&epoch, boundary, rest_of(body)));
        }
    }

    pub fn hand_over(&self, view: &View) -> (Vec<HandedStream>, Vec<HandedText>) {
        let mut states: Vec<(u64, &State)> = self.states.iter().map(|(id, state)| (*id, state)).collect();
        let streams = in_parallel(&mut states, |(_, state)| {
            HandedStream { selection: state.subscription.selection(), epoch: state.epoch.clone(), seq: state.seq, shown: state.subscription.shown(view) }
        });
        let positions: HashMap<u64, usize> = states.iter().enumerate().map(|(position, (id, _))| (*id, position)).collect();
        let recent = self.replay.iter().filter(|retained| retained.at.elapsed() <= HANDED_REPLAY_AGE);
        let texts = shared_texts(recent.filter_map(|retained| {
            let (told, _) = self.states.get(&retained.state)?.ring.get(&retained.seq)?;
            Some((positions[&retained.state], retained.seq, retained.at.elapsed().as_millis() as u64, told))
        }));
        (streams, texts)
    }

    pub fn selections(&self) -> Vec<Selection> {
        self.states.values().map(|state| state.subscription.selection()).collect()
    }

    pub fn prepare(&mut self, mut selections: Vec<Selection>, view: &View) {
        let built = in_parallel(&mut selections, |selection| Subscription::standing(selection, view));
        for (Selection { game, actor, .. }, built) in selections.into_iter().zip(built) {
            if let Err(error) = built.and_then(|subscription| self.state_for(subscription, view)) {
                eprintln!("{}", json!({ "event": "herald_stream_not_prepared", "gameId": game.to_string(), "actor": actor, "error": error }));
            }
        }
    }

    pub fn adopt(&mut self, mut streams: Vec<HandedStream>, texts: Vec<HandedText>, view: &View) -> Adopted {
        self.forget_replay();
        let found = in_parallel(&mut streams, |stream| self.find(stream, view));
        let rebuilt = found.iter().filter(|found| !matches!(found, Ok(Found::Prepared(_)))).count();
        let adopted: Vec<Option<u64>> = streams.into_iter().zip(found).map(|(stream, found)| self.adopt_stream(stream, found, view)).collect();
        self.forget_all_but(&adopted.iter().flatten().copied().collect());
        let mut counted = HashSet::new();
        for (HandedPlace(_, stream, seq), index) in told_in_order(&texts) {
            let Some(state) = adopted[stream] else { continue };
            let HandedText { age_ms, rest, .. } = &texts[index];
            let at = Instant::now().checked_sub(Duration::from_millis(*age_ms)).unwrap_or_else(Instant::now);
            let told = Told::at(&self.states[&state].epoch, seq, rest.clone());
            let kept = self.states.get_mut(&state).expect("state").keep(seq, told, counted.insert(index), at);
            self.remember(state, kept);
        }
        Adopted { streams: adopted.iter().flatten().count(), rebuilt }
    }

    fn find(&self, stream: &HandedStream, view: &View) -> Result<Found, String> {
        if let Some(id) = self.state_of(&stream.selection) {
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
        let HandedStream { selection, epoch, seq, .. } = stream;
        let adopted = found.and_then(|found| match found {
            Found::Prepared(id) => Ok(id),
            Found::Rebuilt(subscription) => {
                if let Some(unlike) = self.state_of(&selection) {
                    self.forget(unlike);
                }
                self.state_for(*subscription, view)
            }
        });
        match adopted {
            Ok(id) => {
                let state = self.states.get_mut(&id).expect("state");
                (state.epoch, state.seq, state.idle_since) = (epoch, seq, Some(Instant::now()));
                Some(id)
            }
            Err(error) => {
                eprintln!("{}", json!({ "event": "herald_stream_not_adopted", "gameId": selection.game.to_string(), "actor": selection.actor, "error": error }));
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

    fn remember(&mut self, state: u64, Kept { seq, at, bytes }: Kept) {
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

    fn transmit(&mut self, session: u64, told: Told) {
        let Some(current) = self.sessions.get(&session) else { return };
        if !current.takes(told) {
            self.drop_session(session);
        }
    }

    fn drop_session(&mut self, session: u64) {
        self.leave(session);
        self.sessions.remove(&session);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(key: &str, count: u32) -> SetRow {
        let parts = Row::from_json_parts(Arc::from(key), 7, &format!("{{\"id\":\"{key}\"}}"), &format!("{{\"count\":{count}}}"));
        SetRow::new(Arc::from("Structure"), Arc::new(parts))
    }

    fn play(set: &[&SetRow], del: Vec<DelRow>) -> Body {
        let set = set.iter().map(|row| (*row).clone()).collect();
        Body::Diff(Diff { block: Some(9), preconfirmed: true, transaction_hash: Some("0xa".into()), moves_views: false, set, del })
    }

    fn heard(texts: &Texts, body: Body, epoch: &str, seq: u64) -> (Told, bool) {
        let (rest, is_new) = texts.write(body);
        (Told::at(epoch, seq, rest), is_new)
    }

    #[test]
    fn a_key_reached_through_a_region_names_the_views_that_hold_it_until_the_last_leaves() {
        let reach = |keys: &[&str]| Arc::new(Reach { interest: keys.iter().map(|key| key.to_string()).collect(), ..Reach::default() });
        let named = |streams: &GameStreams, key: &str| {
            let mut views: Vec<u64> = streams.views_of(key).collect();
            views.sort_unstable();
            views
        };
        let mut streams = GameStreams::default();
        let (empty, entered) = (reach(&["region"]), reach(&["region", "army"]));
        streams.enter_reach(1, "1:1", &empty);
        streams.enter_reach(2, "1:1", &empty);
        streams.enter_reach(2, "2:2", &entered);
        assert_eq!((named(&streams, "region"), named(&streams, "army")), (vec![1, 2, 2], vec![2]));

        streams.enter_reach(1, "1:1", &entered);
        streams.leave_reach(2, "2:2");
        assert_eq!(named(&streams, "army"), [1, 2]);
        streams.enter_reach(1, "1:1", &empty);
        assert!(named(&streams, "army").is_empty());

        streams.leave_reach(1, "1:1");
        assert_eq!(named(&streams, "region"), [2]);
        streams.leave_reach(2, "1:1");
        assert!(streams.reaches.is_empty() && streams.reaches_by_key.is_empty());
    }

    #[test]
    fn players_told_the_same_rows_share_one_text_and_keep_their_own_place() {
        let (shared, private) = (row("a", 1), row("b", 2));
        let texts = Texts::default();
        let (first, is_first_new) = heard(&texts, play(&[&shared], vec![]), "one", 4);
        let (ally, is_ally_new) = heard(&texts, play(&[&shared], vec![]), "two", 11);
        assert!(is_first_new && !is_ally_new && Arc::ptr_eq(&first.rest, &ally.rest));

        let read = |told: &Told| serde_json::from_str::<Value>(&told.text()).unwrap();
        let rows = |row: &SetRow| json!([{ "key": &*row.row.key, "model": "Structure", "value": serde_json::from_str::<Value>(&row.row.json).unwrap() }]);
        let message = |epoch: &str, seq: u64, set: Value, del: Value| {
            json!({ "epoch": epoch, "seq": seq, "type": "diff", "block": 9, "preconfirmed": true, "transaction_hash": "0xa", "set": set, "del": del })
        };
        assert_eq!(read(&first), message("one", 4, rows(&shared), json!([])));
        assert_eq!(read(&ally), message("two", 11, rows(&shared), json!([])));

        let (other, is_other_new) = heard(&texts, play(&[&private], vec![]), "three", 1);
        assert!(is_other_new);
        assert_eq!(read(&other), message("three", 1, rows(&private), json!([])));
        let (loses, is_loss_new) = heard(&texts, play(&[&shared], vec![private.identity()]), "four", 2);
        assert!(is_loss_new);
        assert_eq!(read(&loses), message("four", 2, rows(&shared), json!([{ "key": "b", "model": "Structure" }])));
    }

    #[test]
    fn a_text_is_handed_over_once_with_everyone_who_was_told_it() {
        let texts = Texts::default();
        let (shared, private) = (row("a", 1), row("b", 2));
        let (first, _) = heard(&texts, play(&[&shared], vec![]), "one", 4);
        let (other, _) = heard(&texts, play(&[&private], vec![]), "two", 7);
        let (ally, _) = heard(&texts, play(&[&shared], vec![]), "three", 9);
        let handed = shared_texts([(0, 4, 50, &first), (1, 7, 50, &other), (2, 9, 49, &ally)].into_iter());
        let received: Vec<HandedText> = serde_json::from_str(&serde_json::to_string(&handed).unwrap()).unwrap();
        assert_eq!(received.iter().map(|text| text.told.clone()).collect::<Vec<_>>(), [vec![HandedPlace(0, 0, 4), HandedPlace(2, 2, 9)], vec![HandedPlace(1, 1, 7)]]);
        assert_eq!(Told::at("three", 9, received[0].rest.clone()).text(), ally.text());
        assert_eq!(Told::at("two", 7, received[1].rest.clone()).text(), other.text());
    }

    #[test]
    fn what_was_told_keeps_its_order_when_an_own_diff_comes_before_a_shared_head() {
        let texts = Texts::default();
        let (one, two) = (row("a", 1), row("b", 2));
        let head = || Body::Head { block: 5, timestamp: 60, preconfirmed: false };
        let told = [(0, 5, play(&[&one], vec![])), (0, 6, head()), (1, 5, play(&[&two], vec![])), (1, 6, head())]
            .map(|(stream, seq, body)| (stream, seq, 10, heard(&texts, body, "any", seq).0));
        let handed = shared_texts(told.iter().map(|(stream, seq, age_ms, told)| (*stream, *seq, *age_ms, told)));
        assert_eq!(handed.len(), 3);
        let kept: Vec<(usize, u64, String)> = told_in_order(&handed)
            .into_iter()
            .map(|(HandedPlace(_, stream, seq), index)| (stream, seq, Told::at("any", seq, handed[index].rest.clone()).text()))
            .collect();
        assert_eq!(kept, told.map(|(stream, seq, _, told)| (stream, seq, told.text())));
    }

    #[test]
    fn a_head_is_written_once_for_everybody() {
        let texts = Texts::default();
        let head = || Body::Head { block: 5, timestamp: 60, preconfirmed: false };
        let (first, _) = heard(&texts, head(), "one", 1);
        let (second, is_new) = heard(&texts, head(), "two", 8);
        assert!(!is_new && Arc::ptr_eq(&first.rest, &second.rest));
        assert_eq!(second.text(), r#"{"epoch":"two","seq":8,"type":"head","block":5,"preconfirmed":false,"timestamp":60}"#);
    }
}
