use crate::decode::{Decoded, Decoder};
use crate::fold::Fold;
use crate::rpc::{Block, Rpc};
use crate::rules::{ReleaseDefinitions, apply_release_rules, rule_changes};
use crate::schema::Registry;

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

type BlockReceipts = Vec<(String, Vec<Decoded>)>;

pub struct Window {
    pub through_block: u64,
    pub decoded_events: usize,
    receipts: Vec<(u64, BlockReceipts)>,
}

pub struct Ingestion<'a> {
    pub registry: &'a Registry,
    pub definitions: &'a ReleaseDefinitions,
}

impl<'a> Ingestion<'a> {
    pub async fn read_window(&self, rpc: &Rpc, from: u64, to: u64) -> Result<Window, ReplayError> {
        let mut receipts = Vec::new();
        let mut events = 0usize;
        let mut through = to;
        for number in from.max(self.registry.deployment_block)..=to {
            let block = rpc
                .read_block(number, self.registry.world)
                .await
                .map_err(ReplayError::Read)?;
            events += block.transactions.iter().map(Vec::len).sum::<usize>();
            receipts.push((
                number,
                self.decode_block(&block).map_err(ReplayError::Rejected)?,
            ));
            through = number;
            if events >= REPLAY_EVENT_BUDGET {
                break;
            }
        }
        Ok(Window {
            through_block: through,
            decoded_events: events,
            receipts,
        })
    }

    pub fn apply_window(&self, fold: &mut Fold, window: &Window) -> Result<(), Rejected> {
        for (block, receipts) in &window.receipts {
            for (transaction_hash, receipt) in receipts {
                self.apply_receipt(fold, receipt)
                    .map_err(|reason| Rejected {
                        block: *block,
                        transaction_hash: transaction_hash.clone(),
                        reason,
                    })?;
            }
        }
        Ok(())
    }

    fn decode_block(&self, block: &Block) -> Result<BlockReceipts, Rejected> {
        let decoder = Decoder {
            registry: self.registry,
        };
        block
            .transactions
            .iter()
            .zip(&block.hashes)
            .map(|(transaction, hash)| {
                let decoded = transaction
                    .iter()
                    .map(|event| decoder.decode(&event.keys, &event.data, self.registry.world))
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|reason| Rejected {
                        block: block.number,
                        transaction_hash: hash.clone(),
                        reason,
                    })?;
                Ok((hash.clone(), decoded))
            })
            .collect()
    }

    fn apply_receipt(&self, fold: &mut Fold, decoded: &[Decoded]) -> Result<(), String> {
        for event in decoded {
            fold.apply(self.registry, event)?;
        }
        for game in rule_changes(decoded, self.registry)? {
            apply_release_rules(self.registry, self.definitions, fold, game)?;
        }
        Ok(())
    }
}
