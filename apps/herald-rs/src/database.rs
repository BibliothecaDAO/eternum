use serde_json::json;
use std::str::FromStr;
use std::sync::Arc;
use std::time::Duration;
use tokio_postgres::types::ToSql;
use tokio_postgres::{Client, Config, Error, NoTls, Row, ToStatement};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);

async fn open(config: &Config) -> Result<Client, Error> {
    let (client, connection) = config.connect(NoTls).await?;
    tokio::spawn(async move {
        if let Err(error) = connection.await {
            eprintln!("{}", json!({ "event": "herald_database_lost", "error": error.to_string() }));
        }
    });
    Ok(client)
}

fn config(url: &str) -> Result<Config, String> {
    let mut config = Config::from_str(url).map_err(|error| error.to_string())?;
    config.connect_timeout(CONNECT_TIMEOUT);
    Ok(config)
}

pub struct Database {
    config: Config,
    client: parking_lot::Mutex<Arc<Client>>,
}

impl Database {
    pub async fn connect(url: &str) -> Result<Database, String> {
        let config = config(url)?;
        let client = open(&config).await.map_err(|error| error.to_string())?;
        Ok(Database { config, client: parking_lot::Mutex::new(Arc::new(client)) })
    }

    async fn client(&self) -> Result<Arc<Client>, Error> {
        let client = self.client.lock().clone();
        if !client.is_closed() {
            return Ok(client);
        }
        let reopened = Arc::new(open(&self.config).await?);
        *self.client.lock() = reopened.clone();
        Ok(reopened)
    }

    pub async fn query<T: ?Sized + ToStatement>(&self, statement: &T, parameters: &[&(dyn ToSql + Sync)]) -> Result<Vec<Row>, Error> {
        self.client().await?.query(statement, parameters).await
    }

    pub async fn query_opt<T: ?Sized + ToStatement>(&self, statement: &T, parameters: &[&(dyn ToSql + Sync)]) -> Result<Option<Row>, Error> {
        self.client().await?.query_opt(statement, parameters).await
    }

    pub async fn query_one<T: ?Sized + ToStatement>(&self, statement: &T, parameters: &[&(dyn ToSql + Sync)]) -> Result<Row, Error> {
        self.client().await?.query_one(statement, parameters).await
    }

    pub async fn execute<T: ?Sized + ToStatement>(&self, statement: &T, parameters: &[&(dyn ToSql + Sync)]) -> Result<u64, Error> {
        self.client().await?.execute(statement, parameters).await
    }

    pub async fn batch_execute(&self, statements: &str) -> Result<(), Error> {
        self.client().await?.batch_execute(statements).await
    }
}

pub struct Writer {
    config: Config,
    client: tokio::sync::Mutex<Client>,
}

impl Writer {
    pub async fn connect(url: &str) -> Result<Writer, String> {
        let config = config(url)?;
        let client = open(&config).await.map_err(|error| error.to_string())?;
        Ok(Writer { config, client: tokio::sync::Mutex::new(client) })
    }

    pub async fn reachable(&self) -> bool {
        match self.lock().await {
            Ok(client) => client.batch_execute("SELECT 1").await.is_ok(),
            Err(_) => false,
        }
    }

    pub async fn lock(&self) -> Result<tokio::sync::MutexGuard<'_, Client>, Error> {
        let mut client = self.client.lock().await;
        if client.is_closed() {
            *client = open(&self.config).await?;
        }
        Ok(client)
    }
}
