use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use std::io::{Read, Write};
use tokio_postgres::{Client, NoTls};

#[derive(Clone)]
pub struct CheckpointStore {
    client: std::sync::Arc<Client>,
}

pub struct StoredCheckpoint {
    pub confirmed_block: u64,
    pub json: String,
}

pub fn gunzip(payload: &[u8]) -> Result<String, String> {
    let mut json = String::new();
    GzDecoder::new(payload)
        .read_to_string(&mut json)
        .map_err(|error| error.to_string())?;
    Ok(json)
}

pub fn gzip(json: &str) -> Vec<u8> {
    let mut encoder = GzEncoder::new(Vec::with_capacity(json.len() / 10), Compression::default());
    encoder.write_all(json.as_bytes()).expect("memory write");
    encoder.finish().expect("memory write")
}

impl CheckpointStore {
    pub async fn connect(database_url: &str) -> Result<CheckpointStore, String> {
        let (client, connection) = tokio_postgres::connect(database_url, NoTls)
            .await
            .map_err(|error| error.to_string())?;
        tokio::spawn(async move {
            if let Err(error) = connection.await {
                eprintln!(
                    "{}",
                    serde_json::json!({ "event": "herald_database_lost", "error": error.to_string() })
                );
            }
        });
        client
            .batch_execute(
                "CREATE TABLE IF NOT EXISTS herald_fold_checkpoints (
                   chain TEXT NOT NULL,
                   world_address TEXT NOT NULL,
                   confirmed_block BIGINT NOT NULL,
                   payload BYTEA NOT NULL,
                   updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                   PRIMARY KEY (chain, world_address)
                 )",
            )
            .await
            .map_err(|error| error.to_string())?;
        Ok(CheckpointStore {
            client: std::sync::Arc::new(client),
        })
    }

    pub async fn load(&self, chain: &str, world: &str) -> Result<Option<StoredCheckpoint>, String> {
        let row = self
            .client
            .query_opt("SELECT confirmed_block, payload FROM herald_fold_checkpoints WHERE chain = $1 AND world_address = $2", &[&chain, &world])
            .await
            .map_err(|error| error.to_string())?;
        let Some(row) = row else { return Ok(None) };
        let confirmed: i64 = row.get(0);
        let payload: Vec<u8> = row.get(1);
        let json = tokio::task::spawn_blocking(move || gunzip(&payload))
            .await
            .map_err(|error| error.to_string())??;
        Ok(Some(StoredCheckpoint {
            confirmed_block: u64::try_from(confirmed)
                .map_err(|_| "Checkpoint has invalid confirmed block")?,
            json,
        }))
    }

    pub async fn save(
        &self,
        chain: &str,
        world: &str,
        confirmed_block: u64,
        json: String,
    ) -> Result<(), String> {
        let payload = tokio::task::spawn_blocking(move || gzip(&json))
            .await
            .map_err(|error| error.to_string())?;
        self.client
            .execute(
                "INSERT INTO herald_fold_checkpoints (chain, world_address, confirmed_block, payload, updated_at)
                 VALUES ($1, $2, $3, $4, now())
                 ON CONFLICT (chain, world_address) DO UPDATE
                 SET confirmed_block = EXCLUDED.confirmed_block, payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at",
                &[&chain, &world, &(confirmed_block as i64), &payload],
            )
            .await
            .map_err(|error| error.to_string())?;
        Ok(())
    }
}
