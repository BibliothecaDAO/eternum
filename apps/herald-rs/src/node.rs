use serde_json::{Value, json};

const NODE_HEALTH_FILE: &str = "/metrics/node-health.json";

fn count(value: &Value) -> Option<u64> {
    value
        .as_u64()
        .filter(|count| *count <= 9_007_199_254_740_991)
}

pub fn read_node_health() -> Value {
    let Ok(text) = std::fs::read_to_string(NODE_HEALTH_FILE) else {
        return Value::Null;
    };
    let Ok(Value::Object(sample)) = serde_json::from_str::<Value>(&text) else {
        return Value::Null;
    };
    let field = |name: &str| sample.get(name).unwrap_or(&Value::Null);
    let (Some(sampled_at), Some(host_memory_bytes)) = (
        count(field("sampled_at")),
        count(field("host_memory_bytes")),
    ) else {
        return Value::Null;
    };
    let memory = field("memory_bytes");
    if !memory.is_null() && count(memory).is_none() {
        return Value::Null;
    }
    json!({ "sampled_at": sampled_at, "memory_bytes": memory, "host_memory_bytes": host_memory_bytes })
}
