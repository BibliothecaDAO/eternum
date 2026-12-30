pub use world_test_support::tests::troop_management::*;
use crate::discovery::Discovery;
use super::building_commands::{balance, rate};
use super::construction::place;
use super::exploration::{find_root, points, points_row, rows, site_at};
use super::fixture::{REALM_COORD, RESTED_AT, WOOD, blitz_army, blitz_army_of, raise_at, rival_realm_at, step_east};
use super::registrar::explore_with_root;
use super::unlimited_production::settle;

const FISH: u8 = 36;
const WEST: u8 = 3;
const WHEAT: u8 = 35;
const WHEAT_FARM: u8 = 37;
const KNIGHT_T3: u8 = 2;
const T3_CAP: u128 = 500;
const TWELVE_MINUTES: u64 = 720;

fn owner(d: super::Deployment, key: ResourceKey) -> starknet::ContractAddress {
    IStructureOperationsDispatcher { contract_address: d.games }.structure(key).unwrap().owner
}

pub fn attack(army: u64, site: ResourceKey) -> super::Command {
    super::Command::BattleGuard(crate::commands::Battle { attacker_id: army, defender_id: site.entity_id })
}

fn storm(d: super::Deployment, army: u64, site: ResourceKey, from: u64) {
    let mut at = from;
    for _ in 0..10_u8 {
        if owner(d, site) == d.actor {
            return;
        }
        at += 3600;
        super::resource_commands::assert_executes(d, site.game_id, attack(army, site), at);
    }
    panic!("the army did not take the site in ten attacks")
}

fn rejected(d: super::Deployment, command: super::Command, game_id: u32, at: u64) -> ByteArray {
    let mut spy = snforge_std::spy_events();
    assert!(!super::resource_commands::execute_in_game(d, game_id, command, at));
    super::play_fixture::rejection(ref spy, d.games).reason
}

#[test]
fn an_army_that_beats_a_mine_guard_takes_the_mine_and_scores_capture_points() {
    let (d, home, id) = blitz_army_of(KNIGHT_T3, T3_CAP);
    let fish = crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_explore_fish_cost.into() * T3_CAP;
    grant(d, home, FISH, fish);
    assert!(explore_with_root(d, home.game_id, id, find_root(home.game_id, Discovery::Mine, 0), RESTED_AT));
    let (mine, _) = site_at(d, home.game_id, step_east(REALM_COORD, 2));
    let mut spy = snforge_std::spy_events();
    storm(d, id, mine, RESTED_AT);
    let guard = snforge_std::interact_with_state(
        d.games,
        || crate::logic::guards::guard(GuardKey { game_id: mine.game_id, structure_id: mine.entity_id, slot: 0 }),
    );
    assert_eq!(guard.troops.count, 0);
    let earned = crate::balance::points::EXPLORE_POINTS + crate::balance::points::CAPTURE_POINTS;
    assert_eq!(points(d, home.game_id), earned);
    assert_eq!(rows(ref spy, d.games, 'BlitzPoints'), array![points_row(home.game_id, d.actor, earned)]);
}

#[test]
fn an_army_takes_a_rivals_unguarded_realm_without_scoring_points() {
    let (d, home, id) = blitz_army();
    let (rival, realm) = rival_realm_at(d, home, step_east(REALM_COORD, 2));
    assert_eq!(owner(d, realm), rival);
    let mut spy = snforge_std::spy_events();
    super::resource_commands::assert_executes(d, home.game_id, attack(id, realm), RESTED_AT);
    assert_eq!(owner(d, realm), d.actor);
    assert_eq!(points(d, home.game_id), 0);
    assert_eq!(rows(ref spy, d.games, 'BlitzPoints'), array![]);
}

#[test]
fn an_army_cannot_attack_a_structure_its_owner_holds() {
    let (d, home, id) = blitz_army();
    assert_eq!(rejected(d, attack(id, home), home.game_id, RESTED_AT), "actor owns defender");
}

pub fn explore_to(discovery: Discovery) -> (super::Deployment, ResourceKey, u64, ResourceKey) {
    let (d, home, id) = blitz_army_of(KNIGHT_T3, T3_CAP);
    let fish = crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_explore_fish_cost.into() * T3_CAP;
    grant(d, home, FISH, fish);
    assert!(explore_with_root(d, home.game_id, id, find_root(home.game_id, discovery, 0), RESTED_AT));
    let (site, _) = site_at(d, home.game_id, step_east(REALM_COORD, 2));
    (d, home, id, site)
}

fn own_balance(d: super::Deployment, key: ResourceKey, resource_type: u8) -> u128 {
    resource(d).resource_balance(ResourceSlot { game_id: key.game_id, entity_id: key.entity_id, resource_type })
}

pub fn leave_one_troop(d: super::Deployment, site: ResourceKey) {
    snforge_std::interact_with_state(
        d.games,
        || {
            let slot = GuardKey { game_id: site.game_id, structure_id: site.entity_id, slot: 0 };
            let mut last = crate::logic::guards::guard(slot);
            last.troops.count = RESOURCE_PRECISION;
            crate::logic::guards::GuardState::save(slot, last);
        },
    );
}

#[test]
fn a_taken_camp_gives_nothing_but_its_labor() {
    let (d, home, id, camp) = explore_to(Discovery::Camp);
    leave_one_troop(d, camp);
    let taken_at = RESTED_AT + TWELVE_MINUTES;
    settle(d, home, crate::resources::LABOR, taken_at);
    let wheat = balance(d, home, WHEAT);
    let labor = balance(d, home, crate::resources::LABOR);
    super::resource_commands::assert_executes(d, home.game_id, attack(id, camp), taken_at);
    assert_eq!(owner(d, camp), d.actor);
    assert_eq!(balance(d, home, WHEAT), wheat);
    assert_eq!(balance(d, home, crate::resources::LABOR), labor);
    assert_eq!(rate(d, home, crate::resources::LABOR), crate::balance::structures::CAMP_LABOR_RATE);
}

#[test]
fn a_rift_taken_twelve_minutes_after_it_was_found_pays_from_the_capture_alone() {
    let (d, home, id, rift) = explore_to(Discovery::Mine);
    leave_one_troop(d, rift);
    let taken_at = RESTED_AT + TWELVE_MINUTES;
    let essence = balance(d, home, crate::resources::ESSENCE);
    super::resource_commands::assert_executes(d, home.game_id, attack(id, rift), taken_at);
    assert_eq!(owner(d, rift), d.actor);
    assert_eq!(balance(d, home, crate::resources::ESSENCE), essence);
    settle(d, home, crate::resources::ESSENCE, taken_at + 60);
    assert_eq!(balance(d, home, crate::resources::ESSENCE) - essence, 600 * RESOURCE_PRECISION);
    assert_eq!(own_balance(d, rift, crate::resources::ESSENCE), 0);
}

#[test]
fn a_taken_mine_never_stops() {
    let (d, home, id, mine) = explore_to(Discovery::Mine);
    storm(d, id, mine, RESTED_AT);
    let kind = *crate::balance::resources::MINE_KINDS.span().at(0);
    let production = settle(d, home, crate::resources::ESSENCE, RESTED_AT + 100 * 86400);
    assert_eq!(production.production_rate, kind.production_rate);
    assert_eq!(production.output_amount_left, crate::resources::UNLIMITED_OUTPUT);
}

#[test]
fn a_taken_realm_moves_what_it_makes_and_leaves_its_owner_the_stock() {
    let (d, home, id) = blitz_army();
    let (rival, realm) = rival_realm_at(d, home, step_east(REALM_COORD, 2));
    let farm = crate::logic::resources::rule(WHEAT).realm_rate;
    grant(d, realm, crate::resources::LABOR, 100000 * RESOURCE_PRECISION);
    for coord in array![
        crate::troops::Coord { alt: false, x: 11, y: 10 }, crate::troops::Coord { alt: false, x: 9, y: 10 },
    ] {
        assert!(play_as(d, rival, home.game_id, place(realm, WHEAT_FARM, array![coord].span())));
    }
    grant(d, realm, WOOD, 70 * RESOURCE_PRECISION);
    let stock = super::resource_commands::store_of(d, realm);
    assert_eq!(rate(d, realm, WHEAT), 2 * farm);
    super::resource_commands::assert_executes(d, home.game_id, attack(id, realm), RESTED_AT);
    assert_eq!(rate(d, home, WHEAT), 2 * farm);
    assert_eq!(resource(d).resource_production(slot_of(stock, WHEAT)).production_rate, 0);
    assert_eq!(own_balance(d, stock, WOOD), 70 * RESOURCE_PRECISION);
    assert_eq!(balance(d, home, WOOD), 0);
}

#[test]
fn a_taken_camp_raises_no_army() {
    let (d, home, id, camp) = explore_to(Discovery::Camp);
    storm(d, id, camp, RESTED_AT);
    let knights = crate::troops::troop_resource(crate::troops::TroopType::Knight, 0);
    super::resource_commands::fund_troops(d, camp, knights, 100 * RESOURCE_PRECISION);
    IMapLogicDispatcher { contract_address: d.games }
        .reveal(crate::geometry::tile_key(home.game_id, step_east(REALM_COORD, 3)), super::fixture::GRASSLAND);
    let raise = super::Command::CreateExplorer(
        crate::commands::CreateExplorer {
            slot: 0, structure_id: camp.entity_id, category: 0, tier: 0, amount: 100 * RESOURCE_PRECISION, direction: 0,
        },
    );
    assert_eq!(rejected(d, raise, home.game_id, RESTED_AT + 86400), "army slot beyond allowance");
    assert_eq!(IStructureOperationsDispatcher { contract_address: d.games }.home_armies(camp).len(), 0);
}

#[test]
fn a_freed_camp_works_for_its_next_holder() {
    let (d, home, id, camp) = explore_to(Discovery::Camp);
    storm(d, id, camp, RESTED_AT);
    let later = RESTED_AT + 86400;
    let (rival, realm) = rival_realm_at(d, home, step_east(REALM_COORD, 4));
    let army = raise_at(d, rival, realm, WEST, later);
    snforge_std::interact_with_state(
        d.games,
        || {
            crate::logic::guards::GuardState::reset(camp);
            crate::logic::structures::StructureState::transfer_owner(camp, 0.try_into().unwrap());
        },
    );
    let action = super::play_fixture::TestAction { game_id: home.game_id, actor: rival, command: attack(army, camp) };
    assert!(super::play_fixture::play(d.games, action, 987654321, later + 3600));
    assert_eq!(owner(d, camp), rival);
    assert_eq!(rate(d, realm, crate::resources::LABOR), crate::balance::structures::CAMP_LABOR_RATE);
}

fn slot_of(key: ResourceKey, resource_type: u8) -> ResourceSlot {
    ResourceSlot { game_id: key.game_id, entity_id: key.entity_id, resource_type }
}

fn play_as(d: super::Deployment, actor: starknet::ContractAddress, game_id: u32, command: super::Command) -> bool {
    super::play_fixture::play(
        d.games, super::play_fixture::TestAction { game_id, actor, command }, 987654321, super::fixture::RAISED_AT,
    )
}
