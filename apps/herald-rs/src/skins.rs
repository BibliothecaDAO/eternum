use crate::decode::row_key;
use crate::felt::Felt;
use crate::fold::Fold;
use crate::schema::Registry;
use crate::values::number;
use serde_json::Value;

const DEPLOYMENT: u32 = 0;

pub fn account_skins(fold: &Fold, registry: &Registry, account: Felt) -> Result<Vec<i64>, String> {
    let model = registry.model("AccountSkin").ok_or("AccountSkin is absent from the schema")?;
    let mut skins: Vec<i64> = fold
        .rows_under(model, DEPLOYMENT, &row_key(&[account])?)
        .into_iter()
        .filter(|row| row.member("held") == Value::Bool(true))
        .map(|row| number(&row.member("skin")))
        .collect();
    skins.sort_unstable();
    Ok(skins)
}
