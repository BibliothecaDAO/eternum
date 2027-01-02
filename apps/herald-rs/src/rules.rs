use serde_json::{Map, Value, json};
use std::collections::{HashMap, HashSet};

use crate::decode::{Decoded, Decoder, row_key, span_element, tuple_types};
use crate::felt::Felt;
use crate::fold::{Change, Fold};
use crate::schema::{FrontierSchema, Registry, TypeDefinition};
use crate::troops::normalize_stamina;

pub const ARCHIVE_JSON: &str = include_str!("../../../contracts/l3/world-native/schema/release-definitions.json");
pub const CURRENT_JSON: [&str; 2] = [
    include_str!("../../../contracts/l3/world-native/schema/release-definition.json"),
    include_str!("../../../contracts/l3/world-native/schema/blitz-release-definition.json"),
];

pub struct ReleaseDefinitions(HashMap<u64, Value>);

impl ReleaseDefinitions {
    pub fn load() -> Result<ReleaseDefinitions, String> {
        let mut definitions = HashMap::new();
        let archive: Vec<Value> = serde_json::from_str(ARCHIVE_JSON).map_err(|e| e.to_string())?;
        let mut files: Vec<(u64, Value)> = Vec::new();
        for file in archive {
            for release in file["releases"]
                .as_array()
                .ok_or("An archived definition names no releases")?
            {
                files.push((
                    release
                        .as_u64()
                        .ok_or("A release definition names no release")?,
                    file["definition"].clone(),
                ));
            }
        }
        for json in CURRENT_JSON {
            let current: Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
            files.push((
                current["release"]
                    .as_u64()
                    .ok_or("A release definition names no release")?,
                current["definition"].clone(),
            ));
        }
        for (release, definition) in files {
            if definitions.insert(release, definition).is_some() {
                return Err(format!("Two rule definitions for release {release}"));
            }
        }
        Ok(ReleaseDefinitions(definitions))
    }

    pub fn has(&self, release: u64) -> bool {
        self.0.contains_key(&release)
    }
}

pub fn changes_rules(event: &Decoded, registry: &Registry) -> Result<bool, String> {
    let Some(model) = event.model() else { return Ok(false) };
    let name = registry.models[model].name.as_str();
    let is_set = matches!(event, Decoded::Set { .. });
    if name == "GameOverrides" && !is_set {
        return Err("GameOverrides must be an immutable launch fact".into());
    }
    Ok(is_set && (name == "GameOverrides" || name == "GameRelease"))
}

pub fn restore_release_rules(
    registry: &Registry,
    definitions: &ReleaseDefinitions,
    fold: &mut Fold,
) -> Result<(), String> {
    let release_model = registry
        .model("GameRelease")
        .ok_or("GameRelease is absent from the schema")?;
    let games: Vec<(Felt, u64)> = fold
        .model_rows(release_model)
        .map(|row| {
            let value = row.value();
            (
                felt_of(&value["game_id"]).unwrap_or_default(),
                felt_of(&value["release_id"])
                    .and_then(|f| f.low_u64())
                    .unwrap_or(u64::MAX),
            )
        })
        .collect();
    for (game, release) in games {
        if definitions.has(release) {
            apply_release_rules(registry, definitions, fold, game, &mut Vec::new())?;
        }
    }
    Ok(())
}

pub fn apply_release_rules(
    registry: &Registry,
    definitions: &ReleaseDefinitions,
    fold: &mut Fold,
    game: Felt,
    changes: &mut Vec<Change>,
) -> Result<(), String> {
    for event in release_rules(registry, definitions, fold, game)? {
        changes.extend(fold.apply(registry, &event)?);
    }
    Ok(())
}

fn release_rules(
    registry: &Registry,
    definitions: &ReleaseDefinitions,
    fold: &Fold,
    game: Felt,
) -> Result<Vec<Decoded>, String> {
    let entity = row_key(&[game])?;
    let game_id =
        u32::try_from(game.low_u64().ok_or("Game id exceeds u32")?).map_err(|e| e.to_string())?;
    let current = |name: &str| {
        registry
            .model(name)
            .and_then(|model| fold.current(model, game_id, &entity))
            .map(|row| row.value())
    };
    let Some(overrides) = current("GameOverrides") else {
        return Ok(Vec::new());
    };
    let release = current("GameRelease").ok_or("GameOverrides requires GameRelease")?;
    let game_registry = current("GameRegistry").ok_or("GameOverrides requires GameRegistry")?;
    let release_id = felt_of(&release["release_id"])
        .and_then(|f| f.low_u64())
        .ok_or("GameRelease names no release")?;
    let definition = definitions
        .0
        .get(&release_id)
        .ok_or_else(|| format!("No rule definition for release {release_id}"))?;
    let scale = felt_of(&game_registry["clock_scale"])
        .and_then(|f| f.low_u64())
        .ok_or("GameRegistry names no clock scale")?;
    let definition = scale_game_clocks(definition, scale)?;
    let entry_roster = registry.entry_roster()?;
    let emitted = derive_release_facts(&definition, &overrides, entry_roster)?;
    let decoder = Decoder { registry };
    let mut rows = Vec::with_capacity(emitted.len());
    for (name, value, keys) in emitted {
        rows.push(derived_row(&decoder, &name, game, &value, &keys)?);
    }
    let fresh: HashSet<(usize, String)> = rows
        .iter()
        .filter_map(|row| match row {
            Decoded::Set { model, entity, .. } => Some((*model, entity.clone())),
            _ => None,
        })
        .collect();
    let mut events = Vec::new();
    for (index, model) in registry.models.iter().enumerate() {
        if !model.derived {
            continue;
        }
        for row in fold.game_rows(index, game_id) {
            if !fresh.contains(&(index, row.key.to_string())) {
                let value = row.value();
                let key = model
                    .keys
                    .iter()
                    .map(|member| {
                        (
                            member.name.clone(),
                            serde_json::to_string(&value[&member.name]).expect("json"),
                        )
                    })
                    .collect();
                events.push(Decoded::Delete {
                    model: index,
                    entity: row.key.to_string(),
                    key,
                });
            }
        }
    }
    events.extend(rows);
    Ok(events)
}

fn derived_row(
    decoder: &Decoder,
    name: &str,
    game: Felt,
    value: &Value,
    keys: &Map<String, Value>,
) -> Result<Decoded, String> {
    let registry = decoder.registry;
    let index = registry
        .model(name)
        .ok_or_else(|| format!("Release rule model {name} is absent from the schema"))?;
    let model = &registry.models[index];
    let mut key_value = Map::new();
    key_value.insert("game_id".into(), Value::String(game.hex()));
    key_value.extend(keys.clone());
    let mut encoder = Encoder {
        registry,
        felts: Vec::new(),
    };
    for member in &model.keys {
        encoder.encode(
            &member.ty,
            key_value
                .get(&member.name)
                .ok_or_else(|| format!("Missing {} in {name} key", member.name))?,
        )?;
    }
    let key_felts = std::mem::take(&mut encoder.felts);
    for member in &model.members {
        encoder.encode(
            &member.ty,
            value
                .get(&member.name)
                .ok_or_else(|| format!("Missing {} in {name}", member.name))?,
        )?;
    }
    let value_felts = encoder.felts;
    Ok(Decoded::Set {
        model: index,
        entity: row_key(&key_felts)?,
        key: decoder.decode_members(&model.keys, &key_felts)?,
        value: decoder.decode_members(&model.members, &value_felts)?,
    })
}

type Emitted = Vec<(String, Value, Map<String, Value>)>;

fn derive_release_facts(
    definition: &Value,
    overrides: &Map<String, Value>,
    entry_roster: u64,
) -> Result<Emitted, String> {
    let mut rows: Emitted = Vec::new();
    let mut emit = |name: &str, value: Value, keys: Value| {
        rows.push((
            name.to_string(),
            value,
            keys.as_object().cloned().unwrap_or_default(),
        ));
    };
    let rules = &definition["rules"];
    let settlement = &definition["settlement"];
    let mut slice = rules
        .as_object()
        .cloned()
        .ok_or("A release definition names no rules")?;
    slice.insert(
        "troop_stamina_config".into(),
        normalize_stamina(rules["troop_stamina_config"].clone()),
    );
    slice.insert(
        "biome_climate_config".into(),
        overrides
            .get("biome_climate")
            .cloned()
            .unwrap_or(Value::Null),
    );
    let map = overrides
        .get("map")
        .filter(|map| !map.is_null())
        .cloned()
        .unwrap_or_else(|| rules["map_config"].clone());
    slice.insert("map_config".into(), map);
    slice.insert(
        "map_center_offset".into(),
        overrides
            .get("map_center_offset")
            .cloned()
            .unwrap_or(Value::Null),
    );
    emit("SliceRules", Value::Object(slice), json!({}));
    let roster = number_of(&rules["entry_rule"]) == Some(entry_roster);
    emit(
        "SettlementRules",
        json!({
            "registration_start": overrides.get("registration_start").cloned().unwrap_or(Value::Null),
            "registration_limit": 0,
            "mode": if roster { settlement["mode"].clone() } else { json!({"variant": {"Single": {}}}) },
            "spacing": settlement["spacing"].clone(),
        }),
        json!({}),
    );
    let resources = &definition["resources"];
    for rule in list(&resources["resources"]) {
        let mut rule = rule.as_object().cloned().unwrap_or_default();
        let resource_type = rule.remove("resource_type").unwrap_or(Value::Null);
        emit(
            "ResourceRule",
            Value::Object(rule),
            json!({ "resource_type": resource_type }),
        );
    }
    for item in list(&resources["production"]) {
        emit(
            "ProductionRecipe",
            item["recipe"].clone(),
            json!({ "resource_type": item["resource_type"] }),
        );
    }
    for item in list(&resources["mine_kinds"]) {
        emit(
            "MineKindConfig",
            item["config"].clone(),
            json!({ "kind": item["kind"] }),
        );
    }
    emit(
        "MinePool",
        json!({ "weights": resources["surface_mines"] }),
        json!({}),
    );
    let structures = &definition["structures"];
    for item in list(&structures["buildings"]) {
        emit(
            "BuildingRule",
            item["rule"].clone(),
            json!({ "category": item["category"] }),
        );
    }
    for item in list(&structures["research"]) {
        emit(
            "ResearchPrice",
            item["price"].clone(),
            json!({ "row": item["row"], "tier": item["tier"] }),
        );
    }
    if let Some(research) = structures
        .get("research_rules")
        .map(some)
        .transpose()?
        .flatten()
    {
        emit("ResearchRules", research, json!({}));
    }
    if let Some(board) = some(&structures["board"])? {
        emit("BoardRules", board, json!({}));
    }
    if let Some(nature) = structures
        .get("nature_rules")
        .map(some)
        .transpose()?
        .flatten()
    {
        emit("NatureRules", nature, json!({}));
    }
    if let Some(places) = structures
        .get("place_rules")
        .map(some)
        .transpose()?
        .flatten()
    {
        emit("PlaceRules", places, json!({}));
    }
    if let Some(pets) = structures
        .get("pet_rules")
        .map(some)
        .transpose()?
        .flatten()
    {
        emit("PetRules", pets, json!({}));
    }
    if let Some(fish) = structures
        .get("fish_rules")
        .map(some)
        .transpose()?
        .flatten()
    {
        emit("FishRules", fish, json!({}));
    }
    emit(
        "UpgradeLimits",
        structures["upgrade_limits"].clone(),
        json!({}),
    );
    if !definition["troops"]["stamina_tiers"].is_null() {
        emit(
            "StaminaTierRules",
            definition["troops"]["stamina_tiers"].clone(),
            json!({}),
        );
    }
    if !definition["troops"]["army_slots"].is_null() {
        emit(
            "ArmySlotRules",
            definition["troops"]["army_slots"].clone(),
            json!({}),
        );
    }
    for (index, recipe) in list(&structures["upgrades"]).iter().enumerate() {
        emit(
            "UpgradeRecipe",
            recipe.clone(),
            json!({ "level": index + 1 }),
        );
    }
    emit("RealmGrants", settlement["realms"].clone(), json!({}));
    if settlement["order_aspects"]
        .as_array()
        .is_some_and(|orders| !orders.is_empty())
    {
        emit(
            "AspectRules",
            json!({ "orders": settlement["order_aspects"] }),
            json!({}),
        );
    }
    emit("VillageRules", settlement["villages"].clone(), json!({}));
    for (depth, rules) in list(&settlement["depths"]).iter().enumerate() {
        let mut rules = rules.as_object().cloned().unwrap_or_default();
        rules.entry("camp_labor_bps").or_insert(json!(5000));
        emit(
            "DepthRules",
            Value::Object(rules),
            json!({ "depth": depth }),
        );
    }
    for (layer, rings) in list(&settlement["rings"]["rules"]).iter().enumerate() {
        for (index, rules) in list(rings).iter().enumerate() {
            emit(
                "RingRules",
                rules.clone(),
                json!({ "layer": layer, "ring": index + 1 }),
            );
        }
    }
    let economy = &definition["economy"];
    if let Some(deep) = economy.get("deep").map(some).transpose()?.flatten() {
        if deep.get("ring_spacing").is_some() {
            if deep.get("altar_progress").is_some() {
                emit("DeepProgress", deep.clone(), json!({}));
            }
            emit("DeepRules", deep, json!({}));
        }
    }
    for (index, rings) in list(&economy["deep_rings"]).iter().enumerate() {
        for (ring, rules) in list(rings).iter().enumerate() {
            emit(
                "DeepRing",
                rules.clone(),
                json!({ "size": index + 1, "ring": ring }),
            );
        }
    }
    for (field, model) in [
        ("race", "RaceRules"),
        ("banes", "BaneRules"),
        ("quests", "QuestRules"),
        ("blitz", "BlitzRules"),
    ] {
        if let Some(rules) = economy.get(field).map(some).transpose()?.flatten() {
            emit(model, rules, json!({}));
        }
    }
    for (field, model) in [("boons", "BoonRules"), ("race_goal", "RaceGoal")] {
        if let Some(rules) = economy.get(field) {
            emit(model, rules.clone(), json!({}));
        }
    }
    Ok(rows)
}

fn list(value: &Value) -> Vec<Value> {
    value.as_array().cloned().unwrap_or_default()
}

fn some(value: &Value) -> Result<Option<Value>, String> {
    match value.as_object() {
        Some(object) if object.len() == 1 && object.contains_key("Some") => {
            Ok(Some(object["Some"].clone()))
        }
        Some(object) if object.len() == 1 && object.contains_key("None") => Ok(None),
        _ => Err("A release definition option is missing".into()),
    }
}

fn number_of(value: &Value) -> Option<u64> {
    felt_of(value).and_then(|felt| felt.low_u64())
}

fn felt_of(value: &Value) -> Option<Felt> {
    match value {
        Value::Number(number) => number.as_u64().map(Felt::from_u64),
        Value::String(text) => Felt::parse(text),
        Value::Bool(flag) => Some(Felt::from_u64(*flag as u64)),
        _ => None,
    }
}

fn scale_game_clocks(definition: &Value, scale: u64) -> Result<Value, String> {
    if scale == 0 {
        return Err("Season clock scale must be a positive integer".into());
    }
    if scale == 1 {
        return Ok(definition.clone());
    }
    let mut scaled = definition.clone();
    shorten(
        &mut scaled["rules"]["tick_config"]["armies_tick_in_seconds"],
        scale,
        "armies_tick_in_seconds",
    )?;
    for resource in scaled["resources"]["resources"]
        .as_array_mut()
        .into_iter()
        .flatten()
    {
        quicken(&mut resource["realm_rate"], scale)?;
        quicken(&mut resource["village_rate"], scale)?;
    }
    quicken(&mut scaled["structures"]["camps"]["labor_rate"], scale)?;
    let board = scaled["structures"]["board"]
        .get_mut("Some")
        .ok_or("A scaled season requires a workshop rate")?;
    if board.get("workshop_rate").is_none() {
        return Err("A scaled season requires a workshop rate".into());
    }
    quicken(&mut board["workshop_rate"], scale)?;
    for mine in scaled["resources"]["mine_kinds"]
        .as_array_mut()
        .into_iter()
        .flatten()
    {
        quicken(&mut mine["config"]["production_rate"], scale)?;
    }
    shorten(
        &mut scaled["rules"]["day_unit_seconds"],
        scale,
        "day_unit_seconds",
    )?;
    shorten(
        &mut scaled["rules"]["relic_seconds_per_rank"],
        scale,
        "relic_seconds_per_rank",
    )?;
    Ok(scaled)
}

fn shorten(value: &mut Value, scale: u64, name: &str) -> Result<(), String> {
    let seconds = number_of(value).ok_or_else(|| format!("{name} is not a clock value"))?;
    if seconds % scale != 0 {
        return Err(format!(
            "{name} {seconds} does not divide by clock scale {scale}"
        ));
    }
    *value = as_clock(value, (seconds / scale) as u128);
    Ok(())
}

fn quicken(value: &mut Value, scale: u64) -> Result<(), String> {
    let rate = felt_of(value)
        .and_then(|felt| felt.decimal().parse::<u128>().ok())
        .ok_or("A rate is not a clock value")?;
    *value = as_clock(value, rate * scale as u128);
    Ok(())
}

fn as_clock(original: &Value, value: u128) -> Value {
    match original {
        Value::Number(_) if value <= u64::MAX as u128 => json!(value as u64),
        _ => Value::String(value.to_string()),
    }
}

struct Encoder<'a> {
    registry: &'a Registry,
    felts: Vec<Felt>,
}

impl<'a> Encoder<'a> {
    fn scalar(&mut self, value: &Value, ty: &str) -> Result<(), String> {
        let felt = felt_of(value).ok_or_else(|| format!("{ty} cannot hold {value}"))?;
        self.felts.push(felt);
        Ok(())
    }

    fn encode(&mut self, ty: &str, value: &Value) -> Result<(), String> {
        if ty == "()" {
            return Ok(());
        }
        if let Some(inner) = span_element(ty) {
            let items = value
                .as_array()
                .ok_or_else(|| format!("{ty} needs an array"))?;
            self.felts.push(Felt::from_u64(items.len() as u64));
            for item in items {
                self.encode(inner, item)?;
            }
            return Ok(());
        }
        if ty.starts_with('(') {
            for (index, member) in tuple_types(ty).iter().enumerate() {
                let item = value
                    .get(index)
                    .or_else(|| value.get(index.to_string()))
                    .ok_or("Tuple member missing")?;
                self.encode(member, item)?;
            }
            return Ok(());
        }
        if ty == "core::integer::u256" {
            let felt = felt_of(value).ok_or("u256 needs a number")?;
            let bytes = felt.to_bytes_be();
            let mut high = [0u8; 32];
            let mut low = [0u8; 32];
            high[16..].copy_from_slice(&bytes[..16]);
            low[16..].copy_from_slice(&bytes[16..]);
            self.felts.push(felt_from_bytes(low));
            self.felts.push(felt_from_bytes(high));
            return Ok(());
        }
        match self.registry.schema.types.get(ty) {
            Some(TypeDefinition::Struct { members }) => {
                for member in members {
                    let item = value
                        .get(&member.name)
                        .ok_or_else(|| format!("Missing {} in {ty}", member.name))?;
                    self.encode(&member.ty, item)?;
                }
                Ok(())
            }
            Some(TypeDefinition::Enum { variants }) => {
                let (name, payload) = enum_choice(ty, value)?;
                let (ordinal, variant) = variants
                    .iter()
                    .enumerate()
                    .find(|(_, variant)| variant.name == name)
                    .ok_or_else(|| format!("Invalid native enum {ty}"))?;
                self.felts
                    .push(Felt::from_u64(variant.wire_id.unwrap_or(ordinal as u64)));
                self.encode(&variant.ty, &payload)
            }
            None => self.scalar(value, ty),
        }
    }
}

fn enum_choice(ty: &str, value: &Value) -> Result<(String, Value), String> {
    if ty == "core::bool" {
        let flag = match value {
            Value::Bool(flag) => *flag,
            other => number_of(other).ok_or("bool needs a flag")? != 0,
        };
        return Ok((if flag { "True" } else { "False" }.into(), json!({})));
    }
    if ty.starts_with("core::option::Option::<") {
        return Ok(match value {
            Value::Null => ("None".into(), json!({})),
            Value::Object(object) if object.len() == 1 && object.contains_key("None") => {
                ("None".into(), json!({}))
            }
            Value::Object(object) if object.len() == 1 && object.contains_key("Some") => {
                ("Some".into(), object["Some"].clone())
            }
            other => ("Some".into(), other.clone()),
        });
    }
    match value {
        Value::String(name) => Ok((name.clone(), json!({}))),
        Value::Object(object) if object.len() == 1 => {
            let (name, payload) = object.iter().next().expect("one entry");
            if name == "variant" {
                return enum_choice(ty, payload);
            }
            Ok((name.clone(), payload.clone()))
        }
        _ => Err(format!("Invalid native enum {ty}")),
    }
}

fn felt_from_bytes(bytes: [u8; 32]) -> Felt {
    let mut hex = String::from("0x");
    for byte in bytes {
        hex.push_str(&format!("{byte:02x}"));
    }
    Felt::parse(&hex).expect("32 bytes are a number")
}
