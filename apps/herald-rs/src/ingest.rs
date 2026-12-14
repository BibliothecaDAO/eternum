use crate::decode::{Decoded, Decoder, Position};
use crate::felt::Felt;
use crate::fold::{Change, Fold, Stop};
use crate::frontier::DayClosing;
use crate::outcome::{BlockOutline, outline};
use crate::rpc::{Block, RawEvent, Rpc};
use crate::rules::{ReleaseDefinitions, apply_release_rules, changes_rules};
use crate::schema::Registry;
use serde_json::json;

pub const REPLAY_WINDOW_BLOCKS: u64 = 64;
const REPLAY_EVENT_BUDGET: usize = 16_384;

pub struct Rejected {
    pub block: u64,
    pub transaction_hash: String,
    pub reason: String,
}

pub enum ReplayError {
    Rejected(Rejected),
    Read(String),
}

pub type BlockChanges = (u64, Vec<Change>);

type BlockReceipts = Vec<(String, Vec<Decoded>)>;

pub struct Window {
    pub from: u64,
    pub through_block: u64,
    pub timestamp: Option<u64>,
    pub decoded_events: usize,
    pub outlines: Vec<BlockOutline>,
    receipts: Vec<(u64, u64, BlockReceipts)>,
}

pub struct Ingestion<'a> {
    pub registry: &'a Registry,
    pub definitions: &'a ReleaseDefinitions,
}

impl Window {
    pub fn events(&self) -> impl Iterator<Item = &Decoded> {
        self.receipts.iter().flat_map(|(_, _, receipts)| receipts.iter().flat_map(|(_, decoded)| decoded))
    }
}

impl<'a> Ingestion<'a> {
    pub async fn read_window(&self, rpc: &Rpc, from: u64, to: u64) -> Result<Window, ReplayError> {
        let mut receipts = Vec::new();
        let mut outlines = Vec::new();
        let mut events = 0usize;
        let mut through = to;
        let mut timestamp = None;
        for number in from.max(self.registry.deployment_block)..=to {
            let block = rpc
                .read_block(number, self.registry.world)
                .await
                .map_err(ReplayError::Read)?;
            events += block.transactions.iter().map(Vec::len).sum::<usize>();
            receipts.push((
                number,
                block.timestamp,
                self.decode_block(&block).map_err(ReplayError::Rejected)?,
            ));
            outlines.push(outline(&block).map_err(|(transaction_hash, reason)| {
                ReplayError::Rejected(Rejected { block: number, transaction_hash, reason })
            })?);
            through = number;
            timestamp = Some(block.timestamp);
            if events >= REPLAY_EVENT_BUDGET {
                break;
            }
        }
        Ok(Window {
            from,
            through_block: through,
            timestamp,
            decoded_events: events,
            outlines,
            receipts,
        })
    }

    pub fn apply_window(&self, fold: &mut Fold, window: &Window, closing: &mut DayClosing) -> Result<Vec<BlockChanges>, Rejected> {
        let mut blocks = Vec::new();
        for (block, timestamp, receipts) in &window.receipts {
            closing
                .before_block(fold, self.registry, *block, *timestamp as i64)
                .map_err(|reason| Rejected { block: *block, transaction_hash: receipts.first().map_or_else(String::new, |(hash, _)| hash.clone()), reason })?;
            let mut changes = Vec::new();
            for (transaction_hash, receipt) in receipts {
                self.apply_receipt(fold, (*block, transaction_hash), receipt, &mut changes)
                    .map_err(|reason| Rejected {
                        block: *block,
                        transaction_hash: transaction_hash.clone(),
                        reason,
                    })?;
            }
            if !changes.is_empty() {
                blocks.push((*block, changes));
            }
        }
        Ok(blocks)
    }

    fn decode_block(&self, block: &Block) -> Result<BlockReceipts, Rejected> {
        block
            .transactions
            .iter()
            .zip(&block.hashes)
            .enumerate()
            .map(|(transaction_index, (events, hash))| {
                let decoded = self.decode_receipt(Some(block.number), hash, transaction_index, events).map_err(|reason| Rejected {
                    block: block.number,
                    transaction_hash: hash.clone(),
                    reason,
                })?;
                Ok((hash.clone(), decoded))
            })
            .collect()
    }

    pub fn decode_receipt(&self, block: Option<u64>, hash: &str, transaction_index: usize, events: &[RawEvent]) -> Result<Vec<Decoded>, String> {
        let decoder = Decoder { registry: self.registry };
        events
            .iter()
            .map(|event| {
                let position = Position { block, transaction_hash: hash, transaction_index, event_index: event.index };
                decoder.decode(&event.keys, &event.data, self.registry.world, &position).or_else(|reason| {
                    let game = decoder.game_named_by(&event.keys, &event.data).ok_or_else(|| reason.clone())?;
                    Ok(Decoded::Unreadable { game, reason })
                })
            })
            .collect()
    }

    pub fn apply_receipt(&self, fold: &mut Fold, (block, hash): (u64, &str), decoded: &[Decoded], changes: &mut Vec<Change>) -> Result<(), String> {
        loop {
            let mut next = fold.clone();
            let mut applied = Vec::new();
            match self.apply_events(&mut next, decoded, &mut applied) {
                Ok(()) => {
                    *fold = next;
                    changes.extend(applied);
                    return Ok(());
                }
                Err((None, reason)) => return Err(reason),
                Err((Some(game), error)) => {
                    eprintln!("{}", json!({ "event": "herald_game_stopped", "gameId": game.to_string(), "block": block, "transactionHash": hash, "error": error }));
                    fold.stop(game, Stop { block, transaction_hash: hash.to_string(), error });
                }
            }
        }
    }

    fn apply_events(&self, fold: &mut Fold, decoded: &[Decoded], changes: &mut Vec<Change>) -> Result<(), (Option<u32>, String)> {
        let mut released = Vec::new();
        for event in decoded {
            let game = event.game(self.registry);
            changes.extend(fold.apply(self.registry, event).map_err(|reason| (game, reason))?);
            if fold.follows(game) && changes_rules(event, self.registry).map_err(|reason| (game, reason))? && !released.contains(&game) {
                released.push(game);
            }
        }
        for game in released {
            let named = Felt::from_u64(game.map_or(0, u64::from));
            apply_release_rules(self.registry, self.definitions, fold, named, changes).map_err(|reason| (game, reason))?;
        }
        Ok(())
    }
}
