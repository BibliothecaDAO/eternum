use axum::http::{HeaderValue, header};
use axum::response::Response;
use serde_json::{Value, json};
use std::collections::HashMap;

use crate::felt::Felt;
use crate::frontier;
use crate::history::{Cursor, HistoryQuery, ReviewError};
use crate::http::{answer_json, body, error, page_value};
use crate::live::Shared;
use crate::race::race_goal;
use crate::schema::{FrontierSchema, Registry, STORY_EVENT};
use crate::tables::TABLES;

#[derive(Debug)]
pub enum HistoryRoute {
    Events(String),
    Stories,
    Stats(String),
    Review(String),
    DayRanks(String, String),
    Leaderboard(String),
}

type Query = (HashMap<String, String>, Vec<(String, String)>);

pub async fn answer(shared: &Shared, route: HistoryRoute, query: &Query) -> Response {
    match route {
        HistoryRoute::Events(game) => match events(shared, &decimal(&game), query).await {
            Ok(page) => answer_json(200, page),
            Err(message) => error(400, message),
        },
        HistoryRoute::Stories => stories(shared, &query.0).await,
        HistoryRoute::Stats(game) => stats(shared, &decimal(&game)).await,
        HistoryRoute::Review(game) => review(shared, &decimal(&game), &query.0).await,
        HistoryRoute::DayRanks(game, day) => day_ranks(shared, &decimal(&game), &day).await,
        HistoryRoute::Leaderboard(game) => leaderboard(shared, &decimal(&game)).await,
    }
}

async fn review(shared: &Shared, game: &str, query: &HashMap<String, String>) -> Response {
    let selection = |name: &str| query.get(name).map(String::as_str);
    match shared.history.review_snapshot(game, selection("actor"), selection("visit")).await {
        Ok(Some(snapshot)) => body(200, snapshot, None),
        Ok(None) => error(404, "review_snapshot_not_frozen"),
        Err(ReviewError::Scope(message)) => error(400, message),
        Err(ReviewError::Store(message)) => error(500, message),
    }
}

fn decimal(game: &str) -> String {
    Felt::parse(game).expect("route games are digits").decimal()
}

async fn leaderboard(shared: &Shared, game: &str) -> Response {
    let head = shared.head();
    let Ok(game) = game.parse::<u32>() else { return error(503, format!("Missing native SliceRules for game {game}")) };
    let world = &head.world;
    if race_goal(&world.fold, &shared.registry, game).is_some() {
        return error(404, "season_one_ranks_aspects");
    }
    match frontier::leaderboard(&shared.history, &world.fold, &shared.registry, game, world.confirmed_block, is_undecodable(shared)).await {
        Ok(board) => body(200, board.to_string(), Some(world.confirmed_block)),
        Err(message) => error(503, message),
    }
}

fn is_undecodable(shared: &Shared) -> bool {
    shared.worlds().ingestion_failure("frontier").is_some()
}

async fn events(shared: &Shared, game: &str, (first, pairs): &Query) -> Result<Value, String> {
    let aspect_owners = match first.get("aspect") {
        Some(aspect) => Some(aspect_owners(shared, game, aspect)?),
        None => None,
    };
    let page = shared.history.events(&history_query(&shared.registry, game, first, pairs, aspect_owners.clone())?).await?;
    Ok(match aspect_owners {
        Some(owners) => {
            let mut page = page;
            page["owners"] = json!(owners);
            page
        }
        None => page,
    })
}

fn aspect_owners(shared: &Shared, game: &str, aspect: &str) -> Result<Vec<String>, String> {
    let aspect = aspect.trim().parse::<i64>().ok().filter(|aspect| TABLES.aspects.contains(aspect));
    let aspect = aspect.ok_or("Herald history aspect must be one of the Aspects")?;
    let Ok(game) = game.parse::<u32>() else { return Ok(Vec::new()) };
    let roster = shared.head().roster(&shared.registry, game, aspect)?;
    Ok(roster.as_ref().iter().flatten().map(|member| member.owner.clone()).collect())
}

fn refuse_unrecorded(registry: &Registry, model: Option<&str>, story: Option<&str>) -> Result<(), String> {
    if let Some(model) = model.filter(|model| !registry.records(model)) {
        return Err(format!("Herald history holds no {model}"));
    }
    let Some(story) = story else { return Ok(()) };
    if let Some(model) = model.filter(|model| *model != STORY_EVENT) {
        return Err(format!("Herald history story does not narrow {model}, only {STORY_EVENT}"));
    }
    if !registry.tells(story) {
        return Err(format!("Herald history holds no story {story}"));
    }
    Ok(())
}

fn history_query(registry: &Registry, game: &str, first: &HashMap<String, String>, pairs: &[(String, String)], aspect_owners: Option<Vec<String>>) -> Result<HistoryQuery, String> {
    let before = first.get("before").map(|before| Cursor::parse(before).ok_or("Invalid story cursor")).transpose()?;
    let limits = &TABLES.limits;
    let limit = page_value(first, "limit", limits.history_default, limits.history)
        .ok_or_else(|| format!("Herald history limit must be an integer from 1 to {}", limits.history))?;
    let named = |name: &str| first.get(name).filter(|value| !value.is_empty()).cloned();
    let (model, story) = (named("model"), named("story"));
    refuse_unrecorded(registry, model.as_deref(), story.as_deref())?;
    if ["aspect", "owner", "entity_id"].iter().filter(|name| first.contains_key(**name)).count() > 1 {
        return Err("Herald history narrows by one of aspect, owner and entity_id".into());
    }
    let owners = match aspect_owners {
        Some(owners) => Some(owners),
        None if first.contains_key("owner") => Some(pairs.iter().filter(|(name, _)| name == "owner").map(|(_, owner)| big_int(owner).map(|owner| owner.hex())).collect::<Result<_, _>>()?),
        None => None,
    };
    let entity = named("entity_id").map(|entity| big_int(&entity).map(|entity| entity.decimal())).transpose()?;
    let subjects = owners.or(entity.map(|entity| vec![entity]));
    Ok(HistoryQuery { game: game.to_string(), model, story, subjects, before, limit })
}

fn big_int(text: &str) -> Result<Felt, String> {
    if text.trim().is_empty() {
        return Ok(Felt::from_u64(0));
    }
    Felt::parse(text).ok_or_else(|| "Failed to parse String to BigInt".to_string())
}

async fn stories(shared: &Shared, query: &HashMap<String, String>) -> Response {
    if is_undecodable(shared) {
        return error(503, "story_history_unavailable");
    }
    let after = match query.get("after").map(|after| Cursor::parse(after)) {
        Some(None) => return error(400, "invalid_story_cursor"),
        Some(cursor) => cursor,
        None => None,
    };
    let Some(limit) = page_value(query, "limit", TABLES.limits.history_default, TABLES.limits.history) else {
        return error(400, "invalid_story_cursor");
    };
    let head = shared.head();
    let mut through = head.world.confirmed_block;
    for stop in head.world.fold.stops().values() {
        let Some(last) = stop.block.checked_sub(1) else { return error(503, "story_history_unavailable") };
        through = through.min(last);
    }
    match shared.history.story_page(after, limit, through).await {
        Ok(page) => answer_json(200, page),
        Err(_) => error(503, "story_history_unavailable"),
    }
}

async fn stats(shared: &Shared, game: &str) -> Response {
    let entry = match directory_entry(shared, game) {
        Ok(Some(entry)) => entry,
        Ok(None) => return error(404, "unknown_game"),
        Err(_) => return error(503, "stats_unavailable"),
    };
    let Ok(activity) = shared.history.activity(game).await else {
        return error(503, "stats_unavailable");
    };
    let mut answer = json!({ "game_id": game, "players": entry["player_count"], "realms": entry["settled_realms_count"] });
    answer.as_object_mut().expect("an object").extend(activity.as_object().expect("an object").clone());
    let mut response = answer_json(200, answer);
    let cache = format!("public, max-age={}", TABLES.limits.stats_cache_seconds);
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_str(&cache).expect("a header value"));
    response
}

fn directory_entry(shared: &Shared, game: &str) -> Result<Option<Value>, String> {
    let head = shared.head();
    let directory = head.directory.directory(&head.directory_input(shared))?;
    let rendered = |id: &Value| match id {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    };
    Ok(directory["games"].as_array().into_iter().flatten().find(|entry| rendered(&entry["game_id"]) == game).cloned())
}

async fn day_ranks(shared: &Shared, game: &str, day: &str) -> Response {
    if is_undecodable(shared) {
        return error(503, "day_ranks_unavailable");
    }
    let Ok(day) = day.parse::<i32>() else { return error(503, "day_ranks_unavailable") };
    match shared.history.day_ranks(game, day, shared.head().world.confirmed_block).await {
        Ok(Some(ranks)) => body(200, ranks, None),
        Ok(None) => error(404, "day_ranks_not_closed"),
        Err(_) => error(503, "day_ranks_unavailable"),
    }
}
