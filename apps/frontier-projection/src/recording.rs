use crate::{fold::Fold, load_registry, required, rules::ReleaseDefinitions, schema::Registry};
use herald::{Error, checkpoint::Store};
use std::io::{self, Read, Write};

pub async fn run(database: &str, height: Option<u64>) -> Result<(), Error> {
    let registry = load_registry(&std::fs::read_to_string(required(
        "NATIVE_WORLD_MANIFEST",
    )?)?)?;
    let chain = registry
        .shard_chain_id
        .as_deref()
        .ok_or("Missing shard chain id")?;
    if let Some(height) = height {
        let mut recording = String::new();
        io::stdin().read_to_string(&mut recording)?;
        return Store::connect(database)
            .await?
            .import(chain, &registry, height, &recording)
            .await;
    }
    let store = Store::reader(database).await?;
    let (block, view) = store
        .load(chain, &registry)
        .await?
        .ok_or("Missing Frontier checkpoint")?;
    let mut fold = Fold::index(&registry, &ReleaseDefinitions::load()?, &view)?;
    let reader = herald::database::Database::connect(database).await?;
    let frozen = reader.query("SELECT game_id::text FROM herald_game_review_snapshots WHERE chain=$1 AND world_address=$2 AND finalized AND confirmed_block <= $3", &[&chain,&registry.world.hex(),&i64::try_from(block)?]).await?;
    let games = frozen
        .iter()
        .map(|row| row.get::<_, &str>(0).parse::<u32>())
        .collect::<Result<Vec<_>, _>>()?;
    fold.evict_games(&games)?;
    export(&registry, chain, block, &fold)
}

fn export(registry: &Registry, chain: &str, block: u64, fold: &Fold) -> Result<(), Error> {
    let out = &mut io::BufWriter::new(io::stdout().lock());
    writeln!(
        out,
        "{}",
        serde_json::json!({"chain":chain,"confirmedBlock":block})
    )?;
    write!(
        out,
        "{{\"version\":2,\"native_schema_identity\":{},\"world_address\":\"{}\",\"models\":[",
        serde_json::to_string(&registry.schema_identity)?,
        registry.world.hex()
    )?;
    for (index, model) in registry.models.iter().enumerate() {
        if index > 0 {
            out.write_all(b",")?;
        }
        write!(
            out,
            "{{\"model\":{},\"rows\":[",
            serde_json::to_string(&model.name)?
        )?;
        for (i, row) in fold.model_rows(index).enumerate() {
            if i > 0 {
                out.write_all(b",")?;
            }
            write!(
                out,
                "{{\"entity_id\":{},\"key\":{},\"value\":{}}}",
                serde_json::to_string(&row.key)?,
                row.key_json(),
                row.value_json()
            )?;
        }
        out.write_all(b"]}")?;
    }
    out.write_all(b"]")?;
    if !fold.stops().is_empty() {
        out.write_all(b",\"stopped_games\":")?;
        serde_json::to_writer(
            &mut *out,
            &fold
                .stops()
                .iter()
                .collect::<std::collections::BTreeMap<_, _>>(),
        )?;
    }
    out.write_all(b"}")?;
    out.flush()?;
    Ok(())
}
