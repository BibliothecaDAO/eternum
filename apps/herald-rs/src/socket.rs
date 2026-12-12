use std::sync::Arc;

use axum::body::Body;
use axum::extract::Request;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use futures_util::{Sink, SinkExt, StreamExt};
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
use crate::stream::{Outgoing, SOCKET_FRAMES};
use crate::tables::TABLES;
use crate::world::is_finalized;

const READ_BUFFER: usize = 4 * 1024;
const FRAME_BYTES: usize = 60 * 1024;

pub struct StreamRequest {
    pub game: u32,
    pub actor: Option<String>,
    pub visit: Option<String>,
}

pub async fn upgrade(shared: Arc<Shared>, stream: StreamRequest, request: Request) -> Response {
    let (mut parts, _) = request.into_parts();
    let (Some(accept), Some(upgrading)) = (accept_key(&parts.headers), parts.extensions.remove::<OnUpgrade>()) else {
        return (StatusCode::BAD_REQUEST, "Expected a WebSocket upgrade").into_response();
    };
    tokio::spawn(async move {
        let Ok(upgraded) = upgrading.await else { return };
        let config = WebSocketConfig::default().read_buffer_size(READ_BUFFER);
        let socket = WebSocketStream::from_raw_socket(TokioIo::new(upgraded), Role::Server, Some(config)).await;
        serve(shared, stream, socket).await;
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

fn refuse(stream: &StreamRequest, step: &str, error: &str) {
    eprintln!(
        "{}",
        json!({ "event": "herald_stream_refused", "step": step, "gameId": stream.game.to_string(), "actor": stream.actor, "error": error })
    );
}

async fn serve(shared: Arc<Shared>, stream: StreamRequest, socket: WebSocketStream<TokioIo<hyper::upgrade::Upgraded>>) {
    let (sender, mut outgoing) = mpsc::channel(SOCKET_FRAMES);
    let (mut sink, mut incoming) = socket.split();
    let session = match shared.attach(stream.game, stream.actor.clone(), stream.visit.clone(), sender).await {
        Ok(session) => session,
        Err(error) => {
            refuse(&stream, "open", &error);
            let _ = sink.send(refusal(&error)).await;
            return;
        }
    };
    loop {
        tokio::select! {
            message = outgoing.recv() => match message {
                Some(Outgoing::Text(text)) => {
                    if send_text(&mut sink, &text).await.is_err() {
                        break;
                    }
                }
                Some(Outgoing::Close(code, reason)) => {
                    let _ = sink.send(close(code, &reason)).await;
                    break;
                }
                None => break,
            },
            message = incoming.next() => match message {
                Some(Ok(Message::Text(text))) => {
                    if let Err(error) = answer(&shared, session, text.as_str()).await {
                        refuse(&stream, "message", &error);
                        let _ = sink.send(refusal(&error)).await;
                        break;
                    }
                }
                Some(Ok(Message::Binary(_) | Message::Ping(_) | Message::Pong(_) | Message::Frame(_))) => {}
                Some(Ok(Message::Close(_)) | Err(_)) | None => break,
            },
        }
    }
    shared.hub.lock().detach(session);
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

async fn answer(shared: &Shared, session: u64, text: &str) -> Result<(), String> {
    let request: Value = serde_json::from_str(text).map_err(|error| error.to_string())?;
    if request.get("type").and_then(Value::as_str) != Some("select_actor") {
        let epoch = request.get("epoch").and_then(Value::as_str);
        let seq = request.get("seq").and_then(Value::as_u64).filter(|seq| *seq < (1 << 53));
        let (Some("resume"), Some(epoch), Some(seq)) = (request.get("type").and_then(Value::as_str), epoch, seq) else {
            return Err("Expected resume{epoch,seq}".into());
        };
        return shared.resume(session, epoch, seq).await;
    }
    let actor = scope_address(request.get("actor"))?.ok_or("Invalid gameplay account")?;
    let visit = scope_address(request.get("visit"))?;
    shared.select_actor(session, actor, visit).await
}
