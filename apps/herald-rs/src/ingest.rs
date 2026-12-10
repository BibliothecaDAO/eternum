use crate::decode::{Decoded, Decoder};
use crate::fold::Fold;
use crate::rpc::{Block, Rpc};
use crate::rules::{ReleaseDefinitions, apply_release_rules, rule_changes};
use crate::schema::Registry;

pub const REPLAY_WINDOW_BLOCKS: u64 = 64;
const REPLAY_EVENT_BUDGET: usize = 16_384;

pub struct Rejected {
    pub block: u64,
    pub transaction_index: usize,
    pub reason: String,
}

pub enum ReplayError {
    Rejected(Rejected),
    Read(String),
}

pub struct Window {
    pub through_block: u64,
    pub decoded_events: usize,
}

pub struct Ingestion<'a> {
    pub registry: &'a Registry,
    pub definitions: &'a ReleaseDefinitions,
}

impl<'a> Ingestion<'a> {
    pub async fn replay_window(
        &self,
        rpc: &Rpc,
        fold: &mut Fold,
        from: u64,
        to: u64,
    ) -> Result<Window, ReplayError> {
        let mut blocks = Vec::new();
        let mut events = 0usize;
        let mut through = to;
        for number in from.max(self.registry.deployment_block)..=to {
            let block = rpc
                .read_block(number, self.registry.world)
                .await
                .map_err(ReplayError::Read)?;
            events += block
                .transactions
                .iter()
                .map(|transaction| transaction.len())
                .sum::<usize>();
            blocks.push(block);
            through = number;
            if events >= REPLAY_EVENT_BUDGET {
                break;
            }
        }
        let decoded: Vec<Vec<Vec<Decoded>>> = blocks
            .iter()
            .map(|block| self.decode_block(block))
            .collect::<Result<_, _>>()
            .map_err(ReplayError::Rejected)?;
        for (block, receipts) in blocks.iter().zip(decoded) {
            for (transaction_index, receipt) in receipts.iter().enumerate() {
                self.apply_receipt(fold, receipt).map_err(|reason| {
                    ReplayError::Rejected(Rejected {
                        block: block.number,
                        transaction_index,
                        reason,
                    })
                })?;
            }
        }
        Ok(Window {
            through_block: through,
            decoded_events: events,
        })
    }

    fn decode_block(&self, block: &Block) -> Result<Vec<Vec<Decoded>>, Rejected> {
        let decoder = Decoder {
            registry: self.registry,
        };
        let mut receipts = Vec::with_capacity(block.transactions.len());
        for (index, transaction) in block.transactions.iter().enumerate() {
            let mut decoded = Vec::with_capacity(transaction.len());
            for event in transaction {
                let value = decoder
                    .decode(&event.keys, &event.data, self.registry.world)
                    .map_err(|reason| Rejected {
                        block: block.number,
                        transaction_index: index,
                        reason,
                    })?;
                decoded.push(value);
            }
            receipts.push(decoded);
        }
        Ok(receipts)
    }

    pub fn apply_receipt(&self, fold: &mut Fold, decoded: &[Decoded]) -> Result<(), String> {
        for event in decoded {
            fold.apply(self.registry, event)?;
        }
        for game in rule_changes(decoded, self.registry)? {
            apply_release_rules(self.registry, self.definitions, fold, game)?;
        }
        Ok(())
    }
}
