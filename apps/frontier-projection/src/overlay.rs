use std::sync::Arc;
use crate::fold::Fold;
pub use herald::overlay::{OverlayTransaction, Told};

#[derive(Clone)]
pub struct Overlay {
    pub block: Option<u64>,
    pub fold: Fold,
    pub shown: Fold,
    pub transactions: Vec<Arc<OverlayTransaction>>,
}

impl Overlay {
    pub fn new(confirmed: &Fold) -> Self {
        Self { block: None, fold: confirmed.clone(), shown: confirmed.clone(), transactions: Vec::new() }
    }
}
