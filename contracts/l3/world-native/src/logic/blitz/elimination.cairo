use core::num::traits::Zero;
use starknet::ContractAddress;
use crate::balance::map::REALM_PLACES;
use crate::resources::ResourceKey;
use crate::troops::ExplorerKey;

pub fn retire_without_realm(fallen: ResourceKey, player: ContractAddress, timestamp: u64) {
    if holds_a_realm(fallen.game_id, player) {
        return;
    }
    disband_armies(fallen);
    for site in crate::logic::blitz::hyperstructures::keys(fallen.game_id) {
        free_if_held(*site, player, timestamp);
    }
    for site in crate::logic::blitz::discovery::keys(fallen.game_id) {
        free_if_held(*site, player, timestamp);
    }
}

fn holds_a_realm(game_id: u32, player: ContractAddress) -> bool {
    for realm_id in 1..REALM_PLACES.span().len() + 1 {
        if crate::logic::structures::owner(ResourceKey { game_id, entity_id: realm_id.into() }) == player {
            return true;
        }
    }
    false
}

fn free_if_held(site: ResourceKey, player: ContractAddress, timestamp: u64) {
    if crate::logic::structures::owner(site) != player {
        return;
    }
    disband_armies(site);
    crate::logic::blitz::hyperstructures::pay_holder(site, player, timestamp);
    crate::logic::guards::GuardState::reset(site);
    crate::logic::structures::StructureState::transfer_owner(site, Zero::zero());
}

fn disband_armies(home: ResourceKey) {
    for explorer_id in crate::logic::troops::home_armies(home) {
        let key = ExplorerKey { game_id: home.game_id, explorer_id: *explorer_id };
        crate::logic::troops::destroy_explorer(key, crate::logic::troops::explorer(key).expect('missing home army'));
    }
}
