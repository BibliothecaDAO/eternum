use serde_json::{Map, Value};
use std::sync::LazyLock;

use crate::rules::{ARCHIVE_JSON, CURRENT_JSON};

struct RangedNames {
    archived_key: String,
    archived_category: String,
    current_key: String,
    current_category: String,
}

fn ranged_stamina_key(definition: &Value) -> Option<String> {
    definition
        .pointer("/rules/troop_stamina_config")?
        .as_object()?
        .keys()
        .find(|key| {
            key.starts_with("stamina_")
                && key.ends_with("_max")
                && *key != "stamina_knight_max"
                && *key != "stamina_paladin_max"
        })
        .cloned()
}

fn category_of(key: &str) -> String {
    let name = &key["stamina_".len()..key.len() - "_max".len()];
    let mut characters = name.chars();
    characters
        .next()
        .map(|first| first.to_uppercase().chain(characters).collect())
        .unwrap_or_default()
}

static RANGED: LazyLock<Option<RangedNames>> = LazyLock::new(|| {
    let archive: Value = serde_json::from_str(ARCHIVE_JSON).expect("release archive is JSON");
    let current: Value = serde_json::from_str(CURRENT_JSON[0]).expect("release definition is JSON");
    let current_key = ranged_stamina_key(&current["definition"])?;
    let archived_key = archive
        .as_array()?
        .iter()
        .filter_map(|file| ranged_stamina_key(&file["definition"]))
        .find(|key| *key != current_key)?;
    Some(RangedNames {
        archived_category: category_of(&archived_key),
        current_category: category_of(&current_key),
        archived_key,
        current_key,
    })
});

pub fn normalize_archived_troops(json: &str) -> String {
    let Some(names) = RANGED.as_ref() else {
        return json.to_string();
    };
    if !json.contains(&names.archived_category) && !json.contains(&names.archived_key) {
        return json.to_string();
    }
    let value: Value = serde_json::from_str(json).expect("checkpoint value is JSON");
    serde_json::to_string(&normalize(value, names)).expect("value serializes")
}

pub fn normalize_stamina(value: Value) -> Value {
    match RANGED.as_ref() {
        Some(names) => normalize(value, names),
        None => value,
    }
}

fn normalize(value: Value, names: &RangedNames) -> Value {
    match value {
        Value::Array(items) => Value::Array(
            items
                .into_iter()
                .map(|item| normalize(item, names))
                .collect(),
        ),
        Value::Object(map) => {
            if map.len() == 1 && map.contains_key(&names.archived_category) {
                let (_, inner) = map.into_iter().next().expect("one entry");
                let mut renamed = Map::new();
                renamed.insert(names.current_category.clone(), normalize(inner, names));
                return Value::Object(renamed);
            }
            let mut result = Map::new();
            for (key, member) in map {
                let next = if key == "category"
                    && member.as_str() == Some(names.archived_category.as_str())
                {
                    Value::String(names.current_category.clone())
                } else {
                    normalize(member, names)
                };
                result.insert(key, next);
            }
            if let Some(archived) = result.get(&names.archived_key).cloned() {
                if !result.contains_key(&names.current_key) {
                    result.insert(names.current_key.clone(), archived);
                }
            }
            Value::Object(result)
        }
        other => other,
    }
}
