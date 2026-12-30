use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use parking_lot::Mutex;
use serde_json::{Value, json};
use tokio::sync::{mpsc, watch};

use crate::decode::{Decoded, Decoder, row_key};
use crate::felt::Felt;
use crate::fold::Fold;
use crate::handover::HandedRing;
use crate::schema::Registry;
use crate::scope::{Scope, entity_home_namespace};
use crate::stream::SetRow;
use crate::tables::TABLES;

pub const RING_MODEL: &str = "TileOpt";

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct RingDay {
    pub game: u32,
    pub region: i64,
    pub day: i64,
}

struct Ring {
    felts: Vec<Felt>,
    rows: Vec<SetRow>,
}

#[derive(Default)]
struct Rings {
    rings: HashMap<RingDay, Ring>,
    by_key: HashMap<Arc<str>, SetRow>,
    fetching: HashSet<RingDay>,
    failed: HashMap<RingDay, i64>,
}

pub type RingRequests = mpsc::UnboundedReceiver<(RingDay, i64)>;

pub struct HomeRing {
    rings: Mutex<Rings>,
    requests: mpsc::UnboundedSender<(RingDay, i64)>,
    answered: watch::Sender<()>,
}

fn ring_days(game: u32, scope: &Scope) -> Result<Vec<(RingDay, i64)>, String> {
    let Some(expedition) = scope.expedition.as_ref().filter(|expedition| expedition.day >= 0) else {
        return Ok(Vec::new());
    };
    let ring_day = |home: &String| {
        let region = entity_home_namespace(&Value::String(home.clone()))?;
        Ok((RingDay { game, region, day: expedition.day }, expedition.day_start))
    };
    expedition.realms.iter().map(ring_day).collect()
}

impl HomeRing {
    pub fn new() -> (HomeRing, RingRequests) {
        let (requests, received) = mpsc::unbounded_channel();
        (HomeRing { rings: Mutex::default(), requests, answered: watch::Sender::default() }, received)
    }

    pub fn rows(&self, game: u32, scope: &Scope) -> Result<Vec<SetRow>, String> {
        let mut rows = Vec::new();
        let days = ring_days(game, scope)?;
        let mut rings = self.rings.lock();
        for (day, day_start) in days {
            match rings.rings.get(&day) {
                Some(cached) => rows.extend(cached.rows.iter().cloned()),
                None => self.fetch(&mut rings, day, day_start),
            }
        }
        Ok(rows)
    }

    pub async fn until_read(&self, game: u32, scope: &Scope) -> Result<(), String> {
        self.rows(game, scope)?;
        let days = ring_days(game, scope)?;
        let mut answered = self.answered.subscribe();
        let read = answered.wait_for(|()| {
            let rings = self.rings.lock();
            days.iter().all(|(day, _)| !rings.fetching.contains(day))
        });
        read.await.map(|_| ()).map_err(|error| error.to_string())
    }

    pub fn row(&self, key: &str) -> Option<SetRow> {
        self.rings.lock().by_key.get(key).cloned()
    }

    pub fn retry(&self, streamed: &[u32]) {
        let mut rings = self.rings.lock();
        rings.failed.retain(|day, _| streamed.contains(&day.game));
        let failed: Vec<(RingDay, i64)> = rings.failed.iter().map(|(day, timestamp)| (*day, *timestamp)).collect();
        for (day, timestamp) in failed {
            self.fetch(&mut rings, day, timestamp);
        }
    }

    fn fetch(&self, rings: &mut Rings, day: RingDay, timestamp: i64) {
        if rings.fetching.insert(day) {
            let _ = self.requests.send((day, timestamp));
        }
    }

    pub fn hand_over(&self) -> Vec<HandedRing> {
        let rings = self.rings.lock();
        let handed = |(day, ring): (&RingDay, &Ring)| HandedRing { game: day.game, region: day.region, day: day.day, felts: ring.felts.iter().map(Felt::hex).collect() };
        rings.rings.iter().map(handed).collect()
    }

    pub fn adopt(&self, registry: &Registry, rings: Vec<HandedRing>) -> Result<(), String> {
        for HandedRing { game, region, day, felts } in rings {
            let felts = felts.iter().map(|felt| Felt::parse(felt).ok_or_else(|| format!("Invalid felt {felt}"))).collect::<Result<Vec<_>, _>>()?;
            let day = RingDay { game, region, day };
            if !self.holds(day, &felts) {
                let rows = ring_rows(registry, game, &felts)?;
                self.accept(day, felts, rows);
            }
        }
        Ok(())
    }

    fn holds(&self, day: RingDay, felts: &[Felt]) -> bool {
        self.rings.lock().rings.get(&day).is_some_and(|ring| ring.felts == felts)
    }

    pub fn accept(&self, day: RingDay, felts: Vec<Felt>, rows: Vec<SetRow>) {
        let mut rings = self.rings.lock();
        rings.fetching.remove(&day);
        rings.failed.remove(&day);
        let earlier: Vec<RingDay> = rings
            .rings
            .keys()
            .filter(|ring| ring.game == day.game && ring.region == day.region && ring.day < day.day - 1)
            .copied()
            .collect();
        for ring in earlier {
            for row in rings.rings.remove(&ring).into_iter().flat_map(|ring| ring.rows) {
                rings.by_key.remove(&row.row.key);
            }
        }
        for row in &rows {
            rings.by_key.insert(row.row.key.clone(), row.clone());
        }
        rings.rings.insert(day, Ring { felts, rows });
        drop(rings);
        self.answered.send_replace(());
    }

    pub fn fail(&self, day: RingDay, timestamp: i64, error: &str) {
        let mut rings = self.rings.lock();
        rings.fetching.remove(&day);
        rings.failed.insert(day, timestamp);
        drop(rings);
        self.answered.send_replace(());
        eprintln!(
            "{}",
            json!({ "event": "herald_home_ring_failed", "gameId": day.game.to_string(), "regionId": day.region, "error": error })
        );
    }
}

pub fn ring_call(registry: &Registry, day: RingDay, timestamp: i64, block: u64) -> Value {
    json!([
        {
            "contract_address": registry.world.hex(),
            "entry_point_selector": TABLES.home_ring_selector,
            "calldata": [format!("{:#x}", day.game), format!("{:#x}", day.region), format!("{:#x}", timestamp)],
        },
        { "block_number": block },
    ])
}

pub fn ring_rows(registry: &Registry, game: u32, felts: &[Felt]) -> Result<Vec<SetRow>, String> {
    let count = felts.first().and_then(Felt::low_u64).map(|count| count as usize);
    let Some(count) = count.filter(|count| felts.len() == 1 + count * 4) else {
        return Err(format!("expedition_home_ring returned {} felts, not a length and its tiles", felts.len()));
    };
    let model_index = registry.model(RING_MODEL).ok_or("TileOpt is absent from the schema")?;
    let model = &registry.models[model_index];
    let decoder = Decoder { registry };
    let scale: u128 = TABLES.tile_packing.biome_scale.parse().map_err(|_| "Invalid biome scale")?;
    let flag: u128 = TABLES.tile_packing.reward_extracted_flag.parse().map_err(|_| "Invalid reward flag")?;
    let mut fold = Fold::new(registry);
    let model_name: Arc<str> = Arc::from(RING_MODEL);
    (0..count)
        .map(|index| {
            let tile = &felts[1 + index * 4..5 + index * 4];
            let biome = tile[3].low_u64().ok_or("Ring biome exceeds u64")? as u128;
            let data = Felt::parse(&format!("{:#x}", biome * scale + flag)).ok_or("Ring tile data is not a felt")?;
            let key_felts = [Felt::from_u64(game as u64), Felt::from_u64(0), tile[1], tile[2]];
            let tile_row = Decoded::Set {
                model: model_index,
                entity: row_key(&key_felts)?,
                key: decoder.decode_members(&model.keys, &key_felts)?,
                value: decoder.decode_members(&model.members, &[data])?,
            };
            let row = fold.apply(registry, &tile_row)?.and_then(|change| change.row);
            let row = row.ok_or_else(|| format!("Home ring tile {},{} decoded to no row", tile[1].decimal(), tile[2].decimal()))?;
            Ok(SetRow::new(model_name.clone(), row))
        })
        .collect()
}
