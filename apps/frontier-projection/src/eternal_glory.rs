use crate::decode::row_key;
use crate::felt::Felt;
use crate::fold::Fold;
use crate::schema::Registry;
use crate::values::felt;

const DEPLOYMENT: u32 = 0;

pub fn eternal_glory(fold: &Fold, registry: &Registry, account: Felt) -> Result<String, String> {
    let Some(model) = registry.model("AccountGlory") else {
        return Ok(Felt::default().decimal());
    };
    match fold.current(model, DEPLOYMENT, &row_key(&[account])?) {
        Some(row) => Ok(felt(&row.member("won"))
            .ok_or("Missing native integer")?
            .decimal()),
        None => Ok(Felt::default().decimal()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::registry_without;

    #[test]
    fn an_account_has_no_eternal_glory_before_its_first_win_or_on_a_chain_whose_schema_has_none() {
        for registry in [registry_without(&[]), registry_without(&["AccountGlory"])] {
            assert_eq!(
                eternal_glory(&Fold::new(&registry), &registry, Felt::from_u64(1)),
                Ok("0".to_string())
            );
        }
    }
}
