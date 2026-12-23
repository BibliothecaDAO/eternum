use axum::body::Body;
use axum::extract::{ConnectInfo, Request, State};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::response::Response;
use serde_json::{Value, json};
use std::borrow::Cow;
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Instant;

use crate::directory::directory_for_player;
use crate::felt::Felt;
use crate::fold::Stop;
use crate::history_routes::{self, HistoryRoute};
use crate::holdings::{ASPECT_MEMBERS, OWNER};
use crate::live::{Duty, REPLACED, Shared};
use crate::port::Peer;
use crate::query;
use crate::socket::{self, Subscriber};
use crate::subscription::Selection;
use crate::tables::{RouteName, RouteRow, TABLES};
use crate::watch::{SlowAnswer, slow_answer};
use crate::watched::{Watched, unstreamed};
use crate::world::{Refusal, is_finalized};

#[derive(Debug)]
enum Route {
    Manifest,
    Schema(String),
    Health,
    Site(String, String),
    Roster(String, String),
    GiftSeals(String),
    Snapshot(String),
    Entry(String),
    Directory,
    DirectoryUpdates,
    History(HistoryRoute),
    Query(String),
}

fn route_at(name: RouteName, at: &[String]) -> Route {
    let game = || at[0].clone();
    match name {
        RouteName::Manifest => Route::Manifest,
        RouteName::Health => Route::Health,
        RouteName::Schema => Route::Schema(at[0].clone()),
        RouteName::Directory => Route::Directory,
        RouteName::DirectoryUpdates => Route::DirectoryUpdates,
        RouteName::Snapshot => Route::Snapshot(game()),
        RouteName::Entry => Route::Entry(game()),
        RouteName::Query => Route::Query(game()),
        RouteName::AspectMembers => Route::Roster(game(), at[1].clone()),
        RouteName::Site => Route::Site(game(), at[1].clone()),
        RouteName::GiftSeals => Route::GiftSeals(game()),
        RouteName::History => Route::History(HistoryRoute::Events(game())),
        RouteName::Stats => Route::History(HistoryRoute::Stats(game())),
        RouteName::Leaderboard => Route::History(HistoryRoute::Leaderboard(game())),
        RouteName::DayRanks => Route::History(HistoryRoute::DayRanks(game(), at[1].clone())),
        RouteName::Review => Route::History(HistoryRoute::Review(game())),
        RouteName::Stories => Route::History(HistoryRoute::Stories),
    }
}

impl RouteRow {
    fn refuse_unread(&self, pairs: &[(String, String)]) -> Result<(), Response> {
        if let Some(parameters) = &self.parameters {
            refuse_unknown_parameter(pairs, parameters)?;
        }
        refuse_repeated_parameter(pairs, &self.repeated)
    }
}

fn refuse_unknown_parameter(pairs: &[(String, String)], known: &[String]) -> Result<(), Response> {
    match pairs.iter().find(|(name, _)| !known.contains(name)) {
        Some((name, _)) => Err(answer_json(400, json!({ "error": "unknown_parameter", "parameter": name, "parameters": known }))),
        None => Ok(()),
    }
}

fn refuse_repeated_parameter(pairs: &[(String, String)], repeats: &[String]) -> Result<(), Response> {
    let repeated = pairs.iter().enumerate().find(|(position, (name, _))| !repeats.contains(name) && pairs[..*position].iter().any(|(earlier, _)| earlier == name));
    match repeated {
        Some((_, (name, _))) => Err(answer_json(400, json!({ "error": "repeated_parameter", "parameter": name }))),
        None => Ok(()),
    }
}

fn captures(pattern: &str, path: &str) -> Option<Vec<String>> {
    let (expected, given): (Vec<&str>, Vec<&str>) = (pattern.split('/').collect(), path.split('/').collect());
    if expected.len() != given.len() {
        return None;
    }
    let mut captured = Vec::new();
    for (expected, given) in expected.into_iter().zip(given) {
        let matches = match expected.strip_prefix(':') {
            Some("schema") => true,
            Some(_) => !given.is_empty() && given.bytes().all(|byte| byte.is_ascii_digit()),
            None => expected == given,
        };
        if !matches {
            return None;
        }
        if expected.starts_with(':') {
            captured.push(given.to_string());
        }
    }
    Some(captured)
}

fn match_route(path: &str) -> Option<(&'static RouteRow, Route)> {
    TABLES.routes.iter().find_map(|entry| captures(&entry.row.path, path).map(|captured| (&entry.row, route_at(entry.name, &captured))))
}

fn no_route() -> Response {
    answer_json(404, json!({ "error": "not_found", "routes": TABLES.routes.iter().map(|entry| &entry.row.path).collect::<Vec<_>>() }))
}

fn public_headers(builder: axum::http::response::Builder) -> axum::http::response::Builder {
    builder
        .header("access-control-allow-methods", "GET, OPTIONS")
        .header("access-control-allow-origin", "*")
        .header(header::CACHE_CONTROL, "no-store")
}

pub fn body(status: u16, text: String, confirmed: Option<u64>) -> Response {
    let mut builder = public_headers(Response::builder().status(status))
        .header(header::CONTENT_TYPE, "application/json;charset=utf-8");
    if let Some(block) = confirmed {
        builder = builder.header("x-confirmed-block", block.to_string());
    }
    builder.body(Body::from(text)).expect("response")
}

pub fn answer_json(status: u16, value: Value) -> Response {
    body(status, value.to_string(), None)
}

pub fn error(status: u16, message: impl Into<String>) -> Response {
    answer_json(status, json!({ "error": message.into() }))
}

fn refusal(refused: Refusal) -> Response {
    let Refusal::Status(status, value) = refused;
    answer_json(status, value)
}

fn js_number(raw: &str) -> Option<f64> {
    let text = raw.trim();
    if text.is_empty() {
        return Some(0.0);
    }
    if let Some(hex) = text.strip_prefix("0x").or_else(|| text.strip_prefix("0X")) {
        return u64::from_str_radix(hex, 16).ok().map(|value| value as f64);
    }
    if text
        .chars()
        .any(|c| c.is_ascii_alphabetic() && c != 'e' && c != 'E')
    {
        return None;
    }
    text.parse().ok()
}

pub fn page_value(
    query: &HashMap<String, String>,
    name: &str,
    fallback: i64,
    limit: i64,
) -> Option<i64> {
    let Some(raw) = query.get(name) else {
        return Some(fallback);
    };
    let value = js_number(raw)?;
    let (minimum, maximum) = if name == "limit" {
        (1.0, limit as f64)
    } else {
        (0.0, 9_007_199_254_740_991.0)
    };
    (value.fract() == 0.0 && value >= minimum && value <= maximum).then_some(value as i64)
}

fn positive_address(raw: Option<&String>) -> Result<Option<Felt>, ()> {
    let Some(raw) = raw.filter(|raw| !raw.is_empty()) else {
        return Ok(None);
    };
    match Felt::parse(raw.trim()) {
        Some(value) if !value.is_zero() => Ok(Some(value)),
        _ => Err(()),
    }
}

pub fn scope_address(raw: Option<&String>) -> Result<Option<String>, ()> {
    let Some(raw) = raw else { return Ok(None) };
    let hex = raw
        .strip_prefix("0x")
        .or_else(|| raw.strip_prefix("0X"))
        .ok_or(())?;
    if hex.is_empty() || hex.len() > 64 || !hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(());
    }
    let address = Felt::parse(raw).ok_or(())?;
    if address.is_zero() || !address.is_address() {
        return Err(());
    }
    Ok(Some(address.hex()))
}

fn stopped_game(shared: &Shared, path: &str) -> Option<(u32, Stop)> {
    let game = game_number(path.strip_prefix("/games/")?.split('/').next()?)?;
    Some((game, shared.head().world.fold.stops().get(&game)?.clone()))
}

fn stream_game(path: &str) -> Option<&str> {
    path.strip_prefix("/games/").filter(|game| !game.is_empty() && game.bytes().all(|byte| byte.is_ascii_digit()))
}

fn game_number(game: &str) -> Option<u32> {
    game.trim_start_matches('0')
        .parse()
        .ok()
        .or(game.bytes().all(|byte| byte == b'0').then_some(0))
}

fn parse_query(request: &Request) -> (HashMap<String, String>, Vec<(String, String)>) {
    let pairs: Vec<(String, String)> = request
        .uri()
        .query()
        .map(|query| {
            form_urlencoded::parse(query.as_bytes())
                .into_owned()
                .collect()
        })
        .unwrap_or_default();
    let mut first = HashMap::new();
    for (name, value) in &pairs {
        first.entry(name.clone()).or_insert_with(|| value.clone());
    }
    (first, pairs)
}

pub async fn answer(State(shared): State<Arc<Shared>>, ConnectInfo(Peer(peer)): ConnectInfo<Peer>, request: Request) -> Response {
    let started = Instant::now();
    let uri = request.uri().clone();
    let user_agent = request.headers().get(header::USER_AGENT).cloned();
    let caller = shared.queries.caller(peer.ip(), request.headers());
    let mut response = respond(shared.clone(), peer, request).await;
    if *shared.duty.borrow() == Duty::HandedOver {
        response.headers_mut().insert(header::CONNECTION, HeaderValue::from_static("close"));
    }
    let slow = SlowAnswer {
        path: uri.path(),
        query: uri.query(),
        status: response.status().as_u16(),
        elapsed: started.elapsed(),
        user_agent: user_agent.as_ref().and_then(|agent| agent.to_str().ok()),
        caller,
    };
    if let Some(line) = slow_answer(&slow) {
        println!("{line}");
    }
    response
}

fn streamed_scope(shared: &Shared, game: &str, query: &HashMap<String, String>) -> Result<Selection, Response> {
    let unknown = || answer_json(404, json!({ "error": "unknown_game", "game_id": game }));
    let number = game_number(game).filter(|number| shared.head().preconfirmed.has_game(&shared.registry, *number)).ok_or_else(unknown)?;
    let visit = scope_address(query.get("visit")).map_err(|()| {
        public_headers(Response::builder().status(400))
            .header(header::CONTENT_TYPE, "text/plain;charset=utf-8")
            .body(Body::from("Invalid gameplay account"))
            .expect("response")
    })?;
    Ok(Selection { game: number, actor: scope_address(query.get("actor")).ok().flatten(), visit })
}

fn subscriber(shared: &Shared, selection: Selection, query: &HashMap<String, String>, caller: IpAddr) -> Result<Subscriber, Response> {
    let watched = query.get("models").map(|models| watch(models, selection.actor.is_some())).transpose()?;
    let place = shared.places.take(caller).ok_or_else(|| answer_json(429, json!({ "error": "too_many_streams", "limit": TABLES.limits.streams })))?;
    Ok(Subscriber { selection, watched, place })
}

async fn entry_page(shared: Arc<Shared>, game: &str, query: &HashMap<String, String>, caller: IpAddr) -> Response {
    let asked = streamed_scope(&shared, game, query).and_then(|selection| subscriber(&shared, selection, query, caller));
    let Subscriber { selection, watched, place } = match asked {
        Ok(asked) => asked,
        Err(refused) => return refused,
    };
    match shared.entry(&selection, &place).await {
        Ok(messages) => {
            let shown: Vec<Cow<str>> = messages.iter().filter_map(|text| watched.as_ref().map_or(Some(Cow::Borrowed(&**text)), |watched| watched.narrow(text))).collect();
            body(200, format!("[{}]", shown.join(",")), None)
        }
        Err(failure) if is_finalized(&failure) => error(409, "game_finalized"),
        Err(failure) => error(500, failure),
    }
}

async fn respond(shared: Arc<Shared>, peer: SocketAddr, request: Request) -> Response {
    let (query, pairs) = parse_query(&request);
    if scope_address(query.get("actor")).is_err() {
        return public_headers(Response::builder().status(400))
            .header(header::CONTENT_TYPE, "text/plain;charset=utf-8")
            .body(Body::from("Invalid gameplay account"))
            .expect("response");
    }
    if let Some((game, stop)) = stopped_game(&shared, request.uri().path()) {
        return answer_json(503, json!({ "error": "game_stopped", "game_id": game.to_string(), "block": stop.block, "reason": stop.error }));
    }
    if let Some(game) = stream_game(request.uri().path()) {
        let asked = match streamed_scope(&shared, game, &query) {
            Ok(asked) => asked,
            Err(refused) => return refused,
        };
        if request.headers().contains_key(header::UPGRADE) {
            if let Err(refused) = TABLES.stream.refuse_unread(&pairs) {
                return refused;
            }
            if *shared.duty.borrow() == Duty::HandedOver {
                return error(503, REPLACED);
            }
            return match subscriber(&shared, asked, &query, shared.queries.caller(peer.ip(), request.headers())) {
                Ok(subscriber) => socket::upgrade(shared, subscriber, request).await,
                Err(refused) => refused,
            };
        }
    }
    if request.method() == Method::OPTIONS {
        return public_headers(Response::builder().status(StatusCode::NO_CONTENT))
            .body(Body::empty())
            .expect("response");
    }
    let route = if request.method() == Method::GET {
        match_route(request.uri().path())
    } else {
        None
    };
    let Some((entry, route)) = route else {
        return no_route();
    };
    if let Err(refused) = entry.refuse_unread(&pairs) {
        return refused;
    }
    let route = match route {
        Route::DirectoryUpdates => return directory_updates(shared),
        Route::Entry(game) => {
            let caller = shared.queries.caller(peer.ip(), request.headers());
            return entry_page(shared, &game, &query, caller).await;
        }
        Route::History(route) => return history_routes::answer(&shared, route, &(query, pairs)).await,
        Route::Query(game) => {
            let caller = shared.queries.caller(peer.ip(), request.headers());
            return query::answer(shared, game, caller, query).await;
        }
        route => route,
    };
    let shared = shared.clone();
    tokio::task::spawn_blocking(move || route_answer(&shared, route, &query))
        .await
        .unwrap_or_else(|failure| error(500, failure.to_string()))
}

fn route_answer(shared: &Shared, route: Route, query: &HashMap<String, String>) -> Response {
    match route {
        Route::Manifest => body(200, shared.manifest.clone(), None),
        Route::Schema(identity) => match shared.schemas.get(&identity) {
            Some(schema) => body(200, schema.clone(), None),
            None => error(404, "UNKNOWN_RELEASE_SCHEMA"),
        },
        Route::Health => health(shared),
        Route::Site(game, site) => {
            let head = shared.head();
    let world = &head.world;
            match game_number(&game)
                .and_then(|game| world.expedition_site(&shared.registry, game, &site))
            {
                Some(row) => body(200, row, None),
                None => error(404, "unknown_site"),
            }
        }
        Route::Roster(game, aspect) => roster(shared, &game, &aspect, query),
        Route::GiftSeals(game) => gift_seals(shared, &game, query),
        Route::Snapshot(game) => snapshot(shared, &game, query),
        Route::Directory => directory(shared, query),
        Route::DirectoryUpdates | Route::Entry(_) | Route::History(_) | Route::Query(_) => unreachable!("answered before the blocking pool"),
    }
}

fn directory(shared: &Shared, query: &HashMap<String, String>) -> Response {
    let Ok(player) = positive_address(query.get("player")) else {
        return error(400, "Herald directory player must be a positive address");
    };
    let head = shared.head();
    let input = head.directory_input(shared);
    let read = head.directory.directory(&input).and_then(|directory| match player {
        Some(player) => directory_for_player(&input, &directory, player),
        None => Ok((*directory).clone()),
    });
    match read {
        Ok(mut answer) => {
            answer["world_address"] = json!(shared.registry.world.hex());
            answer_json(200, answer)
        }
        Err(message) => {
            eprintln!("{}", json!({ "event": "herald_directory_failed", "error": message, "player": player.map(|player| player.hex()) }));
            error(500, message)
        }
    }
}

const DIRECTORY_CHANGED: &[u8] = b"data: changed\n\n";

fn directory_revision(shared: &Shared) -> Result<String, String> {
    let head = shared.head();
    head.directory.revision(&head.directory_input(shared))
}

fn directory_updates(shared: Arc<Shared>) -> Response {
    let previous = match directory_revision(&shared) {
        Ok(revision) => revision,
        Err(failure) => return error(503, failure),
    };
    let heads = shared.heads.subscribe();
    let changes = futures_util::stream::unfold((shared, heads, previous, true), |(shared, mut heads, mut previous, first)| async move {
        if !first {
            loop {
                tokio::select! {
                    changed = heads.changed() => changed.ok()?,
                    () = shared.handed_over() => return None,
                }
                match directory_revision(&shared) {
                    Ok(current) if current != previous => {
                        previous = current;
                        break;
                    }
                    _ => continue,
                }
            }
        }
        Some((Ok::<_, std::convert::Infallible>(DIRECTORY_CHANGED), (shared, heads, previous, false)))
    });
    public_headers(Response::builder().status(200))
        .header(header::CONTENT_TYPE, "text/event-stream")
        .header("x-accel-buffering", "no")
        .body(Body::from_stream(changes))
        .expect("response")
}

fn health(shared: &Shared) -> Response {
    let head = shared.head();
    let world = &head.world;
    let mut answer = serde_json::Map::new();
    if let Some(halt) = &world.halted {
        answer.insert("ingestion_failure".into(), json!({ "block": halt.block, "transactionHash": halt.transaction_hash, "error": halt.error }));
    }
    if !world.fold.stops().is_empty() {
        answer.insert("stopped_games".into(), json!(world.fold.stops().iter().map(|(game, stop)| (game.to_string(), json!(stop))).collect::<serde_json::Map<_, _>>()));
    }
    answer.insert("confirmed_block".into(), json!(world.confirmed_block));
    answer.insert("decoded_models".into(), json!(shared.registry.models.len()));
    answer.insert("service".into(), json!("herald"));
    let database_failure = shared.database_failure();
    if let Some(error) = &database_failure {
        answer.insert("database_failure".into(), json!(error));
    }
    let healthy = world.halted.is_none() && database_failure.is_none();
    answer.insert("success".into(), json!(healthy));
    answer.insert("undecodable_events".into(), json!(world.undecodable_events));
    answer.insert("node".into(), crate::node::read_node_health());
    let hub = shared.hub.lock();
    answer.insert("acting".into(), hub.acting_health());
    answer.insert("snapshots".into(), hub.snapshot_health());
    drop(hub);
    answer_json(
        if healthy { 200 } else { 503 },
        Value::Object(answer),
    )
}

fn roster(shared: &Shared, game: &str, aspect: &str, query: &HashMap<String, String>) -> Response {
    let Some(aspect) = aspect
        .parse::<i64>()
        .ok()
        .filter(|aspect| TABLES.aspects.contains(aspect))
    else {
        return error(400, "unknown_aspect");
    };
    let limits = &TABLES.limits;
    let (Some(limit), Some(offset)) = (
        page_value(query, "limit", limits.roster_default, limits.roster),
        page_value(query, "offset", 0, limits.roster),
    ) else {
        return error(400, "invalid_roster_page");
    };
    let Some(game) = game_number(game) else {
        return error(404, "no_aspect_race");
    };
    let head = shared.head();
    let world = &head.world;
    let roster = match head.roster(&shared.registry, game, aspect) {
        Ok(roster) => roster,
        Err(message) => return error(503, message),
    };
    let Some(members) = roster.as_ref() else {
        return error(404, "no_aspect_race");
    };
    let start = (offset as usize).min(members.len());
    let end = start.saturating_add(limit as usize).min(members.len());
    let answer = json!({
        "game_id": game.to_string(),
        "aspect": aspect,
        "total": members.len(),
        "limit": limit,
        "offset": offset,
        "members": &members[start..end],
    });
    body(200, answer.to_string(), Some(world.confirmed_block))
}

fn gift_seals(shared: &Shared, game: &str, query: &HashMap<String, String>) -> Response {
    let Ok(buyer) = positive_address(query.get("buyer")) else {
        return error(400, "invalid_buyer");
    };
    let head = shared.head();
    let world = &head.world;
    let Some(game) = game_number(game) else {
        return error(400, "invalid_game");
    };
    body(
        200,
        world.gift_seals(&shared.registry, game, buyer).to_string(),
        Some(world.confirmed_block),
    )
}

fn named_models(models: &str) -> Vec<String> {
    models.split(',').map(str::trim).filter(|model| !model.is_empty()).map(str::to_string).collect()
}

fn watch(models: &str, has_actor: bool) -> Result<Watched, Response> {
    let models = named_models(models);
    if models.is_empty() {
        return Err(error(400, "stream_models_required"));
    }
    let unstreamed = unstreamed(&models, has_actor);
    if !unstreamed.is_empty() {
        return Err(error(400, format!("Unknown stream models: {}", unstreamed.join(", "))));
    }
    Ok(Watched::new(models))
}

fn snapshot(shared: &Shared, game: &str, query: &HashMap<String, String>) -> Response {
    let models = query.get("models").map(|models| named_models(models)).unwrap_or_default();
    let actor = query
        .get("actor")
        .filter(|actor| !actor.is_empty())
        .map(String::as_str);
    let owner = query.get(OWNER).map(String::as_str);
    let aspect_members = match query.get(ASPECT_MEMBERS).map(String::as_str) {
        None => false,
        Some("" | "true") => true,
        Some(_) => return error(400, "invalid_aspect_members"),
    };
    let Some(game) = game_number(game) else {
        return error(400, "invalid_game");
    };
    let head = shared.head();
    let world = &head.world;
    match world.snapshot(&shared.registry, game, &models, actor, owner, aspect_members) {
        Ok(text) => body(200, text, None),
        Err(refused) => refusal(refused),
    }
}

#[cfg(test)]
mod tests {
    use super::match_route;
    use crate::tables::TABLES;

    #[test]
    fn every_route_of_the_table_is_answered_by_its_own_handler() {
        let answered: Vec<(&str, String)> = TABLES
            .routes
            .iter()
            .map(|entry| {
                let mut places = 6..;
                let asked: Vec<String> = entry
                    .row
                    .path
                    .split('/')
                    .map(|part| if part.starts_with(':') { places.next().unwrap().to_string() } else { part.to_owned() })
                    .collect();
                let (row, route) = match_route(&asked.join("/")).unwrap_or_else(|| panic!("{} is not answered", entry.row.path));
                assert_eq!(row.path, entry.row.path);
                (entry.row.path.as_str(), format!("{route:?}"))
            })
            .collect();
        let expected = [
            ("/manifest", "Manifest"),
            ("/health", "Health"),
            ("/schemas/:schema", r#"Schema("6")"#),
            ("/games", "Directory"),
            ("/games/updates", "DirectoryUpdates"),
            ("/games/:id/snapshot", r#"Snapshot("6")"#),
            ("/games/:id/entry", r#"Entry("6")"#),
            ("/games/:id/query", r#"Query("6")"#),
            ("/games/:id/aspects/:aspect_id/members", r#"Roster("6", "7")"#),
            ("/games/:id/sites/:entity_id", r#"Site("6", "7")"#),
            ("/games/:id/gift-seals", r#"GiftSeals("6")"#),
            ("/games/:id/history", r#"History(Events("6"))"#),
            ("/games/:id/stats", r#"History(Stats("6"))"#),
            ("/games/:id/leaderboard", r#"History(Leaderboard("6"))"#),
            ("/games/:id/days/:day/ranks", r#"History(DayRanks("6", "7"))"#),
            ("/games/:id/review/snapshot", r#"History(Review("6"))"#),
            ("/history/story-events", "History(Stories)"),
        ];
        assert_eq!(answered, expected.map(|(path, route)| (path, route.to_owned())));
    }
}
