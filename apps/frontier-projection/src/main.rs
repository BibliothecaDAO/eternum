mod days;
mod deployment;
mod directory;
mod directory_index;
mod eternal_glory;
mod facts;
mod fold;
mod frontier;
mod handover;
mod history;
mod history_routes;
mod holdings;
mod home_ring;
mod http;
mod layout;
mod live;
mod manifest;
mod names;
mod outcome;
mod overlay;
mod places;
mod query;
mod quests;
mod race;
mod recording;
mod review_freeze;
mod roster;
mod rules;
mod schema;
mod scope;
mod skins;
mod socket;
mod stream;
mod subscription;
mod tables;
mod troops;
mod watch;
mod watched;
mod world;

mod projection;
use herald::{database, decode, felt, hash, node, rpc, values};
use live::Shared;
use mimalloc::MiMalloc;
use schema::{FrontierSchema, Registry, WorldDocument};
use serde_json::json;
use std::net::IpAddr;
use std::sync::Arc;

#[global_allocator]
static GLOBAL: MiMalloc = MiMalloc;

fn required(name: &str) -> Result<String, String> {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("{name} is required"))
}

fn trusted_proxy() -> Result<Option<IpAddr>, String> {
    match std::env::var("RPC_TRUSTED_PROXY").map(|value| value.trim().to_string()) {
        Ok(value) if !value.is_empty() => value
            .parse::<IpAddr>()
            .map(|proxy| Some(proxy.to_canonical()))
            .map_err(|_| "RPC_TRUSTED_PROXY must be one IP address".to_string()),
        _ => Ok(None),
    }
}

fn load_registry(text: &str) -> Result<Registry, String> {
    let document: WorldDocument = serde_json::from_str(text).map_err(|error| error.to_string())?;
    let mut registry = Registry::load(document)?;
    let chain = registry
        .shard_chain_id
        .as_deref()
        .and_then(felt::Felt::parse)
        .ok_or("Missing or invalid shard chain id")?;
    registry.shard_chain_id = Some(chain.hex());
    registry.entry_roster()?;
    Ok(registry)
}

#[tokio::main]
async fn main() {
    if let Err(error) = run().await {
        eprintln!(
            "{}",
            json!({ "event": "herald_fatal", "error": error.to_string() })
        );
        std::process::exit(1);
    }
}

async fn run() -> Result<(), herald::Error> {
    let database = required("DATABASE_URL")?;
    match std::env::args().nth(1).as_deref() {
        Some("move-history") => return Ok(history::move_history(&database).await?),
        Some("import") => {
            return recording::run(
                &database,
                Some(std::env::args().nth(2).ok_or("Missing height")?.parse()?),
            )
            .await;
        }
        Some("export") => return recording::run(&database, None).await,
        Some(_) => return Err("Unknown Herald command".into()),
        None => {}
    }
    let document = deployment::deployed_document(
        &required("NATIVE_WORLD_MANIFEST")?,
        required("PORT")?.parse()?,
        &required("HERALD_PUBLIC_RPC_URL")?,
    )
    .await?;
    let registry = load_registry(&document)?;
    let chain = registry
        .shard_chain_id
        .as_deref()
        .ok_or("Missing shard chain id")?;
    let manifest = manifest::build_shard_manifest(&document, &required("HERALD_PUBLIC_RPC_URL")?)?;
    let schemas = manifest::published_schemas(&document)?;
    let definitions = rules::ReleaseDefinitions::load()?;
    let models = registry
        .schema
        .events
        .iter()
        .map(|event| event.name.clone())
        .collect();
    let history =
        history::History::connect(&database, chain, &registry.world.hex(), models).await?;
    let fold = fold::Fold::new(&registry);
    let world = world::World {
        overlay: overlay::Overlay::new(&fold),
        fold,
        confirmed_block: 0,
        confirmed_timestamp: None,
        clock: 0,
    };
    let (shared, requests) = Shared::new(
        registry,
        definitions,
        history,
        manifest,
        schemas,
        world,
        trusted_proxy()?,
    );
    let shared = Arc::new(shared);
    let rpc = required("NODE_RPC_URL")?;
    tokio::spawn(live::read_rings(
        shared.clone(),
        rpc::Rpc::new(&rpc),
        requests,
    ));
    herald::run(projection::Frontier::new(
        shared,
        document,
        rpc::Rpc::new(&rpc),
    ))
    .await
}
