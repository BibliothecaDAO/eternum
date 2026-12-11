use serde_json::{Map, Value};

use crate::felt::Felt;

pub type Fact = Map<String, Value>;

pub fn felt(value: &Value) -> Option<Felt> {
    match value {
        Value::String(text) => Felt::parse(text),
        Value::Number(number) => number.as_u64().map(Felt::from_u64),
        Value::Bool(flag) => Some(Felt::from_u64(*flag as u64)),
        _ => None,
    }
}

pub fn scalar(value: &Value) -> Result<String, String> {
    match value {
        Value::String(_) | Value::Number(_) => felt(value)
            .map(|felt| felt.decimal())
            .ok_or_else(|| "Sync scope requires a scalar identity".to_string()),
        _ => Err("Sync scope requires a scalar identity".into()),
    }
}

pub fn number(value: &Value) -> i64 {
    match value {
        Value::Null => 0,
        other => felt(other)
            .and_then(|felt| felt.low_u64())
            .map(|n| n as i64)
            .unwrap_or(i64::MAX),
    }
}

pub fn field<'a>(fact: &'a Fact, name: &str) -> &'a Value {
    fact.get(name).unwrap_or(&Value::Null)
}

pub fn amount(value: &Value) -> u128 {
    felt(value).map_or(0, |felt| {
        let bytes = felt.to_bytes_be();
        u128::from_be_bytes(bytes[16..].try_into().expect("sixteen bytes"))
    })
}
