use core::num::traits::{Bounded, Zero};
use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess};
use crate::resources::{IResourceOperationsDispatcherTrait, ResourceAmount, ResourceKey, SettledResource};

pub fn store_limit(_key: ResourceKey, _resource_type: u8) -> Option<u128> {
    None
}

#[inline(always)]
pub fn bring_home(_home: ResourceKey, _haul: ResourceAmount, stored: u128, _timestamp: u64) -> u128 {
    stored
}

#[inline(always)]
pub fn send_troops_home(_home: ResourceKey, _day: u64, _survivors: Span<crate::resources::ReturningArmy>) {}

#[inline(always)]
pub fn unload_cart(
    _key: ResourceKey, _resource_type: u8, ref store: SettledResource, _unit_weight: u128, _timestamp: u64,
) {}

pub fn assert_makes(production: crate::resources::Production) {
    assert!(production.building_count != 0, "no building makes this");
}

pub fn store_key(place: ResourceKey) -> ResourceKey {
    let owner = crate::state::read().structures.structures.entry((place.game_id, place.entity_id)).owner.read();
    if owner.is_zero() {
        place
    } else {
        stock(place.game_id, owner)
    }
}

pub fn stock(game_id: u32, player: ContractAddress) -> ResourceKey {
    let entity_id = crate::state::read().games.open_homes.read((game_id, player));
    assert!(entity_id != 0, "player has no stock");
    ResourceKey { game_id, entity_id }
}

pub fn open(realm: ResourceKey, player: ContractAddress) {
    let game_id = realm.game_id;
    if crate::state::read().games.open_homes.read((game_id, player)) != 0 {
        return;
    }
    let entity_id = crate::entity_ids::allocate_home(game_id, realm.entity_id);
    crate::state::write().games.open_homes.write((game_id, player), entity_id);
    publish(game_id, player, entity_id);
    crate::logic::structure_actions::resources_dispatcher(game_id)
        .initialize_resources(ResourceKey { game_id, entity_id }, Bounded::MAX);
}

fn publish(game_id: u32, player: ContractAddress, stock: u64) {
    let row = crate::events::RowSet {
        version: 1,
        model: 'PlayerStock',
        keys: array![game_id.into(), player.into()].span(),
        values: array![stock.into()].span(),
    };
    let mut event_keys = array![selector!("RowSet")];
    let mut event_data = array![];
    starknet::Event::append_keys_and_data(@row, ref event_keys, ref event_data);
    starknet::syscalls::emit_event_syscall(event_keys.span(), event_data.span()).unwrap();
}
