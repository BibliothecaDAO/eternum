use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use crate::felt::Felt;

const EVENT_CHUNK_SIZE: u64 = 1000;
const ATTEMPTS: u32 = 3;
const BACKOFF_MS: u64 = 100;
const BACKOFF_MAX_MS: u64 = 400;
const BLOCK_ATTEMPTS: u32 = 3;

static FAILED_READS: AtomicU64 = AtomicU64::new(0);

pub fn failed_reads() -> u64 {
    FAILED_READS.load(Ordering::Relaxed)
}

fn count_failure(read: &str, attempt: u32, of: u32, error: &str) {
    FAILED_READS.fetch_add(1, Ordering::Relaxed);
    eprintln!("{}", json!({ "event": "herald_node_read_failed", "read": read, "attempt": attempt, "of": of, "error": error }));
}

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
            match self.ask(&body).await {
                Ok(result) => return serde_json::from_value(result).map_err(|error| format!("{method}: {error}")),
                Err(error) => {
                    count_failure(method, attempt + 1, ATTEMPTS, &error);
                    last = error;
                }
            }
        }
        Err(format!("{method}: {last}"))
    }

    async fn ask(&self, body: &Value) -> Result<Value, String> {
        let response = self.client.post(&self.url).json(body).send().await.map_err(|error| error.to_string())?;
        let mut reply: Value = response.json().await.map_err(|error| error.to_string())?;
        match reply.get("error") {
            Some(error) => Err(error.to_string()),
            None => Ok(reply["result"].take()),
        }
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
                Err(error) => {
                    count_failure("the open block", attempt, BLOCK_ATTEMPTS, &error);
                    if attempt == BLOCK_ATTEMPTS {
                        return Err(error);
                    }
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
                let expected = match header.transactions.get(event.transaction_index as usize) {
                    Some(expected) => expected,
                    None if hash.is_none() => return Ok(grouped),
                    None => return Err("starknet_getEvents: outside_block".into()),
                };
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    const EMITTER: &str = "0x1";

    async fn node(answers: Vec<Value>) -> Rpc {
        counted_node(answers).await.0
    }

    async fn counted_node(answers: Vec<Value>) -> (Rpc, Arc<AtomicU64>) {
        let asked = Arc::new(AtomicU64::new(0));
        let served = asked.clone();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move {
            for answer in answers {
                let (mut socket, _) = listener.accept().await.unwrap();
                read_request(&mut socket).await;
                served.fetch_add(1, Ordering::Relaxed);
                let body = answer.to_string();
                let reply = format!("HTTP/1.1 200 OK\r\ncontent-type: application/json\r\nconnection: close\r\ncontent-length: {}\r\n\r\n{body}", body.len());
                socket.write_all(reply.as_bytes()).await.unwrap();
            }
        });
        (Rpc::new(&url), asked)
    }

    async fn read_request(socket: &mut tokio::net::TcpStream) {
        let mut request = Vec::new();
        let mut chunk = [0u8; 4096];
        loop {
            let read = socket.read(&mut chunk).await.unwrap();
            request.extend_from_slice(&chunk[..read]);
            let text = String::from_utf8_lossy(&request).to_lowercase();
            let Some(end) = text.find("\r\n\r\n") else { continue };
            let length: usize = text.split("content-length: ").nth(1).and_then(|rest| rest.split("\r\n").next()).unwrap().parse().unwrap();
            if request.len() >= end + 4 + length {
                return;
            }
        }
    }

    fn list(hash: Option<&str>, transactions: &[&str]) -> Value {
        json!({ "result": { "block_number": 7, "block_hash": hash, "timestamp": 70, "status": "ACCEPTED_ON_L2", "transactions": transactions } })
    }

    fn events(transactions: &[&str]) -> Value {
        let events: Vec<Value> = transactions
            .iter()
            .enumerate()
            .map(|(index, hash)| json!({ "from_address": EMITTER, "keys": [], "data": [], "block_number": 7, "transaction_hash": hash, "transaction_index": index, "event_index": 0 }))
            .collect();
        json!({ "result": { "events": events } })
    }

    fn emitter() -> Felt {
        Felt::parse(EMITTER).unwrap()
    }

    #[tokio::test]
    async fn a_play_that_lands_while_the_open_block_is_read_is_left_out_of_that_one_read() {
        let rpc = node(vec![list(None, &["0xa", "0xb"]), events(&["0xa", "0xb", "0xc"]), list(None, &["0xa", "0xb", "0xc"])]).await;
        let block = rpc.read_preconfirmed(emitter()).await.unwrap();
        assert_eq!(block.hashes, ["0xa", "0xb"].map(|hash| Felt::parse(hash).unwrap().hex()));
        assert_eq!(block.transactions.iter().map(Vec::len).collect::<Vec<_>>(), [1, 1]);
    }

    #[tokio::test]
    async fn an_event_beyond_a_confirmed_blocks_list_is_refused() {
        let rpc = node(vec![list(Some("0x7"), &["0xa"]), events(&["0xa", "0xb"])]).await;
        assert_eq!(rpc.read_block(7, emitter()).await.err().unwrap(), "starknet_getEvents: outside_block");
    }

    #[tokio::test]
    async fn a_node_that_keeps_failing_ends_the_read_after_three_tries() {
        let refused = || [list(None, &["0xa"]), events(&["0xb"])];
        let (rpc, asked) = counted_node((0..=BLOCK_ATTEMPTS).flat_map(|_| refused()).collect()).await;
        assert_eq!(rpc.read_preconfirmed(emitter()).await.err().unwrap(), "starknet_getEvents: transaction_mismatch");
        assert_eq!(asked.load(Ordering::Relaxed), 2 * u64::from(BLOCK_ATTEMPTS));
    }
}
