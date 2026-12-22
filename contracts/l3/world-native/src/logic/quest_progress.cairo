#[cfg(not(feature: "blitz"))]
use starknet::storage::StorageMapReadAccess;
#[cfg(not(feature: "blitz"))]
use crate::quests::IQuestProgressDispatcherTrait;
use crate::resources::ResourceKey;

#[cfg(feature: "blitz")]
pub fn record(_home: ResourceKey, _kind: u8, _amount: u128, _timestamp: u64) {}

#[cfg(not(feature: "blitz"))]
pub fn record(home: ResourceKey, kind: u8, amount: u128, timestamp: u64) {
    if amount == 0 {
        return;
    }
    let state = crate::state::read();
    let release = state.game_releases.read(home.game_id);
    assert!(release != 0, "game has no release");
    crate::quests::IQuestProgressLibraryDispatcher {
        class_hash: crate::logic::release::release_class(release, crate::slots::BRIDGE),
    }
        .record_quest_progress(home, kind, amount, timestamp);
}

pub fn revealed(home: ResourceKey, count: u128, timestamp: u64) {
    record(home, crate::quests::MAP, count, timestamp);
    record(home, crate::quests::LIGHTS, count, timestamp);
}

pub fn deployed(home: ResourceKey, category: u8, timestamp: u64) {
    if category == crate::taxonomy::REALM_CATEGORY {
        record(home, crate::quests::DEPLOY, 1, timestamp);
    }
}

pub fn upgraded(home: ResourceKey, category: u8, timestamp: u64) {
    if category == crate::taxonomy::REALM_CATEGORY {
        record(home, crate::quests::UPGRADE, 1, timestamp);
    }
}

pub fn site_cleared(home: ResourceKey, timestamp: u64) {
    record(home, crate::quests::STAND, 1, timestamp);
}

pub fn guard_beaten(home: ResourceKey, guard_count: u128, timestamp: u64) {
    record(home, crate::quests::HUNT, 1, timestamp);
    record(home, crate::quests::CULL, guard_count / crate::rules::RESOURCE_PRECISION, timestamp);
}

pub fn cleared(home: ResourceKey, guard_count: u128, timestamp: u64) {
    site_cleared(home, timestamp);
    guard_beaten(home, guard_count, timestamp);
}
