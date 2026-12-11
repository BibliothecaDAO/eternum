use std::collections::hash_map::RandomState;
use std::future::Future;
use std::hash::BuildHasher;
use std::net::IpAddr;
use std::sync::LazyLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde_json::{Value, json};

use crate::tables::TABLES;

const KINDS: [DiffKind; 2] = [DiffKind::Preconfirmed, DiffKind::Confirmed];
static CALLER_SALT: LazyLock<RandomState> = LazyLock::new(RandomState::new);

fn milliseconds(duration: Duration) -> u64 {
    duration.as_millis() as u64
}

#[derive(Clone, Copy, PartialEq)]
enum DiffKind {
    Preconfirmed,
    Confirmed,
}

impl DiffKind {
    fn name(self) -> &'static str {
        match self {
            DiffKind::Preconfirmed => "preconfirmed",
            DiffKind::Confirmed => "confirmed",
        }
    }
}

pub struct SlowAnswer<'a> {
    pub path: &'a str,
    pub query: Option<&'a str>,
    pub status: u16,
    pub elapsed: Duration,
    pub user_agent: Option<&'a str>,
    pub caller: IpAddr,
}

pub fn slow_answer(answer: &SlowAnswer) -> Option<Value> {
    (milliseconds(answer.elapsed) >= TABLES.watch.slow_answer_ms).then(|| {
        json!({
            "event": TABLES.watch.events.http_slow,
            "path": answer.path,
            "query": answer.query.map(|query| format!("?{query}")).unwrap_or_default(),
            "status": answer.status,
            "durationMs": milliseconds(answer.elapsed),
            "userAgent": answer.user_agent,
            "caller": format!("{:016x}", CALLER_SALT.hash_one(answer.caller))[..12].to_string(),
        })
    })
}

#[derive(Clone, Copy)]
pub enum Phase {
    Fold,
    Publish,
    Overlay,
}

pub struct HeadPhases {
    started: Instant,
    spent: [AtomicU64; 3],
    io: AtomicU64,
}

impl HeadPhases {
    pub fn start() -> HeadPhases {
        HeadPhases { started: Instant::now(), spent: Default::default(), io: AtomicU64::new(0) }
    }

    pub fn time<T>(&self, phase: Phase, run: impl FnOnce() -> T) -> T {
        let began = Instant::now();
        let value = run();
        self.add(&self.spent[phase as usize], began);
        value
    }

    pub async fn phase<T>(&self, phase: Phase, run: impl Future<Output = T>) -> T {
        let began = Instant::now();
        let value = run.await;
        self.add(&self.spent[phase as usize], began);
        value
    }

    pub async fn io<T>(&self, io: impl Future<Output = T>) -> T {
        let began = Instant::now();
        let value = io.await;
        self.add(&self.io, began);
        value
    }

    pub async fn wait<T>(&self, phase: Phase, io: impl Future<Output = T>) -> T {
        self.phase(phase, self.io(io)).await
    }

    pub fn elapsed(&self) -> Duration {
        self.started.elapsed()
    }

    fn add(&self, counter: &AtomicU64, began: Instant) {
        counter.fetch_add(began.elapsed().as_nanos() as u64, Ordering::Relaxed);
    }

    fn split(&self, elapsed: Duration) -> Value {
        let spent = |counter: &AtomicU64| Duration::from_nanos(counter.load(Ordering::Relaxed));
        let io = spent(&self.io);
        json!({
            "foldMs": milliseconds(spent(&self.spent[Phase::Fold as usize])),
            "publishMs": milliseconds(spent(&self.spent[Phase::Publish as usize])),
            "overlayMs": milliseconds(spent(&self.spent[Phase::Overlay as usize])),
            "ioMs": milliseconds(io),
            "loopMs": milliseconds(elapsed.saturating_sub(io)),
        })
    }
}

#[derive(Default)]
struct Window {
    count: u64,
    samples: Vec<Duration>,
    invariant_violations: u64,
}

#[derive(Default)]
struct Windows {
    started: Option<Instant>,
    kinds: [Window; 2],
}

#[derive(Default)]
pub struct DiffLatency {
    windows: Mutex<Windows>,
}

impl DiffLatency {
    pub fn record_receipt(&self, elapsed: Duration) {
        self.print(self.lines(DiffKind::Preconfirmed, elapsed, 0, None, Instant::now()));
    }

    pub fn record_head(&self, phases: &HeadPhases, invariant_violations: u64) {
        let elapsed = phases.elapsed();
        self.print(self.lines(DiffKind::Confirmed, elapsed, invariant_violations, Some(phases.split(elapsed)), Instant::now()));
    }

    fn print(&self, lines: Vec<Value>) {
        for line in lines {
            println!("{line}");
        }
    }

    fn lines(&self, kind: DiffKind, elapsed: Duration, invariant_violations: u64, split: Option<Value>, now: Instant) -> Vec<Value> {
        let watch = &TABLES.watch;
        let mut lines = Vec::new();
        if milliseconds(elapsed) > watch.slow_diff_ms {
            let mut line = json!({ "durationMs": milliseconds(elapsed), "event": watch.events.diff_slow, "kind": kind.name() });
            if let (Some(Value::Object(split)), Value::Object(fields)) = (split, &mut line) {
                fields.extend(split);
            }
            lines.push(line);
        }
        let mut windows = self.windows.lock();
        let started = *windows.started.get_or_insert(now);
        let window = &mut windows.kinds[KINDS.iter().position(|known| *known == kind).expect("a listed kind")];
        window.count += 1;
        window.invariant_violations += invariant_violations;
        if window.samples.len() < watch.samples_per_window {
            window.samples.push(elapsed);
        }
        let open = now.duration_since(started);
        if milliseconds(open) < watch.digest_window_ms {
            return lines;
        }
        let closed = std::mem::take(&mut *windows);
        windows.started = Some(now);
        lines.extend(KINDS.iter().zip(closed.kinds).map(|(kind, window)| digest(*kind, window, open)));
        lines
    }
}

fn digest(kind: DiffKind, mut window: Window, open: Duration) -> Value {
    let mut line = json!({
        "count": window.count,
        "event": TABLES.watch.events.digest,
        "kind": kind.name(),
        "windowMs": milliseconds(open),
    });
    if window.invariant_violations > 0 {
        line["invariantViolations"] = json!(window.invariant_violations);
    }
    if window.samples.is_empty() {
        return line;
    }
    window.samples.sort();
    let rank = |quantile: f64| milliseconds(window.samples[(quantile * window.samples.len() as f64).ceil() as usize - 1]);
    line["maxMs"] = json!(milliseconds(*window.samples.last().expect("a sample")));
    line["p50Ms"] = json!(rank(0.5));
    line["p95Ms"] = json!(rank(0.95));
    line
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    const MS: fn(u64) -> Duration = Duration::from_millis;

    fn keys(line: &Value) -> BTreeSet<String> {
        line.as_object().expect("an object").keys().cloned().collect()
    }

    fn fields(names: &[String], extra: &[&str]) -> BTreeSet<String> {
        names.iter().cloned().chain(extra.iter().map(|name| name.to_string())).collect()
    }

    #[test]
    fn a_slow_diff_is_logged_at_once_with_the_heads_split() {
        let watch = &TABLES.watch;
        let latency = DiffLatency::default();
        let now = Instant::now();
        assert_eq!(latency.lines(DiffKind::Preconfirmed, MS(150), 0, None, now), Vec::<Value>::new());
        let receipt = latency.lines(DiffKind::Preconfirmed, MS(250), 0, None, now);
        assert_eq!(receipt, vec![json!({ "durationMs": 250, "event": "herald_diff_slow", "kind": "preconfirmed" })]);
        assert_eq!(keys(&receipt[0]), fields(&watch.diff_slow_fields, &[]));
        let phases = HeadPhases::start();
        let head = latency.lines(DiffKind::Confirmed, MS(300), 0, Some(phases.split(MS(300))), now);
        let split: Vec<String> = watch.diff_slow_fields.iter().chain(&watch.head_split_fields).cloned().collect();
        assert_eq!(keys(&head[0]), fields(&split, &[]));
        assert_eq!((head[0]["loopMs"].clone(), head[0]["ioMs"].clone()), (json!(300), json!(0)));
    }

    #[test]
    fn the_diff_kinds_are_the_typescript_heralds() {
        let names: BTreeSet<String> = KINDS.iter().map(|kind| kind.name().to_string()).collect();
        assert_eq!(names, fields(&TABLES.watch.diff_kinds, &[]));
    }

    #[test]
    fn a_window_closes_with_a_digest_per_kind() {
        let latency = DiffLatency::default();
        let opened = Instant::now();
        for millis in [10, 20, 30, 40] {
            latency.lines(DiffKind::Preconfirmed, MS(millis), 0, None, opened);
        }
        let lines = latency.lines(DiffKind::Preconfirmed, MS(50), 2, None, opened + Duration::from_secs(61));
        assert_eq!(
            lines,
            vec![
                json!({ "count": 5, "event": "herald_diff_latency_digest", "kind": "preconfirmed", "windowMs": 61_000, "invariantViolations": 2, "maxMs": 50, "p50Ms": 30, "p95Ms": 50 }),
                json!({ "count": 0, "event": "herald_diff_latency_digest", "kind": "confirmed", "windowMs": 61_000 }),
            ]
        );
        assert_eq!(keys(&lines[0]), fields(&TABLES.watch.digest_fields, &[]));
        assert_eq!(latency.lines(DiffKind::Preconfirmed, MS(10), 0, None, opened + Duration::from_secs(62)), Vec::<Value>::new());
    }

    #[test]
    fn an_answer_over_two_hundred_ms_is_logged_with_the_typescript_heralds_fields() {
        let answer = |elapsed| SlowAnswer {
            path: "/games/1/snapshot",
            query: Some("models=Structure"),
            status: 200,
            elapsed,
            user_agent: Some("bot"),
            caller: "203.0.113.7".parse().expect("an address"),
        };
        assert_eq!(slow_answer(&answer(MS(199))), None);
        let line = slow_answer(&answer(MS(240))).expect("a slow answer");
        assert_eq!(keys(&line), fields(&TABLES.watch.http_slow_fields, &[]));
        let caller = line["caller"].as_str().expect("a caller").to_string();
        assert_eq!(caller.len(), 12);
        assert_eq!(
            line,
            json!({ "event": "herald_http_slow", "path": "/games/1/snapshot", "query": "?models=Structure", "status": 200, "durationMs": 240, "userAgent": "bot", "caller": caller })
        );
    }
}
