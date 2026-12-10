use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Arc;

use crate::felt::Felt;
use crate::fold::Row;
use crate::scope::has_single_tile_position;
use crate::values::{Fact, felt, field};

#[derive(Default)]
pub struct DirectoryIndex {
    tiles: HashMap<(u32, Felt), Arc<str>>,
    pub revision: u64,
}

fn fields(row: &Fact, names: &[&str]) -> Value {
    Value::Array(names.iter().map(|name| field(row, name).clone()).collect())
}

fn directory_fact(model: &str, row: &Fact) -> Option<Value> {
    let base = |name: &str| row.get("base").and_then(|base| base.get(name)).cloned().unwrap_or(Value::Null);
    let metadata = |name: &str| row.get("metadata").and_then(|metadata| metadata.get(name)).cloned().unwrap_or(Value::Null);
    Some(match model {
        "GameRegistry" | "SettlementRules" | "EntryEntitlement" => Value::Object(row.clone()),
        "SliceRules" => field(row, "day_unit_seconds").clone(),
        "SettlementProgress" => field(row, "registered").clone(),
        "PlayerEntry" => field(row, "player").clone(),
        "AspectRules" => field(row, "orders").clone(),
        "AspectMembers" => fields(row, &["aspect", "members"]),
        "RaceRules" => fields(row, &["stage_height", "season_days"]),
        "RaceResult" => field(row, "winner").clone(),
        "QuestRules" => field(row, "bonus_percent").clone(),
        "AspectHyperstructure" => fields(row, &["aspect", "height"]),
        "AltarBar" => fields(row, &["aspect", "charge"]),
        "DeepRules" => field(row, "altar_threshold").clone(),
        "TriumphDay" => fields(row, &["aspect", "stage", "day"]),
        "BaneRules" => fields(row, &["quorum_percent", "beast_percent", "stamina_percent", "production_percent"]),
        "FirstTeamBane" => field(row, "issued_day").clone(),
        "WorldBane" => fields(row, &["day", "kind"]),
        "TeamBane" => fields(row, &["aspect", "day", "source"]),
        "BaneProgress" => fields(row, &["aspect", "day", "ended_at"]),
        "AspectActivity" => fields(row, &["aspect", "day", "active"]),
        "RealmSkin" => field(row, "family").clone(),
        "SettledRealm" => field(row, "home").clone(),
        "Structure" => json!([field(row, "owner"), base("category"), base("level"), metadata("realm_id"), field(row, "resources_packed")]),
        _ => return None,
    })
}

fn structure_of(row: Option<&Row>) -> Option<(u32, Felt)> {
    let row = row?;
    let fact = row.value();
    if fact.get("is_structure") != Some(&Value::Bool(true)) || !has_single_tile_position(field(&fact, "entity_id"), field(&fact, "category")) {
        return None;
    }
    Some((row.game, felt(field(&fact, "entity_id"))?))
}

impl DirectoryIndex {
    pub fn update(&mut self, model: &str, before: Option<&Row>, after: Option<&Row>) {
        if model != "TileOccupancy" {
            let visible = |row: Option<&Row>| row.and_then(|row| directory_fact(model, &row.value()));
            if visible(before) != visible(after) {
                self.revision += 1;
            }
            return;
        }
        let tile = after.or(before).map(|row| row.key.clone()).expect("a tile write has a row");
        let (previous, next) = (structure_of(before), structure_of(after));
        if previous == next {
            return;
        }
        let removed = previous.is_some_and(|key| self.tiles.get(&key) == Some(&tile));
        let placed = next.is_some_and(|key| self.tiles.get(&key) != Some(&tile));
        if removed {
            self.tiles.remove(&previous.expect("removed tile"));
        }
        if let Some(key) = next {
            self.tiles.insert(key, tile);
        }
        if removed || placed {
            self.revision += 1;
        }
    }

    pub fn structure_tile(&self, game: u32, entity: Felt) -> Option<&Arc<str>> {
        self.tiles.get(&(game, entity))
    }
}
