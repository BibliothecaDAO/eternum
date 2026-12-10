use std::sync::LazyLock;

use crate::felt::Felt;
use crate::tables::TABLES;

const CANONICAL_REALMS: &str = include_str!("../../../packages/core/src/data/canonical-realms.json");
const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

static REALM_NAMES: LazyLock<Vec<String>> = LazyLock::new(|| {
    let catalog: serde_json::Value = serde_json::from_str(CANONICAL_REALMS).expect("canonical realms are JSON");
    catalog["realms"]
        .as_array()
        .expect("canonical realms list realms")
        .iter()
        .map(|realm| realm[0].as_str().expect("a canonical realm has a name").to_string())
        .collect()
});

pub fn safe_integer(value: Felt) -> Result<u64, String> {
    value
        .low_u64()
        .filter(|value| *value <= MAX_SAFE_INTEGER)
        .ok_or_else(|| format!("Native integer cannot be represented as a JavaScript number: {}", value.decimal()))
}

fn fold_entity_id(entity: u64, seed: u32) -> u32 {
    let low = (entity % (1 << 32)) as u32;
    let high = (entity >> 32) as u32;
    low ^ seed ^ high.wrapping_mul(0x9e37_79b1)
}

fn mix(word: u32) -> u32 {
    let hash = (word ^ (word >> 16)).wrapping_mul(0x85eb_ca6b);
    let hash = (hash ^ (hash >> 13)).wrapping_mul(0xc2b2_ae35);
    hash ^ (hash >> 16)
}

fn realm_name(home: u64) -> String {
    let word = mix(fold_entity_id(home, 0x27d4_eb2d)) as usize;
    let syllables = &TABLES.realm_syllables;
    let (first, middle, last) = (syllables.first.len(), syllables.middle.len(), syllables.last.len());
    format!(
        "{}{}{}",
        syllables.first[word % first],
        syllables.middle[(word / first) % middle],
        syllables.last[(word / (first * middle)) % last]
    )
}

fn canonical_realm_name(realm: i64) -> String {
    usize::try_from(realm - 1).ok().and_then(|index| REALM_NAMES.get(index)).cloned().unwrap_or_default()
}

pub struct RealmHome {
    pub realm_id: i64,
    pub home: Felt,
    pub has_wonder: bool,
    pub created_release_id: i64,
    pub settled_home: Option<Felt>,
}

pub fn home_name(home: &RealmHome) -> Result<String, String> {
    let name = if home.created_release_id < TABLES.first_release_naming_unheld_homes || home.settled_home == Some(home.home) {
        canonical_realm_name(home.realm_id)
    } else {
        realm_name(safe_integer(home.home)?)
    };
    Ok(if home.has_wonder { format!("WONDER - {name}") } else { name })
}
