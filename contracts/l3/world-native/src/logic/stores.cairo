use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
use crate::resources::{ResourceKey, has_castle_limit};

#[inline(always)]
pub fn store_key(place: ResourceKey) -> ResourceKey {
    place
}

#[inline(always)]
pub fn assert_makes(_production: crate::resources::Production) {}

#[inline(never)]
pub fn store_limit(key: ResourceKey, resource_type: u8) -> Option<u128> {
    if !has_castle_limit(resource_type) {
        return None;
    }
    let base = crate::state::read().structures.structures.entry((key.game_id, key.entity_id)).base.read();
    if base.category != crate::taxonomy::REALM_CATEGORY {
        return None;
    }
    let castle_base = castle_store(base.level) * crate::rules::RESOURCE_PRECISION;
    let copies: u128 = crate::buildings::building_count(
        crate::logic::buildings::counts(key), store_building(resource_type),
    )
        .into();
    let step: u128 = crate::balance::structures::BOARD.storage_step_bps.into();
    Some(castle_base * (10000 + copies * step) / 10000)
}

pub fn is_store_building(category: u8) -> bool {
    category == crate::research::LABOR_STORE
        || category == crate::research::WHEAT_STORE
        || category == crate::research::TROOP_STORE
}

fn castle_store(level: u8) -> u128 {
    let board = crate::balance::structures::BOARD;
    match level {
        0 => board.settlement_resource_cap,
        1 => board.city_resource_cap,
        2 => board.kingdom_resource_cap,
        3 => board.empire_resource_cap,
        _ => panic!("invalid structure level"),
    }.into()
}

fn store_building(resource_type: u8) -> u8 {
    if resource_type == crate::resources::LABOR {
        crate::research::LABOR_STORE
    } else if resource_type == crate::resources::WHEAT {
        crate::research::WHEAT_STORE
    } else {
        crate::research::TROOP_STORE
    }
}
