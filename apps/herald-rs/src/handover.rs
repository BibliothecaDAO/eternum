use serde::{Deserialize, Serialize};
use std::fs::{File, TryLockError};
use std::future::pending;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::mpsc;

use crate::live::Shared;
use crate::subscription::{Selection, Shown};

const LOCK: &str = "serving.lock";
const TURN: &str = "turn.lock";
const SOCKET: &str = "handover.sock";
const TAKE_OVER: &str = "take over";
const SERVING: &str = "serving";

pub const TAKE_OVER_LIMIT: Duration = Duration::from_secs(10);
const LEAVING_LIMIT: Duration = Duration::from_secs(15);
const SEAT_RETRY: Duration = Duration::from_millis(50);

pub struct Alone(File);

pub enum Seat {
    Alone(Alone),
    After(Predecessor),
}

pub struct Turn {
    directory: PathBuf,
    _held: File,
}

impl Turn {
    pub async fn wait(directory: PathBuf) -> Result<Turn, String> {
        Ok(Turn { _held: held_lock(directory.join(TURN)).await?, directory })
    }
}

impl Seat {
    pub async fn take(turn: &Turn) -> Result<Seat, String> {
        let lock = open_lock(&turn.directory.join(LOCK))?;
        let started = Instant::now();
        loop {
            match lock.try_lock() {
                Ok(()) => return Ok(Seat::Alone(Alone(lock))),
                Err(TryLockError::WouldBlock) => {}
                Err(TryLockError::Error(error)) => return Err(error.to_string()),
            }
            match Predecessor::meet(&turn.directory).await {
                Ok(before) => return Ok(Seat::After(before)),
                Err(_) if started.elapsed() < LEAVING_LIMIT => tokio::time::sleep(SEAT_RETRY).await,
                Err(error) => return Err(error),
            }
        }
    }
}

fn open_lock(path: &Path) -> Result<File, String> {
    File::options().create(true).truncate(false).write(true).open(path).map_err(|error| format!("{}: {error}", path.display()))
}

async fn held_lock(path: PathBuf) -> Result<File, String> {
    tokio::task::spawn_blocking(move || {
        let lock = open_lock(&path)?;
        lock.lock().map_err(|error| error.to_string())?;
        Ok(lock)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[derive(Serialize, Deserialize, Default)]
pub struct Meeting {
    pub confirmed_block: u64,
    pub clock: i64,
    pub rings: Vec<HandedRing>,
    pub streams: Vec<Selection>,
}

#[derive(Serialize, Deserialize)]
pub struct Handed {
    pub confirmed_block: u64,
    pub confirmed_timestamp: Option<i64>,
    pub clock: i64,
    pub rings: Vec<HandedRing>,
    pub streams: Vec<HandedStream>,
    #[serde(default)]
    pub texts: Vec<HandedText>,
    #[serde(skip_deserializing)]
    pub replay: [(); 0],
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

struct Line(BufReader<UnixStream>);

impl Line {
    async fn send(&mut self, text: &str) -> Result<(), String> {
        let stream = self.0.get_mut();
        stream.write_all(text.as_bytes()).await.map_err(|error| error.to_string())?;
        stream.write_all(b"\n").await.map_err(|error| error.to_string())
    }

    async fn hear(&mut self) -> Result<String, String> {
        let mut text = String::new();
        self.0.read_line(&mut text).await.map_err(|error| error.to_string())?;
        match text.pop() {
            Some('\n') => Ok(text),
            _ => Err("the other Herald is gone".into()),
        }
    }
}

pub struct Predecessor {
    line: Line,
    pub meeting: Meeting,
}

impl Predecessor {
    async fn meet(directory: &Path) -> Result<Predecessor, String> {
        let path = directory.join(SOCKET);
        let stream = UnixStream::connect(&path).await.map_err(|error| format!("{}: {error}", path.display()))?;
        let mut line = Line(BufReader::new(stream));
        let meeting = serde_json::from_str(&line.hear().await?).map_err(|error| error.to_string())?;
        Ok(Predecessor { line, meeting })
    }

    pub async fn hand_over(&mut self) -> Result<Handed, String> {
        self.line.send(TAKE_OVER).await?;
        serde_json::from_str(&self.line.hear().await?).map_err(|error| error.to_string())
    }

    pub async fn release(mut self) -> Result<(), String> {
        self.line.send(SERVING).await
    }
}

pub struct Successor(Line);

impl Successor {
    pub async fn serves(mut self, handed: &Handed) -> Result<(), String> {
        self.0.send(&serde_json::to_string(handed).map_err(|error| error.to_string())?).await?;
        match self.0.hear().await?.as_str() {
            SERVING => Ok(()),
            other => Err(format!("the next Herald said {other}")),
        }
    }
}

pub async fn meet_successors(turn: Turn, alone: Option<Alone>, shared: Arc<Shared>, successors: mpsc::Sender<Successor>) -> Result<(), String> {
    let _lock = match alone {
        Some(Alone(lock)) => lock,
        None => held_lock(turn.directory.join(LOCK)).await?,
    };
    let path = turn.directory.join(SOCKET);
    let _ = std::fs::remove_file(&path);
    let listener = UnixListener::bind(&path).map_err(|error| format!("{}: {error}", path.display()))?;
    drop(turn);
    tokio::select! {
        ended = meet_each(listener, &shared, successors) => ended,
        () = shared.handed_over() => pending().await,
    }
}

async fn meet_each(listener: UnixListener, shared: &Shared, successors: mpsc::Sender<Successor>) -> Result<(), String> {
    loop {
        let (stream, _) = listener.accept().await.map_err(|error| error.to_string())?;
        let mut line = Line(BufReader::new(stream));
        let meeting = serde_json::to_string(&shared.meeting()).map_err(|error| error.to_string())?;
        if line.send(&meeting).await.is_err() {
            continue;
        }
        if line.hear().await.is_ok_and(|asked| asked == TAKE_OVER) && successors.send(Successor(line)).await.is_err() {
            return Ok(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    #[test]
    fn a_herald_from_before_the_shared_texts_can_be_followed_and_can_follow() {
        let before = json!({
            "confirmed_block": 9, "confirmed_timestamp": 60, "clock": 61, "rings": [], "streams": [],
            "replay": [{ "stream": 0, "seq": 4, "age_ms": 12, "text": "{}" }],
        });
        let handed: Handed = serde_json::from_value(before).unwrap();
        assert_eq!((handed.confirmed_block, handed.clock, handed.texts.len()), (9, 61, 0));
        assert_eq!(serde_json::to_value(&handed).unwrap()["replay"], Value::Array(Vec::new()));
    }
}
