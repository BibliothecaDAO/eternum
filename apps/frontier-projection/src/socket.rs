use std::borrow::Cow;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::Request as Upgrade;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use futures_util::{Sink, SinkExt, Stream, StreamExt};
use hyper::upgrade::OnUpgrade;
use hyper_util::rt::TokioIo;
use serde_json::{Value, json};
use tokio::sync::mpsc;
use tokio_tungstenite::WebSocketStream;
use tokio_tungstenite::tungstenite::handshake::derive_accept_key;
use tokio_tungstenite::tungstenite::protocol::frame::coding::{Data, OpCode};
use tokio_tungstenite::tungstenite::protocol::frame::{CloseFrame, Frame};
use tokio_tungstenite::tungstenite::protocol::{Role, WebSocketConfig};
use tokio_tungstenite::tungstenite::{Error, Message};

use crate::live::Shared;
use crate::places::Place;
use crate::stream::{Outgoing, SOCKET_FRAMES};
use crate::subscription::Selection;
use crate::tables::TABLES;
use crate::watched::Watched;
use crate::world::is_finalized;

const READ_BUFFER: usize = 4 * 1024;
const FRAME_BYTES: usize = 60 * 1024;

pub struct Subscriber {
    pub selection: Selection,
    pub watched: Option<Watched>,
    pub place: Arc<Place>,
}

pub async fn upgrade(shared: Arc<Shared>, subscriber: Subscriber, request: Upgrade) -> Response {
    let (mut parts, _) = request.into_parts();
    let (Some(accept), Some(upgrading)) = (accept_key(&parts.headers), parts.extensions.remove::<OnUpgrade>()) else {
        return (StatusCode::BAD_REQUEST, "Expected a WebSocket upgrade").into_response();
    };
    tokio::spawn(async move {
        let Ok(upgraded) = upgrading.await else { return };
        let config = WebSocketConfig::default().read_buffer_size(READ_BUFFER);
        let socket = WebSocketStream::from_raw_socket(TokioIo::new(upgraded), Role::Server, Some(config)).await;
        serve(shared, subscriber, socket).await;
    });
    Response::builder()
        .status(StatusCode::SWITCHING_PROTOCOLS)
        .header(header::CONNECTION, "upgrade")
        .header(header::UPGRADE, "websocket")
        .header(header::SEC_WEBSOCKET_ACCEPT, accept)
        .body(Body::empty())
        .expect("response")
}

fn accept_key(headers: &HeaderMap) -> Option<String> {
    let text = |name: header::HeaderName| headers.get(name).and_then(|value| value.to_str().ok());
    let upgrades = text(header::UPGRADE)?.eq_ignore_ascii_case("websocket");
    let connects = text(header::CONNECTION)?.split(',').any(|token| token.trim().eq_ignore_ascii_case("upgrade"));
    let versioned = text(header::SEC_WEBSOCKET_VERSION)? == "13";
    let key = headers.get(header::SEC_WEBSOCKET_KEY)?;
    (upgrades && connects && versioned).then(|| derive_accept_key(key.as_bytes()))
}

async fn send_text<S: Sink<Message, Error = Error> + Unpin>(sink: &mut S, text: &str) -> Result<(), Error> {
    if text.len() <= FRAME_BYTES {
        return sink.send(Message::text(text)).await;
    }
    let last = text.len().div_ceil(FRAME_BYTES) - 1;
    for (index, piece) in text.as_bytes().chunks(FRAME_BYTES).enumerate() {
        let opcode = OpCode::Data(if index == 0 { Data::Text } else { Data::Continue });
        sink.send(Message::Frame(Frame::message(piece.to_vec(), opcode, index == last))).await?;
    }
    Ok(())
}

async fn refuse<S: Sink<Message, Error = Error> + Unpin>(sink: &mut S, selection: &Selection, step: &str, error: &str) {
    eprintln!(
        "{}",
        json!({ "event": "herald_stream_refused", "step": step, "gameId": selection.game.to_string(), "actor": selection.actor, "error": error })
    );
    let _ = sink.send(refusal(error)).await;
}

async fn serve(shared: Arc<Shared>, subscriber: Subscriber, socket: WebSocketStream<TokioIo<hyper::upgrade::Upgraded>>) {
    let Subscriber { selection, watched, place } = subscriber;
    let (sender, mut outgoing) = mpsc::channel(SOCKET_FRAMES);
    let (mut sink, mut incoming) = socket.split();
    let (session, mut early) = match open(&shared, &selection, &place, &mut sink, &mut incoming, sender).await {
        Ok(Some(opened)) => opened,
        Ok(None) => return,
        Err(error) => return refuse(&mut sink, &selection, "open", &error).await,
    };
    let handed_over = shared.handed_over();
    tokio::pin!(handed_over);
    loop {
        tokio::select! {
            _ = &mut handed_over => {
                let _ = sink.send(close(1012, crate::live::REPLACED)).await;
                break;
            }
            message = outgoing.recv() => match message {
                Some(Outgoing::Text(told)) => {
                    let text = told.text();
                    let shown = match &watched {
                        Some(watched) => watched.narrow(&text),
                        None => Some(Cow::Borrowed(text.as_str())),
                    };
                    if let Some(text) = shown && send_text(&mut sink, &text).await.is_err() {
                        break;
                    }
                }
                Some(Outgoing::Close(code, reason)) => {
                    let _ = sink.send(close(code, &reason)).await;
                    break;
                }
                None => break,
            },
            request = early_or_next(&mut early, &mut incoming) => {
                let Some(request) = request else { break };
                let answered = match request {
                    Ok(Request::SelectActor { actor, visit }) => shared.select_actor(session, actor, visit).await,
                    Ok(Request::Resume { .. }) => Err("Stream session already resumed".into()),
                    Err(error) => Err(error),
                };
                if let Err(error) = answered {
                    refuse(&mut sink, &selection, "message", &error).await;
                    break;
                }
            }
        }
    }
    shared.hub.lock().detach(session);
}

async fn open<Out, In>(shared: &Arc<Shared>, selection: &Selection, place: &Arc<Place>, sink: &mut Out, incoming: &mut In, sender: mpsc::Sender<Outgoing>) -> Result<Option<(u64, Option<Request>)>, String>
where
    Out: Sink<Message, Error = Error> + Unpin,
    In: Stream<Item = Result<Message, Error>> + Unpin,
{
    if send_text(sink, &shared.hello(selection).await?).await.is_err() {
        return Ok(None);
    }
    match next_request(incoming).await.transpose()? {
        Some(Request::Resume { epoch, seq }) => {
            let mut early = None;
            tokio::select! {
                session = shared.resume(selection, &epoch, seq, place, sender) => Ok(Some((session?, early))),
                left = until_left(incoming, &mut early) => left.map(|()| None),
            }
        }
        Some(Request::SelectActor { .. }) => Err("Resume before selecting an actor".into()),
        None => Ok(None),
    }
}

async fn until_left<In: Stream<Item = Result<Message, Error>> + Unpin>(incoming: &mut In, early: &mut Option<Request>) -> Result<(), String> {
    while let Some(request) = next_request(incoming).await {
        *early = Some(request?);
    }
    Ok(())
}

async fn early_or_next<In: Stream<Item = Result<Message, Error>> + Unpin>(early: &mut Option<Request>, incoming: &mut In) -> Option<Result<Request, String>> {
    match early.take() {
        Some(request) => Some(Ok(request)),
        None => next_request(incoming).await,
    }
}

async fn next_request<In: Stream<Item = Result<Message, Error>> + Unpin>(incoming: &mut In) -> Option<Result<Request, String>> {
    loop {
        match incoming.next().await? {
            Ok(Message::Text(text)) => return Some(Request::read(text.as_str())),
            Ok(Message::Binary(_) | Message::Ping(_) | Message::Pong(_) | Message::Frame(_)) => {}
            Ok(Message::Close(_)) | Err(_) => return None,
        }
    }
}

fn refusal(error: &str) -> Message {
    if is_finalized(error) { close(TABLES.finalized_close, "game_finalized") } else { close(1008, error) }
}

fn close(code: u16, reason: &str) -> Message {
    let reason: String = reason.chars().take(120).collect();
    Message::Close(Some(CloseFrame { code: code.into(), reason: reason.into() }))
}

fn scope_address(value: Option<&Value>) -> Result<Option<String>, String> {
    let Some(value) = value.filter(|value| !value.is_null()) else {
        return Ok(None);
    };
    let text = value.as_str().map(str::to_string);
    crate::http::scope_address(Some(text.as_ref().ok_or("Invalid gameplay account")?)).map_err(|()| "Invalid gameplay account".to_string())
}

enum Request {
    Resume { epoch: String, seq: u64 },
    SelectActor { actor: Option<String>, visit: Option<String> },
}

impl Request {
    fn read(text: &str) -> Result<Request, String> {
        let request: Value = serde_json::from_str(text).map_err(|error| error.to_string())?;
        if request.get("type").and_then(Value::as_str) == Some("select_actor") {
            return Ok(Request::SelectActor { actor: scope_address(request.get("actor"))?, visit: scope_address(request.get("visit"))? });
        }
        let epoch = request.get("epoch").and_then(Value::as_str);
        let seq = request.get("seq").and_then(Value::as_u64).filter(|seq| *seq < (1 << 53));
        let (Some("resume"), Some(epoch), Some(seq)) = (request.get("type").and_then(Value::as_str), epoch, seq) else {
            return Err("Expected resume{epoch,seq}".into());
        };
        Ok(Request::Resume { epoch: epoch.into(), seq })
    }
}
