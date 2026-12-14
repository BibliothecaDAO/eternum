use starknet::storage::StorageMapReadAccess;
pub use world_test_support::tests::troop_management::*;
use crate::troops::Coord;
use super::fixture::{EAST, RESTED_AT, found_realm, place, seated_pair, step_east};
use super::play_fixture::{TestAction, play};

const WEST: u8 = 3;
const OUTER: u32 = 1;
const HELD: u64 = 1000;
const POINT: u128 = 1000000;

fn owner(d: super::Deployment, key: ResourceKey) -> starknet::ContractAddress {
    snforge_std::interact_with_state(d.games, || crate::logic::structures::owner(key))
}

fn points(d: super::Deployment, game_id: u32, player: starknet::ContractAddress) -> u128 {
    snforge_std::interact_with_state(d.games, || crate::state::read().season.player_points.read((game_id, player)))
}

fn armies(d: super::Deployment, home: ResourceKey) -> u32 {
    IStructureOperationsDispatcher { contract_address: d.games }.home_armies(home).len()
}

fn realm_of(d: super::Deployment, game_id: u32, player: starknet::ContractAddress) -> (ResourceKey, Coord) {
    let seat = if owner(d, ResourceKey { game_id, entity_id: 1 }) == player {
        0_u32
    } else {
        1
    };
    (
        ResourceKey { game_id, entity_id: seat.into() + 1 },
        place(d, game_id, *crate::balance::map::REALM_PLACES.span().at(seat).place),
    )
}

fn open(d: super::Deployment, key: ResourceKey) {
    snforge_std::interact_with_state(d.games, || crate::logic::guards::GuardState::reset(key));
}

fn army_two_east_of(
    d: super::Deployment, game_id: u32, player: starknet::ContractAddress, home: u64, target: Coord,
) -> u64 {
    let home = ResourceKey { game_id, entity_id: home };
    let coord = step_east(target, 2);
    found_realm(d, home, player, coord);
    super::fixture::raise(d, player, home, TroopType::Knight, 0, 100, WEST)
}

fn take(d: super::Deployment, player: starknet::ContractAddress, army: u64, target: ResourceKey, at: u64) {
    let command = super::Command::BattleGuard(
        crate::commands::Battle { attacker_id: army, defender_id: target.entity_id },
    );
    assert!(play(d.games, TestAction { game_id: target.game_id, actor: player, command }, 987654321, at));
    assert!(owner(d, target) == player);
}

fn pair_with_a_held_hyperstructure() -> (super::Deployment, u32, starknet::ContractAddress, ResourceKey, Coord) {
    let (d, game_id, rival) = seated_pair();
    let coord = place(d, game_id, *crate::balance::map::HYPERSTRUCTURE_PLACES.span().at(OUTER).place);
    super::resource_commands::assert_executes(
        d, game_id, super::Command::RaiseHyperstructure(coord), super::fixture::RAISED_AT,
    );
    let key = ResourceKey { game_id, entity_id: (crate::entity_ids::MAX_HOME_NAMESPACE - OUTER).into() };
    open(d, key);
    let army = army_two_east_of(d, game_id, rival, 101, coord);
    take(d, rival, army, key, RESTED_AT);
    (d, game_id, rival, key, coord)
}

#[test]
fn losing_the_last_realm_takes_the_player_off_the_map_and_keeps_their_points() {
    let (d, game_id, rival, hyperstructure, _) = pair_with_a_held_hyperstructure();
    let (fallen, coord) = realm_of(d, game_id, rival);
    assert_eq!(armies(d, fallen), 1);
    let army = *IStructureOperationsDispatcher { contract_address: d.games }.home_armies(fallen).at(0);
    let before = points(d, game_id, rival);
    open(d, fallen);
    let captor = army_two_east_of(d, game_id, d.actor, 100, coord);
    take(d, d.actor, captor, fallen, RESTED_AT + HELD);
    assert_eq!(armies(d, fallen), 0);
    assert!(
        GameState { contract_address: d.games }.explorer(ExplorerKey { game_id, explorer_id: army }).is_none(),
        "the army of a player who is out leaves the map",
    );
    assert!(owner(d, hyperstructure) == 0.try_into().unwrap(), "what a player who is out held is free");
    assert_eq!(points(d, game_id, rival) - before, HELD.into() * POINT);
}

#[test]
fn a_freed_hyperstructure_pays_no_second_first_capture() {
    let (d, game_id, rival, hyperstructure, site) = pair_with_a_held_hyperstructure();
    let (fallen, coord) = realm_of(d, game_id, rival);
    open(d, fallen);
    let captor = army_two_east_of(d, game_id, d.actor, 100, coord);
    take(d, d.actor, captor, fallen, RESTED_AT + HELD);
    let before = points(d, game_id, d.actor);
    let home = ResourceKey { game_id, entity_id: 102 };
    found_realm(d, home, d.actor, crate::geometry::neighbor_at_distance(site, WEST, 2));
    let next = super::fixture::raise_at(d, d.actor, home, EAST, RESTED_AT + HELD);
    take(d, d.actor, next, hyperstructure, RESTED_AT + 2 * HELD);
    assert_eq!(points(d, game_id, d.actor), before);
}

#[test]
fn a_captured_realm_that_is_not_the_last_gives_its_army_to_the_captor() {
    let (d, game_id, rival) = seated_pair();
    let (kept, _) = realm_of(d, game_id, d.actor);
    let (fallen, coord) = realm_of(d, game_id, rival);
    snforge_std::interact_with_state(d.games, || crate::logic::structures::StructureState::transfer_owner(kept, rival));
    open(d, fallen);
    let captor = army_two_east_of(d, game_id, d.actor, 100, coord);
    take(d, d.actor, captor, fallen, RESTED_AT);
    assert_eq!(armies(d, fallen), 1);
}
