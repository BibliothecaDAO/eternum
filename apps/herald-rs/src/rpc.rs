use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};
use std::time::Duration;

use crate::felt::Felt;

const EVENT_CHUNK_SIZE: u64 = 1000;
const ATTEMPTS: u32 = 3;
const BACKOFF_MS: u64 = 100;
const BACKOFF_MAX_MS: u64 = 400;
const BLOCK_ATTEMPTS: u32 = 3;

pub struct Rpc {
    client: reqwest::Client,
    url: String,
}

#[derive(Deserialize)]
pub struct BlockHeader {
    pub block_number: u64,
    pub block_hash: Option<String>,
    pub parent_hash: Option<String>,
    pub timestamp: u64,
    pub status: Option<String>,
    pub transactions: Vec<String>,
}

#[derive(Deserialize)]
struct EmittedEvent {
    from_address: String,
    keys: Vec<String>,
    data: Vec<String>,
    block_number: Option<u64>,
    transaction_hash: String,
    transaction_index: u64,
    event_index: u64,
}

#[derive(Deserialize)]
struct EventPage {
    events: Vec<EmittedEvent>,
    continuation_token: Option<String>,
}

pub struct RawEvent {
    pub index: u64,
    pub keys: Vec<Felt>,
    pub data: Vec<Felt>,
}

pub struct Block {
    pub number: u64,
    pub timestamp: u64,
    pub status: Option<String>,
    pub hashes: Vec<String>,
    pub transactions: Vec<Vec<RawEvent>>,
}

fn felts(values: &[String]) -> Result<Vec<Felt>, String> {
    values
        .iter()
        .map(|value| Felt::parse(value).ok_or_else(|| format!("Not a felt: {value}")))
        .collect()
}

impl Rpc {
    pub fn new(url: &str) -> Rpc {
        Rpc {
            client: reqwest::Client::builder()
                .timeout(Duration::from_secs(30))
                .build()
                .expect("http client"),
            url: url.to_string(),
        }
    }

    pub async fn request<T: DeserializeOwned>(
        &self,
        method: &str,
        params: Value,
    ) -> Result<T, String> {
        let body = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let mut last = String::new();
        for attempt in 0..ATTEMPTS {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis((BACKOFF_MS << (attempt - 1)).min(BACKOFF_MAX_MS))).await;
            }
            let response = match self.client.post(&self.url).json(&body).send().await {
                Ok(response) => response,
                Err(error) => {
                    last = error.to_string();
                    continue;
                }
            };
            let reply: Value = match response.json().await {
                Ok(reply) => reply,
                Err(error) => {
                    last = error.to_string();
                    continue;
                }
            };
            if let Some(error) = reply.get("error") {
                last = error.to_string();
                continue;
            }
            return serde_json::from_value(reply["result"].clone())
                .map_err(|error| format!("{method}: {error}"));
        }
        Err(format!("{method}: {last}"))
    }

    pub async fn chain_id(&self) -> Result<String, String> {
        self.request("starknet_chainId", json!([])).await
    }

    pub async fn block_number(&self) -> Result<u64, String> {
        self.request("starknet_blockNumber", json!([])).await
    }

    pub async fn header(&self, block: u64) -> Result<BlockHeader, String> {
        let header: BlockHeader = self
            .request(
                "starknet_getBlockWithTxHashes",
                json!([{ "block_number": block }]),
            )
            .await?;
        if header.block_number != block {
            return Err("starknet_getBlockWithTxHashes: invalid_header".into());
        }
        Ok(header)
    }

    pub async fn preconfirmed_header(&self) -> Result<BlockHeader, String> {
        self.request("starknet_getBlockWithTxHashes", json!(["pre_confirmed"])).await
    }

    pub async fn read_block(&self, block: u64, emitter: Felt) -> Result<Block, String> {
        let header = self.header(block).await?;
        let mut grouped = self.read_events(&header, emitter).await?;
        let end = self.header(block).await?;
        if end.timestamp != header.timestamp
            || end.block_hash != header.block_hash
            || end.parent_hash != header.parent_hash
            || end.transactions != header.transactions
        {
            return Err("starknet_getBlockWithTxHashes: changed_header".into());
        }
        match header.status.as_deref() {
            Some("ACCEPTED_ON_L2" | "ACCEPTED_ON_L1") => {}
            _ => return Err("starknet_getBlockWithTxHashes: invalid_finality".into()),
        }
        let transactions = (0..header.transactions.len() as u64)
            .map(|index| grouped.remove(&index).unwrap_or_default())
            .collect();
        Ok(Block {
            number: header.block_number,
            timestamp: header.timestamp,
            status: header.status.clone(),
            hashes: header
                .transactions
                .iter()
                .map(|hash| Felt::parse(hash).map_or_else(|| hash.clone(), |felt| felt.hex()))
                .collect(),
            transactions,
        })
    }

    pub async fn read_preconfirmed(&self, emitter: Felt) -> Result<Block, String> {
        let mut attempt = 1;
        loop {
            match self.try_read_preconfirmed(emitter).await {
                Ok(block) => return Ok(block),
                Err(error) if attempt == BLOCK_ATTEMPTS => return Err(error),
                Err(_) => {
                    tokio::time::sleep(Duration::from_millis((BACKOFF_MS << (attempt - 1)).min(BACKOFF_MAX_MS))).await;
                    attempt += 1;
                }
            }
        }
    }

    async fn try_read_preconfirmed(&self, emitter: Felt) -> Result<Block, String> {
        let header = self.preconfirmed_header().await?;
        let mut grouped = self.read_events(&header, emitter).await?;
        let mut end = self.preconfirmed_header().await?;
        if end.block_number != header.block_number {
            end = self.header(header.block_number).await?;
        }
        let prefix = end.transactions.len() >= header.transactions.len()
            && header.transactions.iter().zip(&end.transactions).all(|(read, again)| Felt::parse(read) == Felt::parse(again));
        if end.timestamp != header.timestamp || !prefix {
            return Err("starknet_getBlockWithTxHashes: changed_header".into());
        }
        Ok(Block {
            number: header.block_number,
            timestamp: header.timestamp,
            status: Some("PRE_CONFIRMED".into()),
            transactions: (0..header.transactions.len() as u64).map(|index| grouped.remove(&index).unwrap_or_default()).collect(),
            hashes: header.transactions.iter().map(|hash| Felt::parse(hash).map_or_else(|| hash.clone(), |felt| felt.hex())).collect(),
        })
    }

    async fn read_events(
        &self,
        header: &BlockHeader,
        emitter: Felt,
    ) -> Result<BTreeMap<u64, Vec<RawEvent>>, String> {
        let hash = header.block_hash.as_deref().filter(|hash| !hash.is_empty());
        let bound = match hash {
            Some(hash) => json!({ "block_hash": hash }),
            None => json!({ "block_number": header.block_number }),
        };
        let mut grouped: BTreeMap<u64, Vec<RawEvent>> = BTreeMap::new();
        let mut tokens = HashSet::new();
        let mut continuation: Option<String> = None;
        let mut previous: Option<(u64, u64)> = None;
        loop {
            let mut filter = json!({ "from_block": bound, "to_block": bound, "address": emitter.hex(), "chunk_size": EVENT_CHUNK_SIZE });
            if let Some(token) = &continuation {
                filter["continuation_token"] = json!(token);
            }
            let page: EventPage = self.request("starknet_getEvents", json!([filter])).await?;
            if page.events.len() as u64 > EVENT_CHUNK_SIZE {
                return Err("starknet_getEvents: invalid_page".into());
            }
            for event in page.events {
                let position = (event.transaction_index, event.event_index);
                let preconfirmed = hash.is_none() && event.block_number.is_none();
                if (event.block_number != Some(header.block_number) && !preconfirmed)
                    || Felt::parse(&event.from_address) != Some(emitter)
                    || previous.is_some_and(|earlier| position <= earlier)
                {
                    return Err("starknet_getEvents: invalid_position".into());
                }
                previous = Some(position);
                let expected = header
                    .transactions
                    .get(event.transaction_index as usize)
                    .ok_or("starknet_getEvents: outside_block")?;
                if Felt::parse(expected) != Felt::parse(&event.transaction_hash) {
                    return Err("starknet_getEvents: transaction_mismatch".into());
                }
                grouped
                    .entry(event.transaction_index)
                    .or_default()
                    .push(RawEvent {
                        index: event.event_index,
                        keys: felts(&event.keys)?,
                        data: felts(&event.data)?,
                    });
            }
            match page.continuation_token {
                Some(token) if !token.is_empty() && tokens.insert(token.clone()) => {
                    continuation = Some(token)
                }
                Some(_) => return Err("starknet_getEvents: invalid_token".into()),
                None => break,
            }
        }
        Ok(grouped)
    }
}
