use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::cell::RefCell;
use std::time::{Duration, Instant};
use tokio_postgres::{Client, Error, Row};

use crate::database::{Database, Writer};
use crate::decode::Decoded;

use crate::layout::{self, Addition, Removal};
use crate::frontier::{DayClosing, REWARD_STORIES, closing_ranks};
use herald::stream::Batch;
use crate::schema::STORY_EVENT;
use crate::scope::{self, ExpeditionRules, RowKeys, ScopeReader, ScopeRow, derive_scope, review_keys, scope_input_keys, stored_keys};
use crate::values::{Fact, field, number};
use crate::felt::Felt;
use crate::tables::{StoryParticipants, TABLES};
use crate::troops::normalize_archived_troops;

const TABLES_AND_INDEXES: &[Addition] = &[
    Addition::Table {
        name: "herald_history_events",
        columns: "
          chain TEXT NOT NULL,
          world_address TEXT NOT NULL,
          model TEXT NOT NULL,
          game_id NUMERIC NOT NULL,
          block_number BIGINT NOT NULL,
          transaction_hash TEXT NOT NULL,
          transaction_index INTEGER NOT NULL,
          event_index INTEGER NOT NULL,
          value JSONB NOT NULL,
          PRIMARY KEY (chain, world_address, transaction_hash, event_index)",
    },
    Addition::Index {
        name: "herald_history_game_position",
        table: "herald_history_events",
        on: "(chain, world_address, game_id, block_number DESC, transaction_index DESC, event_index DESC)",
    },
    Addition::Index {
        name: "herald_history_game_model_position",
        table: "herald_history_events",
        on: "(chain, world_address, game_id, model, block_number DESC, transaction_index DESC, event_index DESC)",
    },
    Addition::Index {
        name: "herald_history_position",
        table: "herald_history_events",
        on: "(chain, world_address, block_number, transaction_index, event_index)",
    },
    Addition::Index { name: "herald_history_story_variant", table: "herald_history_events", on: "USING GIN ((value->'story'))" },
    Addition::Table {
        name: "herald_history_subjects",
        columns: "
          chain TEXT NOT NULL,
          world_address TEXT NOT NULL,
          game_id NUMERIC NOT NULL,
          subject TEXT NOT NULL,
          kind TEXT NOT NULL,
          block_number BIGINT NOT NULL,
          transaction_index INTEGER NOT NULL,
          event_index INTEGER NOT NULL,
          PRIMARY KEY (chain, world_address, game_id, subject, block_number, transaction_index, event_index)",
    },
    Addition::Index {
        name: "herald_history_subject_kind_position",
        table: "herald_history_subjects",
        on: "(chain, world_address, game_id, subject, kind, block_number, transaction_index, event_index)",
    },
    Addition::Table {
        name: "herald_history_progress",
        columns: "
          chain TEXT NOT NULL,
          world_address TEXT NOT NULL,
          complete_through_block BIGINT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (chain, world_address)",
    },
    Addition::Column { table: "herald_history_progress", name: "confirmed_timestamp", kind: "BIGINT", filled_with: None },
    Addition::Column { table: "herald_history_progress", name: "frontier_ranks_through_block", kind: "BIGINT", filled_with: None },
    Addition::Table {
        name: "herald_frontier_day_ranks",
        columns: "
          chain TEXT NOT NULL,
          world_address TEXT NOT NULL,
          game_id NUMERIC NOT NULL,
          day_index INTEGER NOT NULL,
          confirmed_block BIGINT NOT NULL,
          ranks JSONB NOT NULL,
          PRIMARY KEY (chain, world_address, game_id, day_index)",
    },
    Addition::Table {
        name: "herald_game_review_snapshots",
        columns: "
          chain TEXT NOT NULL,
          world_address TEXT NOT NULL,
          game_id NUMERIC NOT NULL,
          confirmed_block BIGINT NOT NULL,
          frozen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (chain, world_address, game_id)",
    },
    Addition::Column { table: "herald_game_review_snapshots", name: "finalized", kind: "BOOLEAN", filled_with: Some("false") },
    Addition::Column { table: "herald_game_review_snapshots", name: "models", kind: "TEXT[]", filled_with: Some("'{}'") },
    Addition::Table {
        name: "herald_game_review_rows",
        columns: "
          chain TEXT NOT NULL,
          world_address TEXT NOT NULL,
          game_id NUMERIC NOT NULL,
          model_index INTEGER NOT NULL,
          row_index INTEGER NOT NULL,
          model TEXT NOT NULL,
          fact JSONB NOT NULL,
          scope_keys TEXT[] NOT NULL,
          input_keys TEXT[] NOT NULL,
          PRIMARY KEY (chain, world_address, game_id, model_index, row_index)",
    },
    Addition::Index { name: "herald_game_review_scope", table: "herald_game_review_rows", on: "USING GIN (scope_keys) WITH (fastupdate = off)" },
    Addition::Index { name: "herald_game_review_inputs", table: "herald_game_review_rows", on: "USING GIN (input_keys) WITH (fastupdate = off)" },
];

const SHOW_REALMS_OF_STORED_REVIEWS: &str = "
  UPDATE herald_game_review_rows SET scope_keys = array_append(scope_keys, $1::text)
  WHERE model = 'Structure' AND fact->'value'->'base'->>'category' = $2 AND NOT $1::text = ANY(scope_keys)";
const EVENTS_HOLD_SUBJECTS: &str =
    "SELECT EXISTS (SELECT FROM pg_attribute WHERE attrelid = to_regclass('herald_history_events') AND attname = 'participants' AND NOT attisdropped)";
const EVENTS_PER_MOVE: i64 = 10_000;
const NEXT_MOVE: &str = "
  SELECT max(block_number) FROM (
    SELECT block_number FROM herald_history_events
    WHERE chain = $1 AND world_address = $2 AND block_number > $3
    ORDER BY block_number, transaction_index, event_index LIMIT $4
  ) AS next";
const MOVE_SUBJECTS: &str = "
  INSERT INTO herald_history_subjects
    SELECT DISTINCT chain, world_address, game_id, subject,
           COALESCE((SELECT jsonb_object_keys(value->'story') WHERE model = 'StoryEvent' LIMIT 1), model),
           block_number, transaction_index, event_index
    FROM herald_history_events, unnest(participants || entities || owner || entity_id::text) AS named(subject)
    WHERE chain = $1 AND world_address = $2 AND block_number > $3 AND block_number <= $4 AND subject NOT IN ('0x0', '0')
    ON CONFLICT DO NOTHING";
async fn move_subjects(client: &Client) -> Result<bool, Error> {
    layout::add(client, TABLES_AND_INDEXES).await?;
    if !client.query_one(EVENTS_HOLD_SUBJECTS, &[]).await?.get::<_, bool>(0) {
        return Ok(false);
    }
    for scope in client.query("SELECT chain, world_address FROM herald_history_progress", &[]).await? {
        let (chain, world): (String, String) = (scope.get(0), scope.get(1));
        let moved = client
            .query_one("SELECT COALESCE(max(block_number), 0) - 1 FROM herald_history_subjects WHERE chain = $1 AND world_address = $2", &[&chain, &world])
            .await?;
        let mut after: i64 = moved.get(0);
        while let Some(through) = client.query_one(NEXT_MOVE, &[&chain, &world, &after, &EVENTS_PER_MOVE]).await?.get::<_, Option<i64>>(0) {
            client.execute(MOVE_SUBJECTS, &[&chain, &world, &after, &through]).await?;
            after = through;
        }
    }
    Ok(true)
}

pub async fn move_history(database_url: &str) -> Result<(), String> {
    let writer = Writer::connect(database_url).await?;
    let client = writer.lock().await.map_err(failed)?;
    let started = Instant::now();
    let moved = move_subjects(&client).await.map_err(failed)?;
    println!("{}", json!({ "event": "herald_history_moved", "moved": moved, "durationMs": started.elapsed().as_millis() }));
    Ok(())
}

pub const REVIEW_ROWS_PER_WRITE: usize = 5_000;
const REVIEW_FREEZE_RETRY: Duration = Duration::from_secs(60);
const SHARED_REVIEW_KEY: &str = "shared";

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
    pub subjects: Option<Vec<String>>,
    pub before: Option<Cursor>,
    pub limit: i64,
}

pub struct History {
    pub chain: String,
    world: String,
    database_url: String,
    story_models: Vec<String>,
    pub restored_time: Option<(u64,i64)>,
    writer: Writer,
    reader: Database,
    activity: parking_lot::Mutex<HashMap<String, Activity>>,
    frozen: parking_lot::Mutex<HashSet<u32>>,
    freezing: parking_lot::Mutex<Freezing>,
}

#[derive(Clone, Default)]
struct Activity {
    through_block: i64,
    transactions: BTreeMap<String, i64>,
    tiles_explored: i64,
    battles: i64,
}

impl Activity {
    fn figures(&self) -> Value {
        json!({
            "transactions": {
                "total": self.transactions.values().sum::<i64>(),
                "days": self.transactions.iter().map(|(day, transactions)| json!({ "day": day, "transactions": transactions })).collect::<Vec<_>>(),
            },
            "tiles_explored": self.tiles_explored,
            "battles": self.battles,
        })
    }
}

#[derive(Default)]
struct Freezing {
    in_flight: bool,
    retry_at: Option<Instant>,
}

fn review_models(review: &Value) -> Result<Vec<(&str, &Vec<Value>)>, String> {
    review["models"]
        .as_array()
        .ok_or("Review snapshot has no models")?
        .iter()
        .map(|entry| {
            let model = entry["model"].as_str().ok_or("Review model has no name")?;
            Ok((model, entry["rows"].as_array().ok_or("Review model has no rows")?))
        })
        .collect()
}

fn review_spacing(models: &[(&str, &Vec<Value>)]) -> Result<Option<i64>, String> {
    let rule = |name: &str| {
        models
            .iter()
            .find(|(model, _)| *model == name)
            .and_then(|(_, rows)| rows.first())
            .and_then(|row| row["value"].as_object())
    };
    Ok(ExpeditionRules::read(rule("SliceRules"), rule("GameRegistry"), rule("SettlementRules"))?.map(|rules| rules.spacing))
}

pub fn review_batch(model_index: usize, model: &str, start: usize, facts: &[Value], spacing: Option<i64>) -> Result<String, String> {
    let mut batch = Vec::with_capacity(facts.len());
    for (offset, fact) in facts.iter().enumerate() {
        let value = fact["value"].as_object().ok_or("Review row has no value")?;
        let keys = match review_keys(model, value, spacing)? {
            RowKeys::Shared => vec![SHARED_REVIEW_KEY.to_string()],
            RowKeys::Keys(keys) => keys,
        };
        let inputs: Vec<String> =
            scope_input_keys(model, value, spacing)?.into_iter().map(|key| input_key(model, &key)).collect();
        batch.push(json!({
            "model_index": model_index,
            "row_index": start + offset,
            "model": model,
            "fact": fact,
            "scope_keys": keys,
            "input_keys": inputs,
        }));
    }
    Ok(Value::from(batch).to_string())
}

fn stored_review_batches(review: &Value) -> Result<(Vec<String>, Vec<String>), String> {
    let models = review_models(review)?;
    let spacing = review_spacing(&models)?;
    let mut batches = Vec::new();
    for (model_index, (model, rows)) in models.iter().enumerate() {
        for (chunk, facts) in rows.chunks(REVIEW_ROWS_PER_WRITE).enumerate() {
            batches.push(review_batch(model_index, model, chunk * REVIEW_ROWS_PER_WRITE, facts, spacing)?);
        }
    }
    Ok((models.into_iter().map(|(model, _)| model.to_string()).collect(), batches))
}

pub enum ReviewError {
    Scope(String),
    Store(String),
}

fn review_value(text: &str) -> Result<(String, Fact), String> {
    let fact: Value = serde_json::from_str(text).map_err(|error| error.to_string())?;
    let key = fact["key"].as_str().ok_or("Review row has no key")?.to_string();
    let Value::Object(value) = fact["value"].clone() else { return Err("Review row has no value".into()) };
    Ok((key, value))
}

fn input_key(model: &str, key: &str) -> String {
    format!("{model}|{key}")
}

type FoundInputs = HashMap<String, Vec<(String, Fact)>>;

struct ReviewReader<'f> {
    found: &'f FoundInputs,
    missing: RefCell<Vec<String>>,
}

impl ScopeReader for ReviewReader<'_> {
    fn read(&self, model: &str, keys: &[String]) -> Result<Vec<ScopeRow>, String> {
        let mut seen = HashSet::new();
        let mut rows = Vec::new();
        for key in keys {
            let key = input_key(model, key);
            let Some(hits) = self.found.get(&key) else {
                self.missing.borrow_mut().push(key);
                continue;
            };
            for (row_key, fact) in hits {
                if seen.insert(row_key) {
                    rows.push(ScopeRow::Fact(fact.clone()));
                }
            }
        }
        Ok(rows)
    }
}

fn failed(error: tokio_postgres::Error) -> String {
    match error.as_db_error() {
        Some(database) => format!("{error}: {}", database.message()),
        None => error.to_string(),
    }
}

impl History {
    #[cfg(test)]
    pub async fn unwritten(url: &str) -> Result<Self, String> {
        Ok(Self {
            chain: "0x1".into(),
            world: String::new(),
            database_url: url.into(),
            story_models: Vec::new(),
            restored_time: None,
            writer: Writer::connect(url).await?,
            reader: Database::connect(url).await?,
            activity: Default::default(),
            frozen: Default::default(),
            freezing: Default::default(),
        })
    }

    pub async fn connect(database_url: &str, chain: &str, world: &str, story_models: Vec<String>) -> Result<History, String> {
        let writer = Writer::connect(database_url).await?;
        let client = writer.lock().await.map_err(failed)?;
        layout::add(&client, TABLES_AND_INDEXES).await.map_err(failed)?;
        let migration = layout::migration_lock()?;
        if migration.is_some() {
            layout::remove(&client, Removal::StoryIndex).await.map_err(failed)?;
            if move_subjects(&client).await.map_err(failed)? {
                layout::remove(&client, Removal::EventSubjects).await.map_err(failed)?;
            }
        }
        let restored_time = client.query_opt(
            "SELECT complete_through_block, confirmed_timestamp FROM herald_history_progress WHERE chain=$1 AND world_address=$2 AND confirmed_timestamp IS NOT NULL",
            &[&chain,&world],
        ).await.map_err(failed)?.map(|row| (row.get::<_,i64>(0) as u64,row.get(1)));
        let frozen = client
            .query(
                "SELECT game_id::text FROM herald_game_review_snapshots WHERE chain = $1 AND world_address = $2 AND finalized",
                &[&chain, &world],
            )
            .await
            .map_err(failed)?
            .iter()
            .map(|row| row.get::<_, String>(0).parse::<u32>().map_err(|error| error.to_string()))
            .collect::<Result<_, _>>()?;
        client
            .execute(SHOW_REALMS_OF_STORED_REVIEWS, &[&scope::HOMES, &format!("0x{:x}", scope::SCOPE.realm_category)])
            .await
            .map_err(failed)?;
        drop(client);
        let history = History {
            chain: chain.to_string(),
            world: world.to_string(),
            database_url: database_url.to_string(),
            story_models,
            restored_time,
            writer,
            reader: Database::connect(database_url).await?,
            activity: Default::default(),
            frozen: parking_lot::Mutex::new(frozen),
            freezing: Default::default(),
        };
        if migration.is_some() {
            history.move_whole_reviews().await?;
        }
        Ok(history)
    }


    async fn append(&self, transaction: &tokio_postgres::Transaction<'_>, events: &[Value], days: &[Value], batch: &Batch) -> Result<(), String> {
        let through = batch.block as i64;
        let timestamp = batch.timestamp.ok_or("Missing timestamp")? as i64;
        if !events.is_empty() {
            transaction
                .execute(
                    "WITH recorded AS MATERIALIZED (
                       SELECT * FROM jsonb_to_recordset($3::text::jsonb) AS event(
                         model text, kind text, game_id numeric, block_number bigint, transaction_hash text,
                         transaction_index integer, event_index integer, subjects text[], value jsonb
                       )
                     ), named AS (
                       INSERT INTO herald_history_subjects (
                         chain, world_address, game_id, subject, kind, block_number, transaction_index, event_index
                       )
                       SELECT $1, $2, game_id, subject, kind, block_number, transaction_index, event_index
                       FROM recorded, unnest(subjects) AS named(subject)
                       ON CONFLICT DO NOTHING
                     )
                     INSERT INTO herald_history_events (
                       chain, world_address, model, game_id, block_number, transaction_hash, transaction_index, event_index, value
                     )
                     SELECT $1, $2, model, game_id, block_number, transaction_hash, transaction_index, event_index, value
                     FROM recorded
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
                "INSERT INTO herald_history_progress (chain, world_address, complete_through_block, frontier_ranks_through_block, confirmed_timestamp)
                 VALUES ($1, $2, $3, $3, $4)
                 ON CONFLICT (chain, world_address) DO UPDATE
                 SET complete_through_block = EXCLUDED.complete_through_block,
                     frontier_ranks_through_block = EXCLUDED.frontier_ranks_through_block,
                     confirmed_timestamp = EXCLUDED.confirmed_timestamp,
                     updated_at = now()
                 WHERE herald_history_progress.complete_through_block <= EXCLUDED.complete_through_block",
                &[&self.chain, &self.world, &through, &timestamp],
            )
            .await
            .map_err(failed)?;
        Ok(())
    }

    pub async fn record(&self, tx: &tokio_postgres::Transaction<'_>, batch: &Batch, closing: &DayClosing) -> Result<(), String> {
        let decoded = batch.transactions.iter().flat_map(|tx| &tx.events).map(|event| event.decoded.as_ref());
        let events = stored_events(decoded.filter(|event| {
            event.game(&batch.registry).is_none_or(|game| !batch.stopped_games().contains_key(&game))
        }))?;
        let days = closing_ranks(self, tx, &batch.registry, closing, batch.block, &events).await?;
        self.append(tx, &events, &days, batch).await
    }

    pub fn is_frozen(&self, game: u32) -> bool {
        self.frozen.lock().contains(&game)
    }

    pub fn claim_freeze(&self) -> bool {
        let mut freezing = self.freezing.lock();
        if freezing.in_flight || freezing.retry_at.is_some_and(|at| Instant::now() < at) {
            return false;
        }
        freezing.in_flight = true;
        true
    }

    pub fn release_freeze(&self, failed: bool) {
        *self.freezing.lock() = Freezing { in_flight: false, retry_at: failed.then(|| Instant::now() + REVIEW_FREEZE_RETRY) };
    }

    pub async fn frontier_history(&self, game: u32, through_block: u64) -> Result<Vec<Value>, String> {
        let client = self.reader.client().await.map_err(failed)?;
        self.reward_events(&*client, game, through_block).await
    }

    pub async fn reward_events(&self, client: &impl tokio_postgres::GenericClient, game: u32, through_block: u64) -> Result<Vec<Value>, String> {
        let complete = self.progress(false).await?;
        if complete.is_none_or(|complete| complete < through_block) {
            return Err("Frontier history is incomplete".into());
        }
        let rows = client.query(
                "SELECT json_build_object(
                   'block_number', block_number::integer, 'transaction_index', transaction_index, 'event_index', event_index,
                   'game_id', game_id::text, 'model', model, 'transaction_hash', transaction_hash, 'value', value
                 )::text
                 FROM herald_history_events
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND block_number <= $4
                   AND model = 'StoryEvent' AND value->'story' ?| $5::text[]
                 ORDER BY block_number, transaction_index, event_index",
                &[&self.chain, &self.world, &game.to_string(), &(through_block as i64), &REWARD_STORIES.as_slice()],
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

    pub async fn freeze(
        &self,
        game: u32,
        confirmed_block: u64,
        models: &[String],
        batches: impl Iterator<Item = Result<String, String>> + Send,
    ) -> Result<(), String> {
        self.write_review(game, confirmed_block as i64, models, batches).await?;
        self.frozen.lock().insert(game);
        Ok(())
    }

    async fn write_review(
        &self,
        game: u32,
        confirmed_block: i64,
        models: &[String],
        batches: impl Iterator<Item = Result<String, String>> + Send,
    ) -> Result<(), String> {
        let game_id = game.to_string();
        let freeze = Writer::connect(&self.database_url).await?;
        let mut writer = freeze.lock().await.map_err(failed)?;
        let transaction = writer.transaction().await.map_err(failed)?;
        transaction
            .execute(
                "DELETE FROM herald_game_review_rows WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric",
                &[&self.chain, &self.world, &game_id],
            )
            .await
            .map_err(failed)?;
        for rows in batches {
            transaction
                .execute(
                    "INSERT INTO herald_game_review_rows
                       (chain, world_address, game_id, model_index, row_index, model, fact, scope_keys, input_keys)
                     SELECT $1, $2, $3::text::numeric, row.model_index, row.row_index, row.model, row.fact, row.scope_keys, row.input_keys
                     FROM jsonb_to_recordset($4::text::jsonb)
                       AS row(model_index integer, row_index integer, model text, fact jsonb, scope_keys text[], input_keys text[])",
                    &[&self.chain, &self.world, &game_id, &rows?],
                )
                .await
                .map_err(failed)?;
        }
        transaction
            .execute(
                "INSERT INTO herald_game_review_snapshots (chain, world_address, game_id, confirmed_block, models, finalized)
                 VALUES ($1, $2, $3::text::numeric, $4, $5, true)
                 ON CONFLICT (chain, world_address, game_id) DO UPDATE
                 SET confirmed_block = EXCLUDED.confirmed_block, models = EXCLUDED.models, finalized = true, frozen_at = now()",
                &[&self.chain, &self.world, &game_id, &confirmed_block, &models],
            )
            .await
            .map_err(failed)?;
        transaction.commit().await.map_err(failed)?;
        writer.batch_execute("ANALYZE herald_game_review_rows").await.map_err(failed)
    }

    async fn move_whole_reviews(&self) -> Result<(), String> {
        let whole_column = self
            .reader
            .query_opt(
                "SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'herald_game_review_snapshots' AND column_name = 'snapshot'",
                &[],
            )
            .await
            .map_err(failed)?;
        if whole_column.is_none() {
            return Ok(());
        }
        layout::remove(&*self.writer.lock().await.map_err(failed)?, Removal::WholeReviewRequired)
            .await
            .map_err(failed)?;
        let whole = self
            .reader
            .query(
                "SELECT game_id::text, snapshot::text FROM herald_game_review_snapshots
                 WHERE chain = $1 AND world_address = $2 AND finalized ORDER BY game_id",
                &[&self.chain, &self.world],
            )
            .await
            .map_err(failed)?;
        for review in &whole {
            let game = review.get::<_, String>(0).parse::<u32>().map_err(|error| error.to_string())?;
            let snapshot: Value = serde_json::from_str(review.get(1)).map_err(|error| error.to_string())?;
            let confirmed_block = snapshot["confirmed_block"].as_i64().ok_or("Review snapshot has no confirmed block")?;
            let (models, batches) = stored_review_batches(&snapshot)?;
            self.write_review(game, confirmed_block, &models, batches.into_iter().map(Ok)).await?;
        }
        layout::remove(&*self.writer.lock().await.map_err(failed)?, Removal::WholeReview)
            .await
            .map_err(failed)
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
            vec![Box::new(self.chain.clone()), Box::new(self.world.clone()), Box::new(query.game.clone()), Box::new(query.limit + 1)];
        let mut filter = |sql: &str, value: Box<dyn tokio_postgres::types::ToSql + Sync + Send>| {
            values.push(value);
            filters.push(sql.replace("$value", &format!("${}", values.len())));
        };
        match (&query.subjects, &query.model, &query.story) {
            (Some(_), _, Some(story)) => filter("kind = $value", Box::new(story.clone())),
            (Some(_), Some(model), None) if model == STORY_EVENT => filter("kind <> ALL($value::text[])", Box::new(self.untold_models())),
            (Some(_), Some(model), None) => filter("kind = $value", Box::new(model.clone())),
            (Some(_), None, None) => {}
            (None, model, story) => {
                if let Some(model) = model {
                    filter("model = $value", Box::new(model.clone()));
                }
                if let Some(story) = story {
                    filter("value->'story' ? $value", Box::new(story.clone()));
                }
            }
        }
        if let Some(before) = query.before {
            filters.push(format!("(block_number, transaction_index, event_index) < (${}, ${}, ${})", values.len() + 1, values.len() + 2, values.len() + 3));
            values.push(Box::new(before.block as i64));
            values.push(Box::new(before.transaction as i32));
            values.push(Box::new(before.event as i32));
        }
        let complete = self.progress(false).await?;
        let scope = filters.join(" AND ");
        let newest = "ORDER BY block_number DESC, transaction_index DESC, event_index DESC";
        let sql = match &query.subjects {
            None => format!("SELECT {PAGE_COLUMNS} FROM herald_history_events WHERE {scope} {newest} LIMIT $4"),
            Some(subjects) => {
                values.push(Box::new(subjects.clone()));
                format!(
                    "SELECT {PAGE_COLUMNS} FROM (
                       SELECT DISTINCT named.* FROM unnest(${}::text[]) AS wanted(name), LATERAL (
                         SELECT block_number, transaction_index, event_index FROM herald_history_subjects
                         WHERE {scope} AND subject = wanted.name {newest} LIMIT $4
                       ) AS named {newest} LIMIT $4
                     ) AS held JOIN herald_history_events USING (block_number, transaction_index, event_index)
                     WHERE chain = $1 AND world_address = $2 {newest}",
                    values.len()
                )
            }
        };
        let parameters: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> = values.iter().map(|value| value.as_ref() as _).collect();
        let rows = self.reader.query(&sql, &parameters).await.map_err(failed)?;
        let more = rows.len() as i64 > query.limit;
        let items: Vec<Value> = rows.iter().take(query.limit as usize).map(page_item).collect();
        let next = items.last().filter(|_| more).map(|last| Cursor::of(last).encode());
        Ok(json!({ "complete_through_block": complete, "items": items, "limit": query.limit, "next_cursor": next }))
    }

    fn untold_models(&self) -> Vec<String> {
        self.story_models.iter().filter(|model| *model != STORY_EVENT).cloned().collect()
    }

    pub async fn story_page(&self, after: Option<Cursor>, limit: i64, published: u64) -> Result<Value, String> {
        let head = self.progress(false).await?.ok_or("Story history has no complete head")?.min(published);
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
        let complete = self.progress(false).await?.unwrap_or(0) as i64;
        let mut activity = self.activity.lock().get(game).cloned().unwrap_or_default();
        if activity.through_block < complete {
            self.count_blocks(game, &mut activity, complete).await?;
            self.activity.lock().insert(game.to_string(), activity.clone());
        }
        Ok(activity.figures())
    }

    async fn count_blocks(&self, game: &str, activity: &mut Activity, complete: i64) -> Result<(), String> {
        let days = self
            .reader
            .query(
                "SELECT to_char(to_timestamp((('x' || lpad(substr(value->>'timestamp', 3), 16, '0'))::bit(64)::bigint / 86400) * 86400) AT TIME ZONE 'UTC', 'YYYY-MM-DD'),
                        COUNT(DISTINCT transaction_hash)
                 FROM herald_history_events
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND block_number > $4 AND block_number <= $5
                   AND value ? 'timestamp'
                 GROUP BY 1",
                &[&self.chain, &self.world, &game, &activity.through_block, &complete],
            )
            .await
            .map_err(failed)?;
        let counts = self
            .reader
            .query_one(
                "SELECT COUNT(*) FILTER (WHERE model = 'StoryEvent' AND value->'story' ? 'ExplorationReward'),
                        COUNT(*) FILTER (WHERE model = 'BattleEvent')
                 FROM herald_history_events
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND block_number > $4 AND block_number <= $5",
                &[&self.chain, &self.world, &game, &activity.through_block, &complete],
            )
            .await
            .map_err(failed)?;
        for day in &days {
            *activity.transactions.entry(day.get(0)).or_default() += day.get::<_, i64>(1);
        }
        activity.tiles_explored += counts.get::<_, i64>(0);
        activity.battles += counts.get::<_, i64>(1);
        activity.through_block = complete;
        Ok(())
    }

    pub async fn review_snapshot(&self, game: &str, actor: Option<&str>, visit: Option<&str>) -> Result<Option<String>, ReviewError> {
        if !game.parse().is_ok_and(|game| self.is_frozen(game)) {
            return Ok(None);
        }
        let Some(review) = self
            .reader
            .query_opt(
                "SELECT game_id::text, confirmed_block, models FROM herald_game_review_snapshots
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND finalized",
                &[&self.chain, &self.world, &game],
            )
            .await
            .map_err(|error| ReviewError::Store(error.to_string()))?
        else {
            return Ok(None);
        };
        let scope_keys = self.review_scope_keys(game, actor, visit).await?;
        let keys: Vec<String> = std::iter::once(SHARED_REVIEW_KEY.to_string()).chain(scope_keys).collect();
        let facts = self
            .reader
            .query(
                "SELECT model, fact::text FROM herald_game_review_rows
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND scope_keys && (SELECT $4::text[])
                 ORDER BY model_index, row_index",
                &[&self.chain, &self.world, &game, &keys],
            )
            .await
            .map_err(|error| ReviewError::Store(error.to_string()))?;
        let names: Vec<String> = review.get(2);
        let mut rows: HashMap<String, Vec<Value>> = names.iter().map(|model| (model.clone(), Vec::new())).collect();
        for fact in &facts {
            let model: String = fact.get(0);
            let value: Value = serde_json::from_str(fact.get(1)).map_err(|error| ReviewError::Store(error.to_string()))?;
            rows.get_mut(&model).ok_or(ReviewError::Store("Review row of an unlisted model".into()))?.push(value);
        }
        let models: Vec<Value> =
            names.iter().map(|model| json!({ "model": model, "rows": rows.remove(model).unwrap_or_default() })).collect();
        let snapshot = json!({
            "game_id": review.get::<_, String>(0),
            "confirmed_block": review.get::<_, i64>(1),
            "models": models,
        });
        Ok(Some(normalize_archived_troops(&snapshot.to_string())))
    }

    async fn review_scope_keys(&self, game: &str, actor: Option<&str>, visit: Option<&str>) -> Result<HashSet<String>, ReviewError> {
        let rules = self.review_rules(game).await.map_err(ReviewError::Store)?;
        let expedition = ExpeditionRules::read(rules.get("SliceRules"), rules.get("GameRegistry"), rules.get("SettlementRules"))
            .map_err(ReviewError::Scope)?;
        let end_at = rules.get("GameRegistry").map_or(0, |registry| number(field(registry, "end_at")));
        let mut found = FoundInputs::new();
        loop {
            let reader = ReviewReader { found: &found, missing: RefCell::default() };
            let derived = derive_scope(actor, end_at, expedition, &reader, visit).and_then(|scope| stored_keys(&scope.keys()?, &reader));
            let missing = reader.missing.into_inner();
            if missing.is_empty() {
                return derived.map_err(ReviewError::Scope);
            }
            self.read_scope_inputs(game, missing, &mut found).await.map_err(ReviewError::Store)?;
        }
    }

    async fn review_rules(&self, game: &str) -> Result<HashMap<String, Fact>, String> {
        let rows = self
            .reader
            .query(
                "SELECT DISTINCT ON (model) model, fact::text FROM herald_game_review_rows
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND model = ANY($4::text[])
                 ORDER BY model, row_index",
                &[&self.chain, &self.world, &game, &TABLES.scope_rule_models],
            )
            .await
            .map_err(failed)?;
        rows.iter().map(|row| Ok((row.get(0), review_value(row.get(1))?.1))).collect()
    }

    async fn read_scope_inputs(&self, game: &str, keys: Vec<String>, found: &mut FoundInputs) -> Result<(), String> {
        let rows = self
            .reader
            .query(
                "SELECT fact::text, input_keys FROM herald_game_review_rows
                 WHERE chain = $1 AND world_address = $2 AND game_id = $3::text::numeric AND input_keys && (SELECT $4::text[])
                 ORDER BY model_index, row_index",
                &[&self.chain, &self.world, &game, &keys],
            )
            .await
            .map_err(failed)?;
        for key in keys {
            found.insert(key, Vec::new());
        }
        for row in &rows {
            let fact = review_value(row.get(0))?;
            for key in row.get::<_, Vec<String>>(1) {
                if let Some(hits) = found.get_mut(&key) {
                    hits.push(fact.clone());
                }
            }
        }
        Ok(())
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
    let told = value["story"].as_object().and_then(|story| story.keys().next()).filter(|_| name.as_str() == STORY_EVENT);
    let kind = told.unwrap_or(name).clone();
    Some(subjects(&value).map(|subjects| {
        json!({
            "model": name,
            "kind": kind,
            "game_id": game,
            "block_number": block,
            "transaction_hash": place.transaction_hash.hex(),
            "transaction_index": place.transaction_index,
            "event_index": place.event_index,
            "subjects": subjects,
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

fn subjects(value: &Value) -> Result<Vec<String>, String> {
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
    Ok([distinct(owners, Felt::hex)?, distinct(entities, Felt::decimal)?].concat())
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
