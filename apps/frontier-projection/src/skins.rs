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

pub fn equipped_skins(fold: &Fold, registry: &Registry, account: Felt) -> Result<std::collections::BTreeMap<i64, i64>, String> {
    let Some(model) = registry.model("EquippedSkin") else { return Ok(Default::default()) };
    Ok(fold.rows_under(model, DEPLOYMENT, &row_key(&[account])?).into_iter()
        .map(|row| (number(&row.member("slot")), number(&row.member("skin"))))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::registry_without;

    #[test]
    fn an_account_has_no_skin_on_a_chain_whose_schema_has_none() {
        let registry = registry_without(&["AccountSkin"]);
        assert_eq!(account_skins(&Fold::new(&registry), &registry, Felt::from_u64(1)), Ok(Vec::new()));
    }
}
