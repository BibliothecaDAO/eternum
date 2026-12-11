use std::collections::hash_map::RandomState;
use std::hash::BuildHasher;
use std::net::IpAddr;
use std::sync::LazyLock;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde_json::{Value, json};

const SLOW: Duration = Duration::from_millis(200);
const DIGEST_WINDOW: Duration = Duration::from_secs(60);
const SAMPLES_PER_WINDOW: usize = 2_048;
const KINDS: [DiffKind; 2] = [DiffKind::Preconfirmed, DiffKind::Confirmed];
static CALLER_SALT: LazyLock<RandomState> = LazyLock::new(RandomState::new);

#[derive(Clone, Copy, PartialEq)]
pub enum DiffKind {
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
    (answer.elapsed >= SLOW).then(|| {
        json!({
            "event": "herald_http_slow",
            "path": answer.path,
            "query": answer.query.map(|query| format!("?{query}")).unwrap_or_default(),
            "status": answer.status,
            "durationMs": answer.elapsed.as_millis() as u64,
            "userAgent": answer.user_agent,
            "caller": format!("{:016x}", CALLER_SALT.hash_one(answer.caller))[..12].to_string(),
        })
    })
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
    pub fn record(&self, kind: DiffKind, elapsed: Duration, invariant_violations: u64) {
        for line in self.lines(kind, elapsed, invariant_violations, Instant::now()) {
            println!("{line}");
        }
    }

    fn lines(&self, kind: DiffKind, elapsed: Duration, invariant_violations: u64, now: Instant) -> Vec<Value> {
        let mut lines = Vec::new();
        if elapsed > SLOW {
            lines.push(json!({ "durationMs": elapsed.as_millis() as u64, "event": "herald_diff_slow", "kind": kind.name() }));
        }
        let mut windows = self.windows.lock();
        let started = *windows.started.get_or_insert(now);
        let window = &mut windows.kinds[KINDS.iter().position(|known| *known == kind).expect("a listed kind")];
        window.count += 1;
        window.invariant_violations += invariant_violations;
        if window.samples.len() < SAMPLES_PER_WINDOW {
            window.samples.push(elapsed);
        }
        let open = now.duration_since(started);
        if open < DIGEST_WINDOW {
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
        "event": "herald_diff_latency_digest",
        "kind": kind.name(),
        "windowMs": open.as_millis() as u64,
    });
    if window.invariant_violations > 0 {
        line["invariantViolations"] = json!(window.invariant_violations);
    }
    if window.samples.is_empty() {
        return line;
    }
    window.samples.sort();
    let rank = |quantile: f64| window.samples[(quantile * window.samples.len() as f64).ceil() as usize - 1].as_millis() as u64;
    line["maxMs"] = json!(window.samples.last().expect("a sample").as_millis() as u64);
    line["p50Ms"] = json!(rank(0.5));
    line["p95Ms"] = json!(rank(0.95));
    line
}

#[cfg(test)]
mod tests {
    use super::*;

    const MS: fn(u64) -> Duration = Duration::from_millis;

    #[test]
    fn a_slow_diff_is_logged_at_once() {
        let latency = DiffLatency::default();
        let now = Instant::now();
        assert_eq!(latency.lines(DiffKind::Confirmed, MS(150), 0, now), Vec::<Value>::new());
        assert_eq!(
            latency.lines(DiffKind::Confirmed, MS(250), 0, now),
            vec![json!({ "durationMs": 250, "event": "herald_diff_slow", "kind": "confirmed" })]
        );
    }

    #[test]
    fn a_window_closes_with_a_digest_per_kind() {
        let latency = DiffLatency::default();
        let opened = Instant::now();
        for millis in [10, 20, 30, 40] {
            latency.lines(DiffKind::Preconfirmed, MS(millis), 0, opened);
        }
        let lines = latency.lines(DiffKind::Preconfirmed, MS(50), 2, opened + Duration::from_secs(61));
        assert_eq!(
            lines,
            vec![
                json!({ "count": 5, "event": "herald_diff_latency_digest", "kind": "preconfirmed", "windowMs": 61_000, "invariantViolations": 2, "maxMs": 50, "p50Ms": 30, "p95Ms": 50 }),
                json!({ "count": 0, "event": "herald_diff_latency_digest", "kind": "confirmed", "windowMs": 61_000 }),
            ]
        );
        assert_eq!(latency.lines(DiffKind::Preconfirmed, MS(10), 0, opened + Duration::from_secs(62)), Vec::<Value>::new());
    }

    #[test]
    fn an_answer_over_two_hundred_ms_is_logged_with_its_request() {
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
        let caller = line["caller"].as_str().expect("a caller").to_string();
        assert_eq!(caller.len(), 12);
        assert_ne!(caller, "203.0.113.7");
        assert_eq!(
            line,
            json!({ "event": "herald_http_slow", "path": "/games/1/snapshot", "query": "?models=Structure", "status": 200, "durationMs": 240, "userAgent": "bot", "caller": caller })
        );
    }
}
