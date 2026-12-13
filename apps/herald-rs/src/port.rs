use axum::extract::connect_info::Connected;
use axum::serve::{IncomingStream, Listener};
use futures_util::FutureExt;
use serde_json::json;
use std::future::pending;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::sync::oneshot;

use crate::live::Shared;

const BACKLOG: u32 = 1_024;
const ACCEPT_RETRY: Duration = Duration::from_secs(1);
const LAST_REQUESTS: Duration = Duration::from_secs(2);
const LAST_ANSWERS: Duration = Duration::from_secs(5);

#[derive(Clone, Copy)]
pub struct Peer(pub SocketAddr);

pub struct SharedPort {
    listener: Option<TcpListener>,
    closed: Option<oneshot::Sender<()>>,
    shared: Arc<Shared>,
}

impl SharedPort {
    fn close(&mut self) {
        self.listener = None;
        self.closed.take().map(|closed| closed.send(()));
    }
}

impl Listener for SharedPort {
    type Io = TcpStream;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (TcpStream, SocketAddr) {
        loop {
            let Some(listener) = &self.listener else { pending().await };
            let accepted = tokio::select! {
                accepted = listener.accept() => Some(accepted),
                () = self.shared.handed_over() => listener.accept().now_or_never(),
            };
            match accepted {
                Some(Ok(accepted)) => return accepted,
                Some(Err(error)) => {
                    eprintln!("{}", json!({ "event": "herald_accept_failed", "error": error.to_string() }));
                    tokio::time::sleep(ACCEPT_RETRY).await;
                }
                None => self.close(),
            }
        }
    }

    fn local_addr(&self) -> std::io::Result<SocketAddr> {
        self.listener.as_ref().ok_or(std::io::ErrorKind::NotConnected)?.local_addr()
    }
}

impl Connected<IncomingStream<'_, SharedPort>> for Peer {
    fn connect_info(stream: IncomingStream<'_, SharedPort>) -> Peer {
        Peer(*stream.remote_addr())
    }
}

pub struct Serving {
    answers: tokio::task::JoinHandle<std::io::Result<()>>,
    closed: oneshot::Receiver<()>,
}

impl Serving {
    pub fn open(port: u16, shared: &Arc<Shared>) -> Result<Serving, String> {
        let listener = listen(port).map_err(|error| error.to_string())?;
        let (closed, port_closed) = oneshot::channel();
        let port = SharedPort { listener: Some(listener), closed: Some(closed), shared: shared.clone() };
        let app = axum::Router::new().fallback(crate::http::answer).with_state(shared.clone());
        let leaving = shared.clone();
        let last_requests = async move {
            leaving.handed_over().await;
            tokio::time::sleep(LAST_REQUESTS).await;
        };
        let answers = axum::serve(port, app.into_make_service_with_connect_info::<Peer>()).with_graceful_shutdown(last_requests);
        Ok(Serving { answers: tokio::spawn(async move { answers.await }), closed: port_closed })
    }

    pub async fn leave(self, shared: &Shared) {
        let _ = self.closed.await;
        shared.hub.lock().close_all(crate::live::REPLACED);
        let _ = tokio::time::timeout(LAST_REQUESTS + LAST_ANSWERS, self.answers).await;
    }

    pub fn stop(self) {
        self.answers.abort();
    }
}

fn listen(port: u16) -> std::io::Result<TcpListener> {
    let socket = TcpSocket::new_v4()?;
    socket.set_reuseaddr(true)?;
    socket.set_reuseport(true)?;
    socket.bind(SocketAddr::from(([0, 0, 0, 0], port)))?;
    socket.listen(BACKLOG)
}
