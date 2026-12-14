use starknet::storage::{StorageMapReadAccess, StoragePathEntry, StoragePointerReadAccess};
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
    let board = crate::balance::structures::BOARD;
    let base = crate::state::read().structures.structures.entry((key.game_id, key.entity_id)).base.read();
    if base.category != crate::taxonomy::REALM_CATEGORY {
        return None;
    }
    let level = crate::logic::resources::catch_up_level(base.level);
    let cap: u128 = if resource_type == crate::resources::LABOR {
        (*crate::balance::structures::LABOR_STORES.span().at(level.into())).into()
    } else if resource_type == crate::resources::WHEAT {
        let cap = match level {
            0 => board.settlement_resource_cap,
            1 => board.city_resource_cap,
            2 => board.kingdom_resource_cap,
            3 => board.empire_resource_cap,
            _ => panic!("invalid structure level"),
        };
        cap.into()
    } else {
        Into::<u32, u128>::into(crate::troops::deployment_cap(crate::balance::rules::TROOP_LIMIT_CONFIG, level))
            * Into::<u8, u128>::into(board.troop_store_deploys)
    };
    let castle_base = cap * crate::rules::RESOURCE_PRECISION;
    let stores = if resource_type == crate::resources::WHEAT || resource_type == crate::resources::LABOR {
        crate::buildings::category_count(
            crate::state::read().buildings.structure_buildings.read((key.game_id, key.entity_id)),
            crate::research::STOREROOM,
        )
    } else {
        0
    };
    let stores: u128 = stores.into();
    Some(castle_base * (10000 + stores * board.storage_step_bps.into()) / 10000)
}
