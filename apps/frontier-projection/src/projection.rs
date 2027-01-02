use crate::{
    felt::Felt,
    fold::Fold,
    frontier::{DayClosing, opening_timestamp},
    handover::Handed,
    http,
    live::{Duty, Shared},
    outcome::{Outcome, outcomes},
    overlay::{Overlay, Told},
    review_freeze,
    stream::{Acting, Hub},
    watch::{HeadPhases, Phase},
    world::World,
};
use axum::{Router, routing::any};
use herald::{
    Error, Projection, ReceiptSource, Worlds,
    rpc::Rpc,
    schema::Registry,
    stream::{Batch, Stream},
};
use parking_lot::Mutex;
use std::{sync::Arc, time::Instant};
use tokio_postgres::Transaction;

const SLUG: &str = "frontier";

pub struct Frontier {
    shared: Arc<Shared>,
    document: String,
    rpc: Rpc,
    staged: Mutex<Option<Staged>>,
    prepared: Mutex<Option<(u64, Fold)>>,
    handed: Mutex<Option<Handed>>,
    waiting: Mutex<Waiting>,
}

struct Staged {
    world: World,
    derived: Vec<Told>,
    outcomes: Vec<Outcome>,
    phases: HeadPhases,
    received: Instant,
}

#[derive(Default)]
struct Waiting {
    committed: Option<World>,
    blocks: Vec<Delivery>,
    outcomes: Vec<Outcome>,
    head: Option<(u64, i64)>,
}

struct Delivery {
    block: Option<u64>,
    provisional: bool,
    hash: Option<String>,
    rows: Vec<Told>,
}

impl Waiting {
    fn append(&mut self, batch: &Batch, derived: Vec<Told>, outcomes: Vec<Outcome>) {
        self.outcomes.extend(outcomes);
        for (number, rows) in &batch.changes.blocks {
            self.blocks.push(Delivery {
                block: Some(*number),
                provisional: false,
                hash: None,
                rows: changes(rows),
            });
        }
        if !derived.is_empty() {
            if let Some(last) = self.blocks.last_mut()
                && last.block == Some(batch.block)
                && !last.provisional
            {
                last.rows.extend(derived);
            } else {
                self.blocks.push(Delivery {
                    block: Some(batch.block),
                    provisional: false,
                    hash: None,
                    rows: derived,
                });
            }
        }
        for play in &batch.changes.plays {
            self.blocks.push(Delivery {
                block: play.block,
                provisional: true,
                hash: Some(play.hash.clone()),
                rows: changes(&play.rows),
            });
        }
        if !batch.changes.taken_back.is_empty() {
            self.blocks.push(Delivery {
                block: Some(batch.block),
                provisional: true,
                hash: None,
                rows: changes(&batch.changes.taken_back),
            });
        }
    }

    fn coalesce(blocks: &mut [Delivery]) {
        if blocks.len() > 1 {
            let mut previous = std::collections::HashMap::new();
            let key = |row: &Told| (row.change.model.clone(), row.change.entity.clone());
            for row in blocks.iter().flat_map(|block| &block.rows) {
                previous
                    .entry(key(row))
                    .or_insert_with(|| row.previous.clone());
            }
            for block in blocks.iter_mut().rev() {
                block.rows.retain_mut(|row| {
                    let Some(first) = previous.remove(&key(row)) else {
                        return false;
                    };
                    row.previous = first;
                    true
                });
            }
        }
    }

    fn flush(&mut self, shared: &Shared, hub: &mut Hub) {
        let Some(world) = self.committed.take() else {
            return;
        };
        shared.publish(&world);
        for (game, stop) in world.fold.stops() {
            hub.end_game(*game, &stop.error);
        }
        let mut blocks = std::mem::take(&mut self.blocks);
        Self::coalesce(&mut blocks);
        for block in blocks {
            shared.broadcast(
                hub,
                block.rows,
                block.block,
                block.provisional,
                block.hash.as_deref(),
                None,
            );
        }
        shared.publish_outcomes(hub, std::mem::take(&mut self.outcomes));
        self.head = world
            .confirmed_timestamp
            .map(|timestamp| (world.confirmed_block, timestamp));
        shared.heads.send_replace(world.confirmed_block);
    }
}

fn changes(rows: &[Told]) -> Vec<Told> {
    rows.iter()
        .map(|row| Told {
            change: row.change.clone(),
            previous: row.previous.clone(),
        })
        .collect()
}

impl Frontier {
    pub fn new(shared: Arc<Shared>, document: String, rpc: Rpc) -> Self {
        Self {
            shared,
            document,
            rpc,
            staged: Mutex::default(),
            prepared: Mutex::default(),
            handed: Mutex::default(),
            waiting: Mutex::default(),
        }
    }

    fn stage(&self, batch: &Batch, before: &World) -> Result<Staged, String> {
        let received = Instant::now();
        let phases = HeadPhases::start();
        let (world, derived) = phases.time(
            if batch.confirmed {
                Phase::Fold
            } else {
                Phase::Overlay
            },
            || self.candidate(batch, before.clone()),
        )?;
        let outcomes = outcomes(batch, &self.shared.head().world.overlay.transactions)?;
        Ok(Staged {
            world,
            derived,
            outcomes,
            phases,
            received,
        })
    }

    fn before(&self, batch: &Batch) -> Result<World, String> {
        let mut before = self
            .waiting
            .lock()
            .committed
            .clone()
            .unwrap_or_else(|| self.shared.head().world.clone());
        if let Some(game) = batch.replaying {
            let stop = before
                .fold
                .stops()
                .get(&game)
                .ok_or("Missing stopped game")?;
            if batch.block != stop.block {
                return Ok(self
                    .staged
                    .lock()
                    .take()
                    .ok_or("Missing prior recovery block")?
                    .world);
            }
            before.confirmed_timestamp = None;
        }
        Ok(before)
    }

    fn candidate(&self, batch: &Batch, mut world: World) -> Result<(World, Vec<Told>), String> {
        let timestamp = batch.timestamp.ok_or("Missing block timestamp")? as i64;
        if !batch.confirmed {
            world.clock = world.clock.max(timestamp);
        }
        let mut derived;
        if batch.confirmed {
            derived = world.fold.update(batch, &self.shared.definitions)?;
            world.confirmed_block = batch.block;
            world.confirmed_timestamp = Some(timestamp);
            let shown = self.shared.head().world.overlay.fold.clone();
            world.overlay = Overlay::new(&world.fold);
            world.overlay.shown = shown;
            world.overlay.block = Some(batch.block + 1);
        } else {
            let mut overlay = Overlay::new(&world.fold);
            overlay.block = Some(batch.block);
            overlay.shown = world.overlay.fold;
            derived = overlay.fold.update(batch, &self.shared.definitions)?;
            world.overlay = overlay;
        }
        let previous = self.shared.head();
        let shown = &previous.world.overlay;
        let games: std::collections::BTreeSet<_> = shown
            .transactions
            .iter()
            .flat_map(|tx| &tx.changes)
            .filter(|change| crate::rules::changes_rules(&change.model))
            .filter_map(|change| change.game)
            .collect();
        for game in games {
            derived.retain(|change| change.game != Some(game));
            derived.extend(
                world
                    .overlay
                    .fold
                    .changed_rules(&shown.fold, &batch.registry, game),
            );
        }
        let rows = derived
            .into_iter()
            .map(|change| {
                let model = batch.registry.model(&change.model).expect("derived model");
                let previous = shown
                    .fold
                    .current(model, change.game.unwrap_or(0), &change.entity)
                    .cloned();
                Told { change, previous }
            })
            .collect();
        Ok((world, rows))
    }

    async fn record(
        &self,
        tx: &Transaction<'_>,
        batch: &Batch,
        before: &World,
    ) -> Result<(), Error> {
        let previous = match before.confirmed_timestamp {
            Some(timestamp) => timestamp,
            None => {
                opening_timestamp(&self.rpc, &before.fold, &batch.registry, batch.block).await?
            }
        };
        let mut closing = DayClosing::new(previous);
        if batch.block > 0 {
            closing.before_block(
                &before.fold,
                &batch.registry,
                batch.block,
                batch.timestamp.ok_or("Missing timestamp")? as i64,
                batch.replaying,
            )?;
        }
        Ok(self.shared.history.record(tx, batch, &closing).await?)
    }

    fn restored(&self, stream: &Stream) -> Result<(), String> {
        let Some((height, view)) = stream.confirmed() else {
            return Ok(());
        };
        let shared = &self.shared;
        let mut fold = match self.prepared.lock().take() {
            Some((from, mut prepared))
                if prepared.stops().iter().eq(view.stopped_games().iter()) =>
            {
                if let Some(changes) = stream.changes_since(from) {
                    prepared.catch_up(&shared.registry, &shared.definitions, &view, changes)?;
                    prepared
                } else {
                    Fold::index(&shared.registry, &shared.definitions, &view)?
                }
            }
            _ => Fold::index(&shared.registry, &shared.definitions, &view)?,
        };
        review_freeze::archive_finalized(&self.shared, &mut fold, height)?;
        let mut world = self.shared.head().world.clone();
        let (block, shown) = stream.snapshot();
        world.fold = fold;
        world.confirmed_block = height;
        world.overlay = Overlay::new(&world.fold);
        world.overlay.block = Some(height + 1);
        if block.is_some_and(|b| b > height) {
            let changes = stream
                .overlay_transactions()
                .iter()
                .flat_map(|tx| tx.changes.iter());
            world
                .overlay
                .fold
                .catch_up(&shared.registry, &shared.definitions, &shown, changes)?;
        }
        world.overlay.transactions = stream.overlay_transactions().to_vec();
        let handed = self.handed.lock().take();
        if let Some(state) = &handed {
            if state.confirmed_block != height {
                return Err("Transferred Frontier height differs from confirmed checkpoint".into());
            }
            world.clock = state.clock;
            world.confirmed_timestamp = state.confirmed_timestamp;
        } else if let Some((block, timestamp)) = self.shared.history.restored_time
            && block == height
        {
            world.confirmed_timestamp = Some(timestamp);
            world.clock = timestamp;
        }
        self.shared.publish(&world);
        if let Some(state) = handed {
            self.shared.adopt(state)?;
            println!(
                "{}",
                serde_json::json!({"event":"herald_took_over","block":height})
            );
        }
        println!(
            "{}",
            serde_json::json!({"event":"herald_native_loaded","checkpointBlock":height,"decoded_events":0,"retained_rows":world.fold.retained_rows()})
        );
        Ok(())
    }

    fn deliver(&self, stream: &Stream, batch: &Batch) -> Result<(), String> {
        let Some(mut staged) = self.staged.lock().take() else {
            return self.restored(stream);
        };
        if batch.replaying.is_some() {
            return self.restored(stream);
        }
        let shared = &self.shared;
        if batch.confirmed {
            review_freeze::archive_finalized(shared, &mut staged.world.fold, batch.block)?;
            staged.world.overlay.fold = staged.world.fold.clone();
        }
        staged.world.overlay.transactions = stream.overlay_transactions().to_vec();
        let mut hub = shared.hub.lock();
        let mut waiting = self.waiting.lock();
        staged.phases.time(Phase::Publish, || {
            if batch.confirmed {
                waiting.committed = Some(staged.world);
                if shared.head().ready {
                    waiting.append(batch, staged.derived, staged.outcomes);
                }
                if batch.block >= batch.poll_target {
                    waiting.flush(shared, &mut hub);
                }
            } else {
                waiting.flush(shared, &mut hub);
                let previous_clock = shared.head().world.clock;
                shared.publish(&staged.world);
                shared.broadcast(
                    &mut hub,
                    staged.derived,
                    Some(batch.block),
                    true,
                    None,
                    None,
                );
                shared.publish_outcomes(&mut hub, staged.outcomes);
                self.publish_plays(&mut hub, batch, staged.received);
                if staged.world.clock > previous_clock {
                    shared.publish_heads(&mut hub, batch.block, staged.world.clock, true);
                }
            }
        });
        if batch.confirmed {
            shared.latency.record_head(&staged.phases, 0);
        } else {
            shared.latency.record_receipt(staged.received.elapsed());
        }
        Ok(())
    }

    fn confirm_head(&self, hub: &mut Hub, block: u64, timestamp: i64) {
        let head = self.shared.head();
        if timestamp > head.world.clock {
            let mut world = head.world.clone();
            world.clock = timestamp;
            self.shared.publish(&world);
        }
        self.shared.publish_heads(hub, block, timestamp, false);
    }

    fn publish_plays(&self, hub: &mut Hub, batch: &Batch, received: Instant) {
        let shared = &self.shared;
        for play in &batch.changes.plays {
            if play.rows.is_empty() {
                continue;
            }
            let acting = batch
                .receipts
                .iter()
                .find(|r| r.hash == play.hash)
                .and_then(|r| r.call.sender_address.as_deref())
                .and_then(Felt::parse)
                .map(|actor| Acting {
                    actor: actor.hex(),
                    received,
                });
            hub.count_receipt(acting.is_some());
            shared.broadcast(
                hub,
                changes(&play.rows),
                play.block,
                true,
                Some(&play.hash),
                acting.as_ref(),
            );
        }
        shared.broadcast(
            hub,
            changes(&batch.changes.taken_back),
            Some(batch.block),
            true,
            None,
            None,
        );
    }
}

impl Projection for Frontier {
    fn registry(&self, slug: &str, _: &str) -> Result<Option<Registry>, Error> {
        Ok((slug == SLUG)
            .then(|| crate::load_registry(&self.document))
            .transpose()?)
    }

    fn receipt_source(&self) -> ReceiptSource {
        ReceiptSource::Transactions
    }

    async fn apply(
        &self,
        tx: Option<&Transaction<'_>>,
        _: &str,
        batch: &Batch,
    ) -> Result<(), Error> {
        if batch.registry.world != self.shared.registry.world {
            return Ok(());
        }
        let before = self.before(batch)?;
        let staged = self.stage(batch, &before)?;
        if batch.confirmed {
            staged
                .phases
                .io(self.record(tx.ok_or("Missing SQL transaction")?, batch, &before))
                .await?;
        }
        self.staged.lock().replace(staged);
        Ok(())
    }

    fn published(&self, slug: &str, stream: &Stream, batch: Option<&Batch>) {
        if slug != SLUG {
            return;
        }
        let result = match batch {
            Some(batch) => self.deliver(stream, batch),
            None => self.restored(stream),
        };
        if let Err(error) = result {
            panic!("Frontier publication failed: {error}");
        }
    }

    fn routes(&self, worlds: Arc<Worlds>) -> Router {
        assert!(
            worlds.manifest()["games"][SLUG].is_object(),
            "Missing deployed Frontier release"
        );
        self.shared
            .worlds
            .set(Arc::downgrade(&worlds))
            .expect("registered once");
        Router::new()
            .route("/{*path}", any(http::answer))
            .with_state(self.shared.clone())
    }

    fn caught_up(&self, slug: &str, _: &Stream) {
        if slug == SLUG {
            let mut hub = self.shared.hub.lock();
            if let Some((block, timestamp)) = self.waiting.lock().head.take() {
                self.confirm_head(&mut hub, block, timestamp);
            }
        }
    }

    fn handover_prepare(&self, slug: &str, stream: &Stream) {
        if slug != SLUG {
            return;
        }
        if let Some((height, view)) = stream.confirmed() {
            let fold = Fold::index(&self.shared.registry, &self.shared.definitions, &view)
                .expect("valid Frontier checkpoint");
            self.prepared.lock().replace((height, fold));
        }
    }

    fn handover_begin(&self) {
        let mut hub = self.shared.hub.lock();
        self.shared.duty.send_replace(Duty::HandingOver);
        let mut waiting = self.waiting.lock();
        waiting.flush(&self.shared, &mut hub);
        if let Some((block, timestamp)) = waiting.head.take() {
            self.confirm_head(&mut hub, block, timestamp);
        }
    }

    fn handover_abort(&self) {
        self.shared.duty.send_replace(Duty::Streaming);
    }

    fn handover_completed(&self, elapsed: std::time::Duration) {
        self.shared.duty.send_replace(Duty::HandedOver);
        println!(
            "{}",
            serde_json::json!({"event":"herald_handed_over","durationMs":elapsed.as_millis()})
        );
    }

    fn handover_export(&self) -> Result<Vec<u8>, Error> {
        let mut compressed =
            flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
        serde_json::to_writer(&mut compressed, &self.shared.export())?;
        Ok(compressed.finish()?)
    }

    fn handover_import(&self, bytes: &[u8]) -> Result<(), Error> {
        let reader = flate2::read::ZlibDecoder::new(bytes);
        self.handed
            .lock()
            .replace(serde_json::from_reader(std::io::BufReader::new(reader))?);
        Ok(())
    }
}

#[cfg(test)]
#[path = "orders.rs"]
mod orders;
