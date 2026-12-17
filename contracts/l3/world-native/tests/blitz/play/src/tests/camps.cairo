use starknet::storage::{StoragePathEntry, StoragePointerWriteAccess};
pub use world_test_support::tests::troop_management::*;
use crate::discovery::Discovery;
use super::building_commands::{balance, rate};
use super::capture::{attack, explore_to, leave_one_troop};
use super::fixture::RESTED_AT;

fn settle_camp(camp: ResourceKey) -> super::Command {
    super::Command::SettleCamp(crate::structures::SettleCamp { structure_id: camp.entity_id })
}

fn held_camp() -> (super::Deployment, ResourceKey, ResourceKey) {
    let (d, home, army, camp) = explore_to(Discovery::Camp);
    leave_one_troop(d, camp);
    super::resource_commands::assert_executes(d, home.game_id, attack(army, camp), RESTED_AT);
    (d, home, camp)
}

fn realm_grant(resource_type: u8) -> u128 {
    let mut amount = 0;
    for grant in crate::balance::settlement::REALM_GRANTS.span() {
        if *grant.resource_type == resource_type {
            amount = *grant.amount;
        }
    }
    amount
}

fn starting_troops() -> u8 {
    crate::troops::troop_resource(crate::balance::settlement::STARTING_TROOP, 0)
}

fn armies_of(d: super::Deployment, realm: ResourceKey) -> Span<u64> {
    IStructureOperationsDispatcher { contract_address: d.games }.home_armies(realm)
}

fn realms_held(d: super::Deployment, game_id: u32) -> u32 {
    snforge_std::interact_with_state(d.games, || crate::logic::blitz::settling::realms_held(game_id, d.actor))
}

#[test]
fn a_held_camp_settles_as_a_realm_with_the_start_of_a_realm() {
    let (d, home, camp) = held_camp();
    grant(d, home, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    let labor = balance(d, home, crate::resources::LABOR);
    let castle_labor = rate(d, home, crate::resources::LABOR) - crate::balance::structures::CAMP_LABOR_RATE;
    let paladins = balance(d, home, starting_troops());
    super::resource_commands::assert_executes(d, home.game_id, settle_camp(camp), RESTED_AT);
    let realm = IStructureOperationsDispatcher { contract_address: d.games }.structure(camp).unwrap();
    assert_eq!(realm.base.category, crate::taxonomy::REALM_CATEGORY);
    assert!(realm.owner == d.actor);
    let coord = snforge_std::interact_with_state(d.games, || crate::structures::structure_coord(camp));
    let tile = crate::geometry::tile_key(home.game_id, coord);
    assert_eq!(
        IMapLogicDispatcher { contract_address: d.games }.occupancy(tile).unwrap().category,
        crate::taxonomy::REALM_REGULAR_LEVEL_1_OCCUPIER,
    );
    assert_eq!(
        balance(d, home, crate::resources::LABOR),
        labor - crate::balance::map::SETTLE_LABOR + realm_grant(crate::resources::LABOR),
    );
    assert_eq!(
        rate(d, home, crate::resources::LABOR),
        castle_labor + crate::logic::resources::rule(crate::resources::LABOR).realm_rate,
    );
    let guard = IGuardsDispatcher { contract_address: d.games }
        .guard(GuardKey { game_id: home.game_id, structure_id: camp.entity_id, slot: 0 });
    assert_eq!(
        guard.troops.count, crate::balance::rules::TROOP_LIMIT_CONFIG.starting_guard.into() * RESOURCE_PRECISION,
    );
    let armies = armies_of(d, camp);
    assert_eq!(armies.len(), 1);
    let army = GameState { contract_address: d.games }
        .explorer(ExplorerKey { game_id: home.game_id, explorer_id: *armies.at(0) })
        .unwrap();
    assert!(army.troops.category == crate::balance::settlement::STARTING_TROOP);
    assert_eq!(army.troops.count, crate::balance::settlement::STARTING_ARMY);
    assert_eq!(
        balance(d, home, starting_troops()),
        paladins + realm_grant(starting_troops()) - crate::balance::settlement::STARTING_ARMY,
    );
}

#[test]
fn a_camp_surrounded_by_armies_settles_and_its_starting_troops_stay_in_the_stock() {
    let (d, home, camp) = held_camp();
    grant(d, home, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    let coord = snforge_std::interact_with_state(d.games, || crate::structures::structure_coord(camp));
    for direction in 0_u8..6 {
        let beside = crate::geometry::tile_key(home.game_id, crate::geometry::neighbor(coord, direction));
        snforge_std::interact_with_state(
            d.games,
            || if crate::logic::map::occupancy(beside).is_none() {
                crate::logic::map::MapState::occupy(
                    beside, 900 + direction.into(), crate::taxonomy::EXPLORER_KNIGHT_T1_OCCUPIER, false,
                );
            },
        );
    }
    let paladins = balance(d, home, starting_troops());
    let wheat = balance(d, home, crate::resources::WHEAT);
    super::resource_commands::assert_executes(d, home.game_id, settle_camp(camp), RESTED_AT);
    assert_eq!(armies_of(d, camp).len(), 0);
    assert_eq!(balance(d, home, crate::resources::WHEAT), wheat + realm_grant(crate::resources::WHEAT));
    assert_eq!(balance(d, home, starting_troops()), paladins + realm_grant(starting_troops()));
}

fn fixed_camp_taken(d: super::Deployment, game_id: u32, index: u32, realm_id: u64) -> ResourceKey {
    let coord = super::fixture::place(d, game_id, *crate::balance::map::CAMP_PLACES.span().at(index));
    let site = snforge_std::interact_with_state(
        d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)),
    )
        .unwrap();
    let camp = ResourceKey { game_id, entity_id: site.entity_id };
    snforge_std::interact_with_state(d.games, || crate::logic::guards::GuardState::reset(camp));
    let army = super::hyperstructures::army_beside(
        d, game_id, d.actor, realm_id, super::hyperstructures::west_of(coord, 2), super::fixture::EAST,
    );
    super::resource_commands::assert_executes(d, game_id, attack(army, camp), RESTED_AT);
    camp
}

#[test]
fn a_settled_camp_counts_as_a_realm_and_the_next_one_costs_labor_for_each() {
    let (d, game_id, _) = super::fixture::seated_pair();
    let first = fixed_camp_taken(d, game_id, 0, 100);
    let second = fixed_camp_taken(d, game_id, 1, 101);
    let stock = ResourceKey { game_id, entity_id: 100 };
    assert_eq!(realms_held(d, game_id), 1);
    grant(d, stock, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    super::resource_commands::assert_executes(d, game_id, settle_camp(first), RESTED_AT);
    assert_eq!(realms_held(d, game_id), 2);
    grant(d, stock, crate::resources::LABOR, 2 * crate::balance::map::SETTLE_LABOR);
    let labor = balance(d, stock, crate::resources::LABOR);
    super::resource_commands::assert_executes(d, game_id, settle_camp(second), RESTED_AT);
    assert_eq!(
        balance(d, stock, crate::resources::LABOR),
        labor - 2 * crate::balance::map::SETTLE_LABOR + realm_grant(crate::resources::LABOR),
    );
    assert_eq!(realms_held(d, game_id), 3);
}

#[test]
fn only_the_holder_of_a_camp_settles_it() {
    let (d, home, _, camp) = explore_to(Discovery::Camp);
    grant(d, home, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    let mut spy = snforge_std::spy_events();
    assert!(!super::resource_commands::execute_in_game(d, home.game_id, settle_camp(camp), RESTED_AT));
    assert_eq!(super::play_fixture::rejection(ref spy, d.games).reason, "this is not your camp");
}

fn holder(d: super::Deployment, key: ResourceKey) -> starknet::ContractAddress {
    IStructureOperationsDispatcher { contract_address: d.games }.structure(key).unwrap().owner
}

#[test]
fn a_realm_falls_to_a_player_whose_settled_camp_raised_its_army() {
    let (d, game_id, rival) = super::fixture::seated_pair();
    let camp = fixed_camp_taken(d, game_id, 0, 100);
    grant(d, ResourceKey { game_id, entity_id: 100 }, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    super::resource_commands::assert_executes(d, game_id, settle_camp(camp), RESTED_AT);
    assert_eq!(armies_of(d, camp).len(), 1);
    let seat = if holder(d, ResourceKey { game_id, entity_id: 1 }) == rival {
        0_u32
    } else {
        1
    };
    let fallen = ResourceKey { game_id, entity_id: seat.into() + 1 };
    let coord = super::fixture::place(d, game_id, *crate::balance::map::REALM_PLACES.span().at(seat).place);
    snforge_std::interact_with_state(d.games, || crate::logic::guards::GuardState::reset(fallen));
    let home = ResourceKey { game_id, entity_id: 102 };
    super::fixture::found_realm(d, home, d.actor, super::fixture::step_east(coord, 2));
    let army = super::fixture::raise(d, d.actor, home, TroopType::Knight, 0, 100, 3);
    super::resource_commands::assert_executes(d, game_id, attack(army, fallen), RESTED_AT);
    assert!(holder(d, fallen) == d.actor);
}

fn edge_on(d: super::Deployment, game_id: u32, camp: crate::troops::Coord) {
    let edge: u128 = crate::balance::map::EDGE_STEPS.into();
    let mut middle = camp.y - 3 * crate::balance::map::EDGE_STEPS.into();
    let away = |at: u32| crate::geometry::distance(crate::troops::Coord { alt: false, x: at, y: at }, camp);
    while away(middle) != edge && away(middle) != edge + 1 {
        middle += 1;
    }
    let offset = crate::settlement_grid::map_center(0).x - middle;
    snforge_std::interact_with_state(
        d.games, || crate::state::write().games.overrides.entry(game_id).map_center_offset.write(offset),
    );
}

fn revealed(d: super::Deployment, game_id: u32, coord: crate::troops::Coord) -> bool {
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::map::tile(crate::geometry::tile_key(game_id, coord))
            .map(|tile| tile.data / crate::map::BIOME_SCALE % crate::map::BYTE_RANGE)
            .unwrap_or(0) != 0,
    )
}

#[test]
fn a_camp_on_the_edge_settles_with_its_army_and_its_light_inside_the_map() {
    let (d, home, camp) = held_camp();
    grant(d, home, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    let coord = snforge_std::interact_with_state(d.games, || crate::structures::structure_coord(camp));
    edge_on(d, home.game_id, coord);
    let inside = |
        at: crate::troops::Coord,
    | snforge_std::interact_with_state(d.games, || crate::logic::blitz::map::inside(home.game_id, at));
    let mut outside = 0_u32;
    for direction in 0_u8..6 {
        let beside = crate::geometry::neighbor(coord, direction);
        if !inside(beside) {
            outside += 1;
            assert!(!revealed(d, home.game_id, beside));
        }
    }
    assert!(outside > 0);
    super::resource_commands::assert_executes(d, home.game_id, settle_camp(camp), RESTED_AT);
    for direction in 0_u8..6 {
        let beside = crate::geometry::neighbor(coord, direction);
        assert!(inside(beside) == revealed(d, home.game_id, beside));
    }
    let armies = armies_of(d, camp);
    assert_eq!(armies.len(), 1);
    let army = GameState { contract_address: d.games }
        .explorer(ExplorerKey { game_id: home.game_id, explorer_id: *armies.at(0) })
        .unwrap();
    assert!(inside(army.coord));
}
