use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};
use tokio_postgres::{Client, NoTls, Row};

use crate::decode::Decoded;
use crate::fold::Fold;
use crate::frontier::{DayClosing, closing_ranks};
use crate::ingest::Window;
use crate::schema::Registry;
use crate::world::review_snapshot;
use crate::felt::Felt;
use crate::tables::{StoryParticipants, TABLES};
use crate::troops::normalize_archived_troops;

const SCHEMA: &str = "
  CREATE TABLE IF NOT EXISTS herald_history_events (
    chain TEXT NOT NULL,
    world_address TEXT NOT NULL,
    model TEXT NOT NULL,
    game_id NUMERIC NOT NULL,
    block_number BIGINT NOT NULL,
    transaction_hash TEXT NOT NULL,
    transaction_index INTEGER NOT NULL,
    event_index INTEGER NOT NULL,
    owner TEXT,
    entity_id NUMERIC,
    value JSONB NOT NULL,
    PRIMARY KEY (chain, world_address, transaction_hash, event_index)
  );
  ALTER TABLE herald_history_events ADD COLUMN IF NOT EXISTS participants TEXT[] NOT NULL DEFAULT '{}';
  ALTER TABLE herald_history_events ADD COLUMN IF NOT EXISTS entities TEXT[] NOT NULL DEFAULT '{}';
  CREATE INDEX IF NOT EXISTS herald_history_participants ON herald_history_events USING GIN (participants);
  CREATE INDEX IF NOT EXISTS herald_history_entities ON herald_history_events USING GIN (entities);
  CREATE INDEX IF NOT EXISTS herald_history_game_position
    ON herald_history_events (chain, world_address, game_id, block_number DESC, transaction_index DESC, event_index DESC);
  CREATE INDEX IF NOT EXISTS herald_history_game_model_position
    ON herald_history_events (chain, world_address, game_id, model, block_number DESC, transaction_index DESC, event_index DESC);
  CREATE INDEX IF NOT EXISTS herald_history_story_position
    ON herald_history_events (chain, world_address, block_number, transaction_index, event_index)
    WHERE model = 'StoryEvent';
  CREATE INDEX IF NOT EXISTS herald_history_story_variant
    ON herald_history_events USING GIN ((value->'story'));
  CREATE INDEX IF NOT EXISTS herald_history_game_owner_position
    ON herald_history_events (chain, world_address, game_id, owner, block_number DESC, transaction_index DESC, event_index DESC);
  CREATE INDEX IF NOT EXISTS herald_history_game_entity_position
    ON herald_history_events (chain, world_address, game_id, entity_id, block_number DESC, transaction_index DESC, event_index DESC);
  CREATE TABLE IF NOT EXISTS herald_history_progress (
    chain TEXT NOT NULL,
    world_address TEXT NOT NULL,
    complete_through_block BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (chain, world_address)
  );
  ALTER TABLE herald_history_progress ADD COLUMN IF NOT EXISTS frontier_ranks_through_block BIGINT;
  CREATE TABLE IF NOT EXISTS herald_frontier_day_ranks (
    chain TEXT NOT NULL,
    world_address TEXT NOT NULL,
    game_id NUMERIC NOT NULL,
    day_index INTEGER NOT NULL,
    confirmed_block BIGINT NOT NULL,
    ranks JSONB NOT NULL,
    PRIMARY KEY (chain, world_address, game_id, day_index)
  );
  CREATE TABLE IF NOT EXISTS herald_game_review_snapshots (
    chain TEXT NOT NULL,
    world_address TEXT NOT NULL,
    game_id NUMERIC NOT NULL,
    confirmed_block BIGINT NOT NULL,
    snapshot JSONB NOT NULL,
    frozen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (chain, world_address, game_id)
  );
  ALTER TABLE herald_game_review_snapshots ADD COLUMN IF NOT EXISTS finalized BOOLEAN NOT NULL DEFAULT false;
";

const PAGE_COLUMNS: &str =
    "block_number, transaction_index, event_index, game_id::text, model, transaction_hash, value::text";
const LAST_POSITION: u32 = i32::MAX as u32;

#[derive(Clone, Copy, PartialEq)]
pub struct Cursor {
    pub block: u64,
    pub transaction: u32,
    pub event: u32,
}

impl Cursor {
    pub fn parse(text: &str) -> Option<Cursor> {
        let parts: Vec<&str> = text.split(':').collect();
        let digits = |part: &str, most: usize| !part.is_empty() && part.len() <= most && part.bytes().all(|byte| byte.is_ascii_digit());
        let [block, transaction, event] = parts[..] else { return None };
        if !digits(block, 16) || !digits(transaction, 10) || !digits(event, 10) {
            return None;
        }
        let cursor = Cursor { block: block.parse().ok()?, transaction: transaction.parse().ok()?, event: event.parse().ok()? };
        (cursor.block <= 9_007_199_254_740_991 && cursor.transaction <= LAST_POSITION && cursor.event <= LAST_POSITION).then_some(cursor)
    }

    fn end_of(block: u64) -> Cursor {
        Cursor { block, transaction: LAST_POSITION, event: LAST_POSITION }
    }

    fn of(item: &Value) -> Cursor {
        let number = |name: &str| item[name].as_u64().expect("a page item carries its position");
        Cursor { block: number("block_number"), transaction: number("transaction_index") as u32, event: number("event_index") as u32 }
    }

    fn encode(&self) -> String {
        format!("{}:{}:{}", self.block, self.transaction, self.event)
    }

    fn object(&self) -> Value {
        json!({ "block": self.block, "transaction": self.transaction, "event": self.event })
    }
}

pub struct HistoryQuery {
    pub game: String,
    pub model: Option<String>,
    pub story: Option<String>,
    pub owners: Option<Vec<String>>,
    pub entity: Option<String>,
    pub before: Option<Cursor>,
    pub limit: i64,
}

pub struct History {
    pub chain: String,
    world: String,
    story_models: Vec<String>,
    writer: tokio::sync::Mutex<Client>,
    reader: Client,
    activity: parking_lot::Mutex<HashMap<String, (Instant, Value)>>,
    frozen: parking_lot::Mutex<HashSet<u32>>,
}

async fn connect(database_url: &str) -> Result<Client, String> {
    let (client, connection) = tokio_postgres::connect(database_url, NoTls).await.map_err(|error| error.to_string())?;
    tokio::spawn(async move {
        if let Err(error) = connection.await {
            eprintln!("{}", json!({ "event": "herald_database_lost", "error": error.to_string() }));
        }
    });
    Ok(client)
}

fn failed(error: tokio_postgres::Error) -> String {
    error.to_string()
}

impl History {
    pub async fn connect(database_url: &str, chain: &str, world: &str, story_models: Vec<String>) -> Result<History, String> {
        let writer = connect(database_url).await?;
        writer.batch_execute(SCHEMA).await.map_err(failed)?;
        let frozen = writer
            .query(
                "SELECT game_id::text FROM herald_game_review_snapshots WHERE chain = $1 AND world_address = $2 AND finalized",
                &[&chain, &world],
            )
            .await
            .map_err(failed)?
            .iter()
            .map(|row| row.get::<_, String>(0).parse::<u32>().map_err(|error| error.to_string()))
            .collect::<Result<_, _>>()?;
        Ok(History {
            chain: chain.to_string(),
            world: world.to_string(),
            story_models,
            writer: tokio::sync::Mutex::new(writer),
            reader: connect(database_url).await?,
            activity: Default::default(),
            frozen: parking_lot::Mutex::new(frozen),
        })
    }

    async fn append(&self, events: &[Value], days: &[Value], through_block: u64) -> Result<(), String> {
        let mut writer = self.writer.lock().await;
        let transaction = writer.transaction().await.map_err(failed)?;
        let through = through_block as i64;
        if !events.is_empty() {
            transaction
                .execute(
                    "INSERT INTO herald_history_events (
                       chain, world_address, model, game_id, block_number, transaction_hash,
                       transaction_index, event_index, owner, entity_id, participants, entities, value
                     )
                     SELECT $1, $2, row.model, row.game_id::numeric, row.block_number, row.transaction_hash,
                            row.transaction_index, row.event_index, row.owner, row.entity_id::numeric, row.participants, row.entities, row.value
                     FROM jsonb_to_recordset($3::text::jsonb) AS row(
                       model text, game_id text, block_number bigint, transaction_hash text,
                       transaction_index integer, event_index integer, owner text, entity_id text, participants text[], entities text[], value jsonb
                     )
                     ON CONFLICT DO NOTHING",
                    &[&self.chain, &self.world, &Value::from(events.to_vec()).to_string()],
                )
                .await
                .map_err(failed)?;
        }
        for day in days {
            transaction
                .execute(
                    "INSERT INTO herald_frontier_day_ranks (chain, world_address, game_id, day_index, confirmed_block, ranks)
                     SELECT $1, $2, (ranks->>'game_id')::numeric, (ranks->>'day_index')::integer, (ranks->>'confirmed_block')::bigint, ranks
                     FROM (SELECT $3::text::jsonb AS ranks) AS day
                     ON CONFLICT DO NOTHING",
                    &[&self.chain, &self.world, &day.to_string()],
                )
                .await
                .map_err(failed)?;
        }
        transaction
            .execute(
                "INSERT INTO herald_history_progress (chain, world_address, complete_through_block, updated_at)
                 VALUES ($1, $2, $3, now())
                 ON CONFLICT (chain, world_address) DO UPDATE
                 SET complete_through_block = GREATEST(herald_history_progress.complete_through_block, EXCLUDED.complete_through_block),
                     updated_at = now()",
                &[&self.chain, &self.world, &through],
            )
            .await
            .map_err(failed)?;
        transaction
            .execute(
                "UPDATE herald_history_progress SET frontier_ranks_through_block = GREATEST(frontier_ranks_through_block, $3)
                 WHERE chain = $1 AND world_address = $2",
                &[&self.chain, &self.world, &through],
            )
            .await
            .map_err(failed)?;
        transaction.commit().await.map_err(failed)
    }

    pub async fn record_window(&self, registry: &Registry, window: &Window, closing: &DayClosing) -> Result<(), String> {
        let events = stored_events(window.events())?;
        let days = closing_ranks(self, registry, closing, window.from, &events).await?;
        self.append(&events, &days, window.through_block).await
    }

    pub async fn archive_finalized(&self, registry: &Registry, fold: &mut Fold, confirmed_block: u64) -> Result<(), String> {
        for game in fold.finalized_games(registry) {
            self.freeze(game, || review_snapshot(fold, registry, game, confirmed_block)).await?;
        }
        fold.evict_finalized(registry)
    }

    pub async fn frontier_history(&self, game: u32, through_block: u64) -> Result<Vec<Value>, String> {
        let complete = self.progress(false).await?;
        if complete.is_none_or(|complete| complete < through_block) {
            return Err("Frontier history is incomplete".into());
        }
        let rows = self
            .reader
            .query(
                "SELECT json_build_object(
                   'block_number', block_number::integer, 'transaction_index', transaction_index, 'event_index', event_index,
                   'game_id', game_id::text, 'model', model, 'transaction_hash', transaction_hash, 'value', value
                 )::text
                 FROM herald_history_events
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND block_number <= $4
                   AND model = 'StoryEvent' AND value->'story' ?| $5::text[]
                 ORDER BY block_number, transaction_index, event_index",
                &[&self.chain, &self.world, &game.to_string(), &(through_block as i64), &TABLES.frontier_reward_stories],
            )
            .await
            .map_err(failed)?;
        rows.iter()
            .map(|row| {
                let mut event: Value = serde_json::from_str(&row.get::<_, String>(0)).map_err(|error| error.to_string())?;
                event["value"] = serde_json::from_str(&normalize_archived_troops(&event["value"].to_string())).map_err(|error| error.to_string())?;
                Ok(event)
            })
            .collect()
    }

    pub async fn freeze(&self, game: u32, review: impl FnOnce() -> String) -> Result<(), String> {
        if self.frozen.lock().contains(&game) {
            return Ok(());
        }
        self.writer
            .lock()
            .await
            .execute(
                "INSERT INTO herald_game_review_snapshots (chain, world_address, game_id, confirmed_block, snapshot, finalized)
                 SELECT $1, $2, $3::text::numeric, (snapshot->>'confirmed_block')::bigint, snapshot, true FROM (SELECT $4::text::jsonb AS snapshot) AS review
                 ON CONFLICT (chain, world_address, game_id) DO UPDATE
                 SET confirmed_block = EXCLUDED.confirmed_block, snapshot = EXCLUDED.snapshot, finalized = true, frozen_at = now()
                 WHERE NOT herald_game_review_snapshots.finalized",
                &[&self.chain, &self.world, &game.to_string(), &review()],
            )
            .await
            .map_err(failed)?;
        self.frozen.lock().insert(game);
        Ok(())
    }

    pub async fn progress(&self, frontier_ranks: bool) -> Result<Option<u64>, String> {
        let column = if frontier_ranks { "frontier_ranks_through_block" } else { "complete_through_block" };
        let row = self
            .reader
            .query_opt(&format!("SELECT {column} FROM herald_history_progress WHERE chain = $1 AND world_address = $2"), &[&self.chain, &self.world])
            .await
            .map_err(failed)?;
        Ok(row.and_then(|row| row.get::<_, Option<i64>>(0)).map(|block| block as u64))
    }

    pub async fn events(&self, query: &HistoryQuery) -> Result<Value, String> {
        let mut filters = vec!["chain = $1".to_string(), "world_address = $2".into(), "game_id = $3::text::numeric".into()];
        let mut values: Vec<Box<dyn tokio_postgres::types::ToSql + Sync + Send>> =
            vec![Box::new(self.chain.clone()), Box::new(self.world.clone()), Box::new(query.game.clone())];
        let mut filter = |sql: &str, value: Box<dyn tokio_postgres::types::ToSql + Sync + Send>| {
            values.push(value);
            filters.push(sql.replace("$value", &format!("${}", values.len())));
        };
        if let Some(model) = &query.model {
            filter("model = $value", Box::new(model.clone()));
        }
        if let Some(story) = &query.story {
            filter("value->'story' ? $value", Box::new(story.clone()));
        }
        if let Some(owners) = &query.owners {
            filter("(owner = ANY($value::text[]) OR participants && $value::text[])", Box::new(owners.clone()));
        }
        if let Some(entity) = &query.entity {
            filter("(entity_id = $value::text::numeric OR entities @> ARRAY[$value]::text[])", Box::new(entity.clone()));
        }
        if let Some(before) = query.before {
            filters.push(format!("(block_number, transaction_index, event_index) < (${}, ${}, ${})", values.len() + 1, values.len() + 2, values.len() + 3));
            values.push(Box::new(before.block as i64));
            values.push(Box::new(before.transaction as i32));
            values.push(Box::new(before.event as i32));
        }
        let complete = self.progress(false).await?;
        values.push(Box::new(query.limit + 1));
        let sql = format!(
            "SELECT {PAGE_COLUMNS} FROM herald_history_events WHERE {} ORDER BY block_number DESC, transaction_index DESC, event_index DESC LIMIT ${}",
            filters.join(" AND "),
            values.len()
        );
        let parameters: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = values.iter().map(|value| value.as_ref() as _).collect();
        let rows = self.reader.query(&sql, &parameters).await.map_err(failed)?;
        let more = rows.len() as i64 > query.limit;
        let items: Vec<Value> = rows.iter().take(query.limit as usize).map(page_item).collect();
        let next = items.last().filter(|_| more).map(|last| Cursor::of(last).encode());
        Ok(json!({ "complete_through_block": complete, "items": items, "limit": query.limit, "next_cursor": next }))
    }

    pub async fn story_page(&self, after: Option<Cursor>, limit: i64) -> Result<Value, String> {
        let head = self.progress(false).await?.ok_or("Story history has no complete head")?;
        let mut page = json!({
            "chain": self.chain,
            "world_address": self.world,
            "complete_through_block": head,
            "next_cursor": Cursor::end_of(head).object(),
            "items": [],
        });
        let Some(after) = after else { return Ok(page) };
        if after.block > head {
            return Err("Story history head regressed behind the consumer".into());
        }
        let rows = self
            .reader
            .query(
                &format!(
                    "SELECT {PAGE_COLUMNS} FROM herald_history_events
                     WHERE chain = $1 AND world_address = $2 AND model = ANY($8::text[]) AND block_number <= $3
                       AND (block_number, transaction_index, event_index) > ($4, $5, $6)
                     ORDER BY block_number, transaction_index, event_index LIMIT $7"
                ),
                &[&self.chain, &self.world, &(head as i64), &(after.block as i64), &(after.transaction as i32), &(after.event as i32), &(limit + 1), &self.story_models],
            )
            .await
            .map_err(failed)?;
        let items: Vec<Value> = rows.iter().take(limit as usize).map(page_item).collect();
        if rows.len() as i64 > limit {
            page["next_cursor"] = Cursor::of(items.last().expect("a full page")).object();
        }
        page["items"] = Value::from(items);
        Ok(page)
    }

    pub async fn activity(&self, game: &str) -> Result<Value, String> {
        if let Some((read_at, activity)) = self.activity.lock().get(game)
            && read_at.elapsed() < Duration::from_secs(TABLES.limits.stats_cache_seconds)
        {
            return Ok(activity.clone());
        }
        let activity = self.read_activity(game).await?;
        self.activity.lock().insert(game.to_string(), (Instant::now(), activity.clone()));
        Ok(activity)
    }

    async fn read_activity(&self, game: &str) -> Result<Value, String> {
        let days = self
            .reader
            .query(
                "SELECT to_char(to_timestamp((('x' || lpad(substr(value->>'timestamp', 3), 16, '0'))::bit(64)::bigint / 86400) * 86400) AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
                        COUNT(DISTINCT transaction_hash)
                 FROM herald_history_events
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND value ? 'timestamp'
                 GROUP BY 1 ORDER BY 1",
                &[&self.chain, &self.world, &game],
            )
            .await
            .map_err(failed)?;
        let counts = self
            .reader
            .query_one(
                "SELECT COUNT(*) FILTER (WHERE model = 'StoryEvent' AND value->'story' ? 'ExplorationReward'),
                        COUNT(*) FILTER (WHERE model = 'BattleEvent')
                 FROM herald_history_events
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric",
                &[&self.chain, &self.world, &game],
            )
            .await
            .map_err(failed)?;
        let daily: Vec<(String, i64)> = days.iter().map(|row| (row.get(0), row.get(1))).collect();
        Ok(json!({
            "transactions": {
                "total": daily.iter().map(|(_, transactions)| transactions).sum::<i64>(),
                "days": daily.iter().map(|(day, transactions)| json!({ "day": day, "transactions": transactions })).collect::<Vec<_>>(),
            },
            "tiles_explored": counts.get::<_, i64>(0),
            "battles": counts.get::<_, i64>(1),
        }))
    }

    pub async fn review_snapshot(&self, game: &str) -> Result<Option<String>, String> {
        let row = self
            .reader
            .query_opt(
                "SELECT snapshot::text FROM herald_game_review_snapshots
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND finalized",
                &[&self.chain, &self.world, &game],
            )
            .await
            .map_err(failed)?;
        Ok(row.map(|row| normalize_archived_troops(row.get(0))))
    }

    pub async fn day_ranks(&self, game: &str, day: i32, confirmed_block: u64) -> Result<Option<String>, String> {
        let complete = self.progress(true).await?;
        if complete.is_none_or(|complete| complete < confirmed_block) {
            return Err("Frontier closing ranks are incomplete".into());
        }
        let row = self
            .reader
            .query_opt(
                "SELECT ranks::text FROM herald_frontier_day_ranks WHERE chain = $1 AND world_address = $2
                 AND game_id = $3::text::numeric AND day_index = $4 AND confirmed_block < $5",
                &[&self.chain, &self.world, &game, &day, &(confirmed_block as i64)],
            )
            .await
            .map_err(failed)?;
        Ok(row.map(|row| row.get(0)))
    }
}

fn page_item(row: &Row) -> Value {
    let value: &str = row.get(6);
    json!({
        "block_number": row.get::<_, i64>(0),
        "transaction_index": row.get::<_, i32>(1),
        "event_index": row.get::<_, i32>(2),
        "game_id": row.get::<_, String>(3),
        "model": row.get::<_, String>(4),
        "transaction_hash": row.get::<_, String>(5),
        "value": serde_json::from_str::<Value>(&normalize_archived_troops(value)).expect("stored history values are JSON"),
    })
}

pub fn stored_events<'d>(events: impl Iterator<Item = &'d Decoded>) -> Result<Vec<Value>, String> {
    events.filter_map(stored_event).collect()
}

fn stored_event(decoded: &Decoded) -> Option<Result<Value, String>> {
    let Decoded::Event { name, fields, key_fields, place, .. } = decoded else { return None };
    let block = place.block?;
    let game = fields[..*key_fields].iter().find(|(member, _)| member == "game_id").and_then(|(_, json)| scalar(&parse(json)))?;
    let mut value = Map::new();
    for (member, json) in fields {
        value.insert(member.clone(), parse(json));
    }
    let value = Value::Object(value);
    Some(participants(&value).map(|(owners, entities)| {
        json!({
            "model": name,
            "game_id": game,
            "block_number": block,
            "transaction_hash": place.transaction_hash.hex(),
            "transaction_index": place.transaction_index,
            "event_index": place.event_index,
            "owner": felt_of(&value["owner"]).map(|owner| owner.hex()),
            "entity_id": scalar(&value["entity_id"]),
            "participants": owners,
            "entities": entities,
            "value": value,
        })
    }))
}

fn parse(json: &str) -> Value {
    serde_json::from_str(json).expect("decoded members render as JSON")
}

fn felt_of(value: &Value) -> Option<Felt> {
    match value {
        Value::String(text) => Felt::parse(text),
        Value::Number(number) => Felt::parse(&number.to_string()),
        _ => None,
    }
}

fn scalar(value: &Value) -> Option<String> {
    felt_of(value).map(|felt| felt.decimal())
}

fn participants(value: &Value) -> Result<(Vec<String>, Vec<String>), String> {
    let payload = value["story"].as_object().and_then(|story| story.values().next()).unwrap_or(&Value::Null);
    let StoryParticipants { owners, entities } = &TABLES.story_participants;
    let owners = owners
        .value
        .iter()
        .map(|member| &value[member])
        .chain(owners.sides.iter().map(|side| &value[side]["player"]))
        .chain(owners.payload.iter().map(|member| &payload[member]));
    let entities = entities
        .value
        .iter()
        .map(|member| &value[member])
        .chain(entities.payload.iter().map(|member| &payload[member]))
        .chain(entities.armies.iter().map(|member| army_entity(&payload[member])));
    Ok((distinct(owners, Felt::hex)?, distinct(entities, Felt::decimal)?))
}

fn army_entity(army: &Value) -> &Value {
    match &army["Explorer"] {
        Value::Null => &army["Guard"]["structure_id"],
        explorer => explorer,
    }
}

fn distinct<'v>(values: impl Iterator<Item = &'v Value>, render: fn(&Felt) -> String) -> Result<Vec<String>, String> {
    let mut seen = Vec::new();
    for value in values.filter(|value| !value.is_null()) {
        let felt = felt_of(value).ok_or_else(|| format!("Story participant {value} is not a number"))?;
        let rendered = render(&felt);
        if !felt.is_zero() && !seen.contains(&rendered) {
            seen.push(rendered);
        }
    }
    Ok(seen)
}
