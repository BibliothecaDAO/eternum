use axum::http::{HeaderMap, HeaderValue, header};
use axum::response::Response;
use serde_json::json;
use std::collections::HashMap;
use std::net::IpAddr;
use std::ops::Bound;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::Semaphore;

use crate::decode::row_key;
use crate::felt::Felt;
use crate::http::{answer_json, body, error};
use crate::live::Shared;
use crate::schema::{Registry, Scope as ModelScope};
use crate::scope;
use crate::world::{Refusal, World, write_rows};

const PAGE_DEFAULT: usize = 100;
const PAGE_LIMIT: usize = 500;
const WORKERS: usize = 2;
const REQUESTS_PER_SECOND: f64 = 20.0;
const ROWS_PER_SECOND: f64 = 5_000.0;
const CALLERS_HELD: usize = 10_000;

pub struct Queries {
    trusted_proxy: Option<IpAddr>,
    workers: Semaphore,
    budgets: parking_lot::Mutex<HashMap<IpAddr, Budget>>,
}

struct Budget {
    requests: f64,
    rows: f64,
    at: Instant,
}

impl Budget {
    fn full(now: Instant) -> Budget {
        Budget { requests: REQUESTS_PER_SECOND, rows: ROWS_PER_SECOND, at: now }
    }

    fn refill(&mut self, now: Instant) {
        let seconds = now.duration_since(self.at).as_secs_f64();
        self.requests = (self.requests + seconds * REQUESTS_PER_SECOND).min(REQUESTS_PER_SECOND);
        self.rows = (self.rows + seconds * ROWS_PER_SECOND).min(ROWS_PER_SECOND);
        self.at = now;
    }

    fn is_full(&self) -> bool {
        self.requests >= REQUESTS_PER_SECOND && self.rows >= ROWS_PER_SECOND
    }

    fn wait_seconds(&self) -> Option<u64> {
        let requests = (1.0 - self.requests).max(0.0) / REQUESTS_PER_SECOND;
        let rows = (-self.rows).max(0.0) / ROWS_PER_SECOND;
        let wait = requests.max(rows);
        (wait > 0.0).then(|| wait.ceil() as u64)
    }
}

impl Queries {
    pub fn new(trusted_proxy: Option<IpAddr>) -> Queries {
        Queries { trusted_proxy, workers: Semaphore::new(WORKERS), budgets: Default::default() }
    }

    pub fn caller(&self, peer: IpAddr, headers: &HeaderMap) -> IpAddr {
        let peer = peer.to_canonical();
        let forwarded = || headers.get("x-forwarded-for")?.to_str().ok()?.rsplit(',').next()?.trim().parse::<IpAddr>().ok();
        match self.trusted_proxy {
            Some(proxy) if proxy == peer => forwarded().unwrap_or(peer),
            _ => peer,
        }
    }

    fn admit(&self, caller: IpAddr) -> Result<(), u64> {
        let now = Instant::now();
        let mut budgets = self.budgets.lock();
        if budgets.len() >= CALLERS_HELD {
            budgets.retain(|_, budget| {
                budget.refill(now);
                !budget.is_full()
            });
        }
        let budget = budgets.entry(caller).or_insert_with(|| Budget::full(now));
        budget.refill(now);
        if let Some(wait) = budget.wait_seconds() {
            return Err(wait);
        }
        budget.requests -= 1.0;
        Ok(())
    }

    fn charge(&self, caller: IpAddr, rows: usize) {
        if let Some(budget) = self.budgets.lock().get_mut(&caller) {
            budget.rows -= rows as f64;
        }
    }
}

pub async fn answer(shared: Arc<Shared>, game: String, caller: IpAddr, query: HashMap<String, String>) -> Response {
    if let Err(wait) = shared.queries.admit(caller) {
        return too_many(wait);
    }
    let Ok(_worker) = shared.queries.workers.acquire().await else {
        return error(503, "query_workers_closed");
    };
    let reader = shared.clone();
    let page = tokio::task::spawn_blocking(move || read_page(&reader, &game, &query)).await;
    match page {
        Ok(Ok(page)) => {
            shared.queries.charge(caller, page.rows);
            body(200, page.json, Some(page.block))
        }
        Ok(Err(Refusal::Status(status, refusal))) => answer_json(status, refusal),
        Err(failure) => error(500, failure.to_string()),
    }
}

fn too_many(wait: u64) -> Response {
    let mut response = answer_json(429, json!({ "error": "query_budget_spent", "retry_after": wait }));
    response.headers_mut().insert(header::RETRY_AFTER, HeaderValue::from(wait));
    response
}

struct Page {
    json: String,
    rows: usize,
    block: u64,
}

struct Plan {
    model: usize,
    owner: u32,
    lower: String,
    matches: Matches,
    index: Option<String>,
    after: Option<String>,
    limit: usize,
}

enum Matches {
    Every,
    Key(String),
    Under(String),
}

impl Matches {
    fn holds(&self, key: &str) -> bool {
        match self {
            Matches::Every => true,
            Matches::Key(exact) => key == exact,
            Matches::Under(prefix) => key.starts_with(prefix.as_str()),
        }
    }
}

fn read_page(shared: &Shared, game: &str, query: &HashMap<String, String>) -> Result<Page, Refusal> {
    let head = shared.head();
    let world = &head.world;
    let game = game.parse::<u32>().map_err(|_| refusal(400, json!({ "error": "unknown_game" })))?;
    let plan = plan(&shared.registry, game, query)?;
    world.refuse_evicted(&shared.registry, game, &[plan.model]).map_err(|message| {
        refusal(409, json!({ "error": "game_finalized", "game_id": game.to_string(), "message": message }))
    })?;
    Ok(page(world, &plan))
}

fn plan(registry: &Registry, game: u32, query: &HashMap<String, String>) -> Result<Plan, Refusal> {
    let name = query.get("model").ok_or_else(|| refusal(400, json!({ "error": "query_model_required" })))?;
    let model = registry.model(name).ok_or_else(|| refusal(400, json!({ "error": "unknown_query_model", "model": name })))?;
    if !scope::is_queryable(name) {
        return Err(refusal(400, json!({ "error": "model_not_queryable", "model": name })));
    }
    let game_scoped = registry.models[model].scope == ModelScope::Game;
    let keys: Vec<&str> = registry.models[model]
        .keys
        .iter()
        .map(|member| member.name.as_str())
        .filter(|key| !(game_scoped && *key == "game_id"))
        .collect();
    let fields = scope::index_fields(name);
    let mut given: Vec<(usize, Felt)> = Vec::new();
    let mut index = None;
    for (field, value) in query.iter().filter(|(field, _)| !matches!(field.as_str(), "model" | "after" | "limit")) {
        let value = Felt::parse(value).ok_or_else(|| refusal(400, json!({ "error": "invalid_query_value", "field": field })))?;
        if let Some(position) = keys.iter().position(|key| key == field) {
            given.push((position, value));
        } else if let Some((_, set)) = fields.iter().find(|(indexed, _)| indexed == field) {
            if index.replace(format!("{set}:{}", value.decimal())).is_some() {
                return Err(refusal(400, json!({ "error": "query_one_index_field", "fields": fields.iter().map(|(field, _)| field).collect::<Vec<_>>() })));
            }
        } else {
            return Err(refusal(400, json!({ "error": "query_filter_not_indexed", "field": field, "keys": keys, "fields": fields.iter().map(|(field, _)| field).collect::<Vec<_>>() })));
        }
    }
    given.sort_by_key(|(position, _)| *position);
    if given.iter().enumerate().any(|(order, (position, _))| order != *position) {
        return Err(refusal(400, json!({ "error": "query_filter_not_key_prefix", "keys": keys })));
    }
    let mut felts: Vec<Felt> = if game_scoped { vec![Felt::from_u64(game as u64)] } else { Vec::new() };
    felts.extend(given.iter().map(|(_, value)| *value));
    let matches = match (given.len(), felts.is_empty()) {
        (_, true) => Matches::Every,
        (count, false) if count == keys.len() => Matches::Key(row_key(&felts).map_err(|message| refusal(400, json!({ "error": message })))?),
        _ => Matches::Under(format!("{}:", row_key(&felts).map_err(|message| refusal(400, json!({ "error": message })))?)),
    };
    let lower = match &matches {
        Matches::Every => String::new(),
        Matches::Key(key) | Matches::Under(key) => key.clone(),
    };
    Ok(Plan {
        model,
        owner: if game_scoped { game } else { 0 },
        lower,
        matches,
        index,
        after: query.get("after").cloned(),
        limit: page_limit(query.get("limit"))?,
    })
}

fn page_limit(limit: Option<&String>) -> Result<usize, Refusal> {
    match limit {
        None => Ok(PAGE_DEFAULT),
        Some(text) => text
            .parse::<usize>()
            .ok()
            .filter(|limit| (1..=PAGE_LIMIT).contains(limit))
            .ok_or_else(|| refusal(400, json!({ "error": "invalid_query_limit", "limit": PAGE_LIMIT }))),
    }
}

fn page(world: &World, plan: &Plan) -> Page {
    let start = match &plan.after {
        Some(after) if after.as_str() >= plan.lower.as_str() => Bound::Excluded(after.as_str()),
        _ => Bound::Included(plan.lower.as_str()),
    };
    let fold = &world.fold;
    let keys: Vec<&Arc<str>> = match &plan.index {
        Some(index) => fold.indexed_keys(plan.model, plan.owner, index, start).take_while(|key| plan.matches.holds(key)).take(plan.limit + 1).collect(),
        None => fold.table_keys(plan.model, plan.owner, start).take_while(|key| plan.matches.holds(key)).take(plan.limit + 1).collect(),
    };
    let next = (keys.len() > plan.limit).then(|| keys[plan.limit - 1].to_string());
    let rows: Vec<_> = keys.iter().take(plan.limit).filter_map(|key| fold.current(plan.model, plan.owner, key)).collect();
    let mut json = format!("{{\"block\":{},\"rows\":", world.confirmed_block);
    write_rows(&mut json, rows.iter().copied());
    json.push_str(",\"next\":");
    json.push_str(&serde_json::to_string(&next).expect("cursor"));
    json.push('}');
    Page { json, rows: rows.len(), block: world.confirmed_block }
}

fn refusal(status: u16, body: serde_json::Value) -> Refusal {
    Refusal::Status(status, body)
}
