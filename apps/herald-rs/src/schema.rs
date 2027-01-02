pub use herald::schema::*;
#[cfg(test)]
use serde_json::Value;

pub const STORY_EVENT: &str = "StoryEvent";

pub trait FrontierSchema {
    fn entry_roster(&self) -> Result<u64, String>;
    fn tells(&self, story: &str) -> bool;
}

impl FrontierSchema for Registry {
    fn entry_roster(&self) -> Result<u64, String> {
        self.schema.identifier_constants["rule"]["ENTRY_ROSTER"]
            .as_u64()
            .ok_or_else(|| "Schema names no roster entry rule".into())
    }

    fn tells(&self, story: &str) -> bool {
        let told = self.layouts.iter().filter(|layout| layout.name == STORY_EVENT).flat_map(|layout| &layout.members).find(|member| member.name == "story");
        match told.and_then(|member| self.schema.types.get(&member.ty)) {
            Some(TypeDefinition::Enum { variants }) => variants.iter().any(|variant| variant.name == story),
            _ => false,
        }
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
