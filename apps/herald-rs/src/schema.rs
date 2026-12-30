use serde::Deserialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};

use crate::felt::Felt;

pub const STORY_EVENT: &str = "StoryEvent";

#[derive(Deserialize)]
pub struct WorldDocument {
    pub world: WorldAddress,
    pub native: NativeRelease,
    pub shard: Option<Value>,
}

#[derive(Deserialize)]
pub struct WorldAddress {
    pub address: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeRelease {
    pub version: u32,
    pub deployment_block: u64,
    pub active_schema: String,
    pub schemas: HashMap<String, Schema>,
    pub releases: HashMap<String, ReleaseEntry>,
}

#[derive(Deserialize)]
pub struct ReleaseEntry {
    pub schema: Option<String>,
}

#[derive(Deserialize)]
pub struct Schema {
    pub identity: String,
    pub games: Games,
    pub models: Vec<Model>,
    pub events: Vec<EventProjection>,
    pub types: HashMap<String, TypeDefinition>,
    #[serde(rename = "identifierConstants")]
    pub identifier_constants: Value,
}

#[derive(Deserialize)]
pub struct Games {
    pub events: Vec<EventLayout>,
}

#[derive(Deserialize, Clone)]
pub struct Member {
    pub name: String,
    #[serde(rename = "type")]
    pub ty: String,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
}

#[derive(Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Game,
    Deployment,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    pub name: String,
    pub identity: String,
    pub scope: Scope,
    pub keys: Vec<Member>,
    pub members: Vec<Member>,
    #[serde(default)]
    pub derived_from: Option<String>,
    #[serde(default)]
    pub emitter_key: Option<String>,
    #[serde(default)]
    pub absence: Option<Absence>,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Absence {
    pub value: String,
    #[serde(default)]
    pub parent: Option<String>,
    #[serde(default)]
    pub parent_keys: serde_json::Map<String, Value>,
}

#[derive(Deserialize)]
pub struct EventProjection {
    pub name: String,
    pub scope: Scope,
    pub version: u64,
}

#[derive(Deserialize)]
pub struct EventLayout {
    pub name: String,
    pub prefix: Vec<String>,
    pub members: Vec<Member>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum TypeDefinition {
    Struct { members: Vec<Member> },
    Enum { variants: Vec<Variant> },
}

#[derive(Deserialize)]
pub struct Variant {
    pub name: String,
    #[serde(rename = "type")]
    pub ty: String,
    #[serde(default, rename = "wireId")]
    pub wire_id: Option<u64>,
}

pub struct ModelInfo {
    pub name: String,
    pub identity: Felt,
    pub scope: Scope,
    pub keys: Vec<Member>,
    pub members: Vec<Member>,
    pub member_ids: Vec<Felt>,
    pub derived: bool,
    pub emitter_key: Option<String>,
    pub absence: Option<Absence>,
}

pub struct LayoutInfo {
    pub name: String,
    pub prefix: Vec<Felt>,
    pub members: Vec<Member>,
    pub projection: Option<(Scope, u64)>,
}

pub struct Registry {
    pub world: Felt,
    pub schema_identity: String,
    pub schemas: HashSet<String>,
    pub deployment_block: u64,
    pub shard_chain_id: Option<String>,
    pub entry_roster: u64,
    pub schema: Schema,
    pub models: Vec<ModelInfo>,
    pub by_identity: HashMap<Felt, usize>,
    pub by_name: HashMap<String, usize>,
    pub layouts: Vec<LayoutInfo>,
    pub releases: HashMap<String, Option<String>>,
}

impl Registry {
    pub fn load(document: WorldDocument) -> Result<Registry, String> {
        let mut native = document.native;
        if native.version != 2 {
            return Err("Invalid native release".into());
        }
        let world = Felt::parse(&document.world.address).ok_or("Invalid world address")?;
        if world.is_zero() {
            return Err("Zero Games emitter".into());
        }
        let schemas = native.schemas.keys().cloned().collect();
        let schema = native
            .schemas
            .remove(&native.active_schema)
            .ok_or_else(|| format!("Missing native schema {}", native.active_schema))?;
        if schema.identity != native.active_schema {
            return Err("Native schema identity mismatch".into());
        }
        let models: Vec<ModelInfo> = schema
            .models
            .iter()
            .map(|model| ModelInfo {
                name: model.name.clone(),
                identity: Felt::parse(&model.identity).expect("model identity is a felt"),
                scope: model.scope,
                keys: model.keys.clone(),
                members: model.members.clone(),
                member_ids: model
                    .members
                    .iter()
                    .map(|member| {
                        Felt::parse(member.id.as_deref().unwrap_or("-1")).unwrap_or_default()
                    })
                    .collect(),
                derived: model.derived_from.is_some(),
                emitter_key: model.emitter_key.clone(),
                absence: model.absence.clone(),
            })
            .collect();
        let layouts = schema
            .games
            .events
            .iter()
            .map(|layout| LayoutInfo {
                name: layout.name.clone(),
                prefix: layout
                    .prefix
                    .iter()
                    .map(|key| Felt::parse(key).expect("prefix is a felt"))
                    .collect(),
                members: layout.members.clone(),
                projection: schema
                    .events
                    .iter()
                    .find(|projection| projection.name == layout.name)
                    .map(|projection| (projection.scope, projection.version)),
            })
            .collect();
        let entry_roster = schema.identifier_constants["rule"]["ENTRY_ROSTER"]
            .as_u64()
            .ok_or("Schema names no roster entry rule")?;
        Ok(Registry {
            world,
            entry_roster,
            shard_chain_id: document
                .shard
                .as_ref()
                .and_then(|shard| shard["chainId"].as_str())
                .map(str::to_string),
            schema_identity: native.active_schema,
            schemas,
            deployment_block: native.deployment_block,
            by_identity: models
                .iter()
                .enumerate()
                .map(|(index, model)| (model.identity, index))
                .collect(),
            by_name: models
                .iter()
                .enumerate()
                .map(|(index, model)| (model.name.clone(), index))
                .collect(),
            models,
            layouts,
            releases: native
                .releases
                .into_iter()
                .map(|(id, entry)| (id, entry.schema))
                .collect(),
            schema,
        })
    }

    pub fn records(&self, event: &str) -> bool {
        self.layouts.iter().any(|layout| layout.name == event && layout.projection.is_some() && layout.members.iter().any(|member| member.name == "game_id"))
    }

    pub fn tells(&self, story: &str) -> bool {
        let told = self.layouts.iter().filter(|layout| layout.name == STORY_EVENT).flat_map(|layout| &layout.members).find(|member| member.name == "story");
        match told.and_then(|member| self.schema.types.get(&member.ty)) {
            Some(TypeDefinition::Enum { variants }) => variants.iter().any(|variant| variant.name == story),
            _ => false,
        }
    }

    pub fn model(&self, name: &str) -> Option<usize> {
        self.by_name.get(name).copied()
    }
}

#[cfg(test)]
pub fn registry_without(absent: &[&str]) -> Registry {
    let source = include_str!("../../../contracts/l3/world-native/schema/schema.json");
    let mut schema: Value = serde_json::from_str(source).expect("the schema is JSON");
    let models = schema["models"].as_array_mut().expect("the schema lists its models");
    let named = models.len();
    models.retain(|model| !absent.iter().any(|name| model["name"] == *name));
    assert_eq!(models.len(), named - absent.len());
    let identity = schema["identity"].as_str().expect("the schema has an identity").to_string();
    let document = serde_json::json!({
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
