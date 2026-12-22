use crate::decode::row_key;
use crate::felt::Felt;
use crate::fold::Fold;
use crate::schema::Registry;
use crate::values::number;
use serde_json::Value;

const DEPLOYMENT: u32 = 0;

pub fn account_skins(fold: &Fold, registry: &Registry, account: Felt) -> Result<Vec<i64>, String> {
    let Some(model) = registry.model("AccountSkin") else { return Ok(Vec::new()) };
    let mut skins: Vec<i64> = fold
        .rows_under(model, DEPLOYMENT, &row_key(&[account])?)
        .into_iter()
        .filter(|row| row.member("held") == Value::Bool(true))
        .map(|row| number(&row.member("skin")))
        .collect();
    skins.sort_unstable();
    Ok(skins)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const SCHEMA: &str = include_str!("../../../contracts/l3/world-native/schema/schema.json");

    fn registry_without(model: &str) -> Registry {
        let mut schema: Value = serde_json::from_str(SCHEMA).expect("the schema is JSON");
        let models = schema["models"].as_array_mut().expect("the schema lists its models");
        let named = models.len();
        models.retain(|each| each["name"] != model);
        assert_eq!(models.len(), named - 1);
        let identity = schema["identity"].as_str().expect("the schema has an identity").to_string();
        let document = json!({
            "world": { "address": "0x100" },
            "native": {
                "version": 2,
                "activeSchema": identity,
                "deploymentBlock": 0,
                "schemas": { identity.clone(): schema },
                "releases": {},
            },
        });
        Registry::load(serde_json::from_value(document).expect("a world document")).expect("a registry")
    }

    #[test]
    fn an_account_has_no_skin_on_a_chain_whose_schema_has_none() {
        let registry = registry_without("AccountSkin");
        assert_eq!(account_skins(&Fold::new(&registry), &registry, Felt::from_u64(1)), Ok(Vec::new()));
    }
}
