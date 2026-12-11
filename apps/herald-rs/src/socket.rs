use std::sync::Arc;

use axum::extract::FromRequestParts;
use axum::extract::Request;
use axum::extract::ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade};
use axum::response::{IntoResponse, Response};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::sync::mpsc;

use crate::live::Shared;
use crate::stream::{Outgoing, SOCKET_FRAMES};
use crate::tables::TABLES;
use crate::world::is_finalized;

const READ_BUFFER: usize = 4 * 1024;

pub struct StreamRequest {
    pub game: u32,
    pub actor: Option<String>,
    pub visit: Option<String>,
}

pub async fn upgrade(shared: Arc<Shared>, stream: StreamRequest, request: Request) -> Response {
    let (mut parts, _) = request.into_parts();
    match WebSocketUpgrade::from_request_parts(&mut parts, &()).await {
        Ok(upgrade) => upgrade.read_buffer_size(READ_BUFFER).on_upgrade(move |socket| serve(shared, stream, socket)),
        Err(rejection) => rejection.into_response(),
    }
}

fn refuse(stream: &StreamRequest, step: &str, error: &str) {
    eprintln!(
        "{}",
        json!({ "event": "herald_stream_refused", "step": step, "gameId": stream.game.to_string(), "actor": stream.actor, "error": error })
    );
}

async fn serve(shared: Arc<Shared>, stream: StreamRequest, socket: WebSocket) {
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
                    if sink.send(Message::Text(String::from(&*text).into())).await.is_err() {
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
                    if let Err(error) = answer(&shared, session, text.as_str()) {
                        refuse(&stream, "message", &error);
                        let _ = sink.send(refusal(&error)).await;
                        break;
                    }
                }
                Some(Ok(Message::Binary(_) | Message::Ping(_) | Message::Pong(_))) => {}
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
    Message::Close(Some(CloseFrame { code, reason: reason.into() }))
}

fn scope_address(value: Option<&Value>) -> Result<Option<String>, String> {
    let Some(value) = value.filter(|value| !value.is_null()) else {
        return Ok(None);
    };
    let text = value.as_str().map(str::to_string);
    crate::http::scope_address(Some(text.as_ref().ok_or("Invalid gameplay account")?)).map_err(|()| "Invalid gameplay account".to_string())
}

fn answer(shared: &Shared, session: u64, text: &str) -> Result<(), String> {
    let request: Value = serde_json::from_str(text).map_err(|error| error.to_string())?;
    if request.get("type").and_then(Value::as_str) != Some("select_actor") {
        let epoch = request.get("epoch").and_then(Value::as_str);
        let seq = request.get("seq").and_then(Value::as_u64).filter(|seq| *seq < (1 << 53));
        let (Some("resume"), Some(epoch), Some(seq)) = (request.get("type").and_then(Value::as_str), epoch, seq) else {
            return Err("Expected resume{epoch,seq}".into());
        };
        return shared.resume(session, epoch, seq);
    }
    let actor = scope_address(request.get("actor"))?.ok_or("Invalid gameplay account")?;
    let visit = scope_address(request.get("visit"))?;
    shared.select_actor(session, actor, visit)
}
