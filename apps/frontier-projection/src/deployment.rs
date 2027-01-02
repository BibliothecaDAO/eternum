use axum::extract::Request;
use axum::http::{HeaderValue, Method, header};
use axum::response::Response;
use serde_json::json;
use std::time::Duration;
use tokio::net::TcpListener;

use crate::http;
use crate::manifest::{names_world, pending_shard_manifest};

const DOCUMENT_POLL: Duration = Duration::from_millis(250);

pub async fn deployed_document(path: &str, port: u16, rpc_url: &str) -> Result<String, String> {
    let document = read_document(path)?;
    if names_world(&document)? {
        return Ok(document);
    }
    let identity = pending_shard_manifest(&document, rpc_url)?;
    let listener = TcpListener::bind(("0.0.0.0", port)).await.map_err(|error| error.to_string())?;
    println!("{}", json!({ "event": "herald_pending_deployment", "port": port }));
    tokio::select! {
        served = serve_identity(listener, identity) => served.and_then(|()| Err("The pending listener stopped".into())),
        document = published_document(path) => document,
    }
}

async fn serve_identity(listener: TcpListener, identity: String) -> Result<(), String> {
    let core_host = std::env::var("CORE_HOST").ok();
    let app = axum::Router::new().fallback(move |request: Request| {
        let answer = pending_answer(&request, core_host.as_deref(), &identity);
        async move { answer }
    });
    axum::serve(listener, app).await.map_err(|error| error.to_string())
}

fn pending_answer(request: &Request, core_host: Option<&str>, identity: &str) -> Response {
    let mut answer = if request.method() == Method::GET
        && request.uri().path() == "/manifest"
        && !herald::matches_core_host(request, core_host)
    {
        http::body(200, identity.to_string(), None)
    } else {
        http::answer_json(503, json!({ "status": "pending_deployment" }))
    };
    answer.headers_mut().insert(header::CONNECTION, HeaderValue::from_static("close"));
    answer
}

async fn published_document(path: &str) -> Result<String, String> {
    loop {
        tokio::time::sleep(DOCUMENT_POLL).await;
        let document = read_document(path)?;
        if names_world(&document)? {
            return Ok(document);
        }
    }
}

fn read_document(path: &str) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|error| format!("{path}: {error}"))
}
