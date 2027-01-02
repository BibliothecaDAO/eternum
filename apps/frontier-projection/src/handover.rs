use crate::stream::DelRow;
use crate::subscription::{Selection, Shown};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

#[derive(Serialize, Deserialize)]
pub struct Handed {
    pub confirmed_block: u64,
    pub confirmed_timestamp: Option<i64>,
    pub clock: i64,
    pub rings: Vec<HandedRing>,
    pub identities: Vec<DelRow>,
    pub streams: Vec<HandedStream>,
    #[serde(default)]
    pub texts: Vec<HandedText>,
}

#[derive(Serialize, Deserialize)]
pub struct HandedRing {
    pub game: u32,
    pub region: i64,
    pub day: i64,
    pub felts: Vec<String>,
}

#[derive(Serialize, Deserialize)]
pub struct HandedStream {
    pub selection: Selection,
    pub epoch: String,
    pub seq: u64,
    pub visible: Vec<usize>,
    pub shown: Shown,
}

#[derive(Serialize, Deserialize)]
pub struct HandedText {
    pub age_ms: u64,
    pub rest: Arc<str>,
    pub told: Vec<HandedPlace>,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct HandedPlace(pub usize, pub usize, pub u64);
