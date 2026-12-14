use core::num::traits::Zero;
use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::map::HYPERSTRUCTURE_PLACES;
use crate::resources::ResourceKey;
use crate::troops::Coord;

pub fn key_at(game_id: u32, coord: Coord) -> ResourceKey {
    let center = crate::logic::blitz::map::center(game_id);
    let places = HYPERSTRUCTURE_PLACES.span();
    for index in 0..places.len() {
        if crate::logic::blitz::map::coord(center, *places.at(index).place) == coord {
            return key_of(game_id, index);
        }
    }
    panic!("missing reservation")
}

pub fn keys(game_id: u32) -> Span<ResourceKey> {
    let mut keys = array![];
    for index in 0..HYPERSTRUCTURE_PLACES.span().len() {
        keys.append(key_of(game_id, index));
    }
    keys.span()
}

pub fn never_held(key: ResourceKey) -> bool {
    crate::state::read().hyperstructures.held_since.read((key.game_id, key.entity_id)).is_zero()
}

pub fn pay_holder(key: ResourceKey, holder: ContractAddress, until: u64) {
    let state = crate::state::write();
    if holder.is_non_zero() {
        let held: u128 = (until - state.hyperstructures.held_since.read((key.game_id, key.entity_id))).into();
        let points = held * points_per_second(key);
        if points != 0 {
            crate::logic::blitz::points::award(key.game_id, holder, points);
        }
    }
    state.hyperstructures.held_since.write((key.game_id, key.entity_id), until);
}

pub fn pay_final_holders(game_id: u32, end_at: u64) {
    for key in keys(game_id) {
        pay_holder(*key, crate::logic::structures::owner(*key), end_at);
    }
}

fn key_of(game_id: u32, index: u32) -> ResourceKey {
    ResourceKey { game_id, entity_id: (crate::entity_ids::MAX_HOME_NAMESPACE - index).into() }
}

fn points_per_second(key: ResourceKey) -> u128 {
    let first: u64 = crate::entity_ids::MAX_HOME_NAMESPACE.into();
    let places = HYPERSTRUCTURE_PLACES.span();
    if key.entity_id > first || first - key.entity_id >= places.len().into() {
        return 0;
    }
    let place = *places.at((first - key.entity_id).try_into().unwrap());
    place.points_per_second
}
