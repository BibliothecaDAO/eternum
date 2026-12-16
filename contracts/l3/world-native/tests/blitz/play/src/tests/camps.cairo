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

fn realms_held(d: super::Deployment, game_id: u32) -> u32 {
    snforge_std::interact_with_state(d.games, || crate::logic::blitz::settling::realms_held(game_id, d.actor))
}

#[test]
fn a_held_camp_settles_as_a_realm_with_the_start_of_a_realm() {
    let (d, home, camp) = held_camp();
    grant(d, home, crate::resources::LABOR, crate::balance::map::SETTLE_LABOR);
    let labor = balance(d, home, crate::resources::LABOR);
    let wheat = balance(d, home, crate::resources::WHEAT);
    let castle_labor = rate(d, home, crate::resources::LABOR) - crate::balance::structures::CAMP_LABOR_RATE;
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
    assert_eq!(balance(d, home, crate::resources::WHEAT), wheat + realm_grant(crate::resources::WHEAT));
    assert_eq!(
        rate(d, home, crate::resources::LABOR),
        castle_labor + crate::logic::resources::rule(crate::resources::LABOR).realm_rate,
    );
    let guard = IGuardsDispatcher { contract_address: d.games }
        .guard(GuardKey { game_id: home.game_id, structure_id: camp.entity_id, slot: 0 });
    assert_eq!(
        guard.troops.count, crate::balance::rules::TROOP_LIMIT_CONFIG.starting_guard.into() * RESOURCE_PRECISION,
    );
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
