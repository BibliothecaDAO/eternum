use world_test_support::tests::building_commands::{build_labor_stores, building_world, level_up, store_limit};
use world_test_support::tests::frontier_economy::{base_store, drain, rate, settle, spend, store_exactly, stored};
use world_test_support::tests::resource_commands::{assert_terminal_rejection, execute, grant};
use crate::buildings::{ChangeBuilding, CreateBuilding};
use crate::commands::Command;
use crate::research::{BARRACKS, FARM, LABOR_STORE, PASTURE, RANGE, SCOUTS_LODGE, TROOP_STORE, WHEAT_STORE};
use crate::resources::{LABOR, ResourceKey, TROOP_STORE_KINDS, WHEAT};
use crate::rules::RESOURCE_PRECISION;
use crate::troops::Coord;
use super::play_fixture::FIXTURE_START;

const KNIGHTS: u8 = 26;
const ARCHERS: u8 = 29;
const SCOUTS: u8 = 32;
const BUILT: u64 = FIXTURE_START + 40;
const DAY: u64 = 86400;

fn castle(level: u8) -> (super::Deployment, ResourceKey) {
    let (d, home) = building_world();
    for _ in 0..level {
        level_up(d, home, FIXTURE_START);
    }
    (d, home)
}

fn price(category: u8, copies: u128) -> u128 {
    let building = *crate::balance::structures::BUILDINGS.span().at(category.into() - 1);
    let first = *crate::balance::structures::BUILDING_COSTS.span().at(building.first_cost);
    assert_eq!(first.resource_type, LABOR);
    first.amount * (1 + copies * copies)
}

fn build(d: super::Deployment, home: ResourceKey, category: u8, direction: u8, at: u64) {
    settle(d, home, LABOR, at);
    grant(d, home, LABOR, base_store(3));
    assert!(execute(d, create(home, category, direction), at));
}

fn create(home: ResourceKey, category: u8, direction: u8) -> Command {
    Command::CreateBuilding(
        CreateBuilding {
            structure_id: home.entity_id, directions: array![direction].span(), category, use_simple: true,
            facing: 0,
        },
    )
}

fn demolish(d: super::Deployment, home: ResourceKey, direction: u8, at: u64) {
    let coord = crate::geometry::neighbor(Coord { alt: false, x: 10, y: 10 }, direction);
    assert!(execute(d, Command::DestroyBuilding(ChangeBuilding { structure_id: home.entity_id, coord }), at));
}

fn hold_troops(d: super::Deployment, home: ResourceKey, held: [u128; 3]) {
    let held = held.span();
    let kinds = TROOP_STORE_KINDS.span();
    for index in 0..kinds.len() {
        store_exactly(d, home, *kinds.at(index), *held.at(index));
    }
}

fn troops(d: super::Deployment, home: ResourceKey) -> [u128; 3] {
    [stored(d, home, KNIGHTS), stored(d, home, ARCHERS), stored(d, home, SCOUTS)]
}

#[test]
fn every_castle_holds_one_base_store_of_wheat_of_labor_and_of_its_troops_together() {
    let (d, home) = building_world();
    for level in 0_u8..4 {
        let limit = base_store(level);
        for resource_type in array![WHEAT, LABOR] {
            store_exactly(d, home, resource_type, 0);
            grant(d, home, resource_type, 2 * limit);
            assert_eq!(stored(d, home, resource_type), limit);
        }
        hold_troops(d, home, [0, 0, 0]);
        for kind in TROOP_STORE_KINDS.span() {
            grant(d, home, *kind, limit / 2);
        }
        assert_eq!(troops(d, home), [limit / 2, limit / 2, 0]);
        if level < 3 {
            snforge_std::interact_with_state(
                d.games,
                || {
                    let base = crate::logic::structures::structure(home).unwrap().base;
                    crate::logic::structures::StructureState::upgrade(
                        home, base, crate::balance::rules::TROOP_LIMIT_CONFIG,
                    );
                },
            );
        }
    }
}

#[test]
fn a_kingdom_with_three_quarters_of_its_troop_store_in_knights_takes_the_last_quarter_in_archers() {
    let (d, home) = castle(2);
    let limit = base_store(2);
    hold_troops(d, home, [limit * 3 / 4, 0, 0]);
    grant(d, home, ARCHERS, limit);
    assert_eq!(troops(d, home), [limit * 3 / 4, limit / 4, 0]);
    grant(d, home, SCOUTS, RESOURCE_PRECISION);
    assert_eq!(troops(d, home), [limit * 3 / 4, limit / 4, 0]);
}

#[test]
fn equal_knights_and_archers_split_the_last_room_whichever_settles_first() {
    let room = 6000 * RESOURCE_PRECISION;
    for first in array![KNIGHTS, ARCHERS] {
        let (d, home) = castle(1);
        for (category, direction) in array![(BARRACKS, 0_u8), (BARRACKS, 1), (RANGE, 2), (RANGE, 3)] {
            build(d, home, category, direction, BUILT);
        }
        assert_eq!(rate(d, home, KNIGHTS), rate(d, home, ARCHERS));
        assert!(2 * DAY.into() * rate(d, home, KNIGHTS) > room);
        let held = base_store(1) - room;
        hold_troops(d, home, [held, 0, 0]);
        assert!(
            execute(
                d,
                Command::SetEntityName(crate::names::SetEntityName { entity_id: home.entity_id, name: 'a day later' }),
                BUILT + DAY,
            ),
        );
        settle(d, home, first, BUILT + DAY);
        assert_eq!(troops(d, home), [held + room / 2, room / 2, 0]);
        settle(d, home, if first == KNIGHTS {
            ARCHERS
        } else {
            KNIGHTS
        }, BUILT + DAY);
        assert_eq!(troops(d, home), [held + room / 2, room / 2, 0]);
    }
}

#[test]
fn three_kinds_at_different_rates_share_the_room_by_what_each_made() {
    for first in TROOP_STORE_KINDS.span() {
        let (d, home) = castle(1);
        for (category, direction) in array![
            (BARRACKS, 0_u8), (BARRACKS, 1), (BARRACKS, 2), (RANGE, 3), (RANGE, 4), (SCOUTS_LODGE, 5),
        ] {
            build(d, home, category, direction, BUILT);
        }
        let one = rate(d, home, SCOUTS);
        assert_eq!((rate(d, home, KNIGHTS), rate(d, home, ARCHERS)), (3 * one, 2 * one));
        let room = 60 * one;
        let held = base_store(1) - room;
        hold_troops(d, home, [0, held, 0]);
        settle(d, home, *first, BUILT + 5);
        assert_eq!(troops(d, home), [15 * one, held + 10 * one, 5 * one]);
        settle(d, home, *first, BUILT + 105);
        assert_eq!(troops(d, home), [30 * one, held + 20 * one, 10 * one]);
    }
}

#[test]
fn a_spend_opens_room_only_from_that_second() {
    let (d, home) = castle(1);
    build(d, home, BARRACKS, 0, BUILT);
    let knights = rate(d, home, KNIGHTS);
    let half = base_store(1) / 2;
    hold_troops(d, home, [half, half, 0]);
    let spent = 1000 * RESOURCE_PRECISION;
    spend(d, home, ARCHERS, spent, BUILT + 3600);
    settle(d, home, KNIGHTS, BUILT + 3600);
    assert_eq!(troops(d, home), [half, half - spent, 0]);
    settle(d, home, KNIGHTS, BUILT + 3610);
    assert_eq!(troops(d, home), [half + 10 * knights, half - spent, 0]);
}

#[test]
fn each_store_building_raises_its_own_store_by_half_the_base() {
    let (d, home) = castle(3);
    let base = base_store(3);
    let labor = store_limit(d, home, LABOR);
    assert_eq!((store_limit(d, home, WHEAT), store_limit(d, home, KNIGHTS)), (base, base));
    build(d, home, LABOR_STORE, 0, BUILT);
    assert_eq!(store_limit(d, home, LABOR), labor + base / 2);
    assert_eq!((store_limit(d, home, WHEAT), store_limit(d, home, KNIGHTS)), (base, base));
    build(d, home, WHEAT_STORE, 1, BUILT);
    build(d, home, TROOP_STORE, 2, BUILT);
    assert_eq!(store_limit(d, home, LABOR), labor + base / 2);
    grant(d, home, WHEAT, 2 * base);
    assert_eq!(stored(d, home, WHEAT), base + base / 2);
    hold_troops(d, home, [0, 0, 0]);
    for kind in TROOP_STORE_KINDS.span() {
        grant(d, home, *kind, base * 5 / 8);
    }
    assert_eq!(troops(d, home), [base * 5 / 8, base * 5 / 8, base / 4]);
}

#[test]
fn a_kingdom_with_one_labor_store_holds_half_again_its_base_in_labor_alone() {
    let (d, home) = castle(2);
    let base = base_store(2);
    grant(d, home, LABOR, 2 * base);
    grant(d, home, WHEAT, 2 * base);
    assert_eq!((stored(d, home, LABOR), stored(d, home, WHEAT)), (base + base / 2, base));
    build(d, home, WHEAT_STORE, 0, BUILT);
    grant(d, home, LABOR, 2 * base);
    assert_eq!(stored(d, home, LABOR), base + base / 2);
}

#[test]
fn what_was_made_before_a_store_is_built_or_demolished_keeps_to_the_old_limit() {
    let (d, home) = castle(3);
    let base = base_store(3);
    for (category, direction) in array![(FARM, 0_u8), (BARRACKS, 1), (RANGE, 2)] {
        build(d, home, category, direction, BUILT);
    }
    let one = rate(d, home, KNIGHTS);
    assert_eq!((rate(d, home, WHEAT) != 0, rate(d, home, ARCHERS)), (true, one));
    let wheat = rate(d, home, WHEAT);
    store_exactly(d, home, WHEAT, base - 15 * wheat);
    hold_troops(d, home, [base - 20 * one, 0, 0]);
    build(d, home, WHEAT_STORE, 3, BUILT + 100);
    build(d, home, TROOP_STORE, 4, BUILT + 100);
    assert_eq!(stored(d, home, WHEAT), base);
    assert_eq!(troops(d, home), [base - 10 * one, 10 * one, 0]);
    settle(d, home, WHEAT, BUILT + 110);
    settle(d, home, KNIGHTS, BUILT + 110);
    assert_eq!(stored(d, home, WHEAT), base + 10 * wheat);
    assert_eq!(troops(d, home), [base, 20 * one, 0]);

    let raised = base + base / 2;
    settle(d, home, WHEAT, BUILT + 200);
    settle(d, home, KNIGHTS, BUILT + 200);
    store_exactly(d, home, WHEAT, raised - 15 * wheat);
    hold_troops(d, home, [raised - 20 * one, 0, 0]);
    demolish(d, home, 3, BUILT + 300);
    demolish(d, home, 4, BUILT + 300);
    assert_eq!((store_limit(d, home, WHEAT), store_limit(d, home, KNIGHTS)), (base, base));
    assert_eq!(stored(d, home, WHEAT), raised);
    assert_eq!(troops(d, home), [raised - 10 * one, 10 * one, 0]);
    settle(d, home, WHEAT, BUILT + 400);
    settle(d, home, ARCHERS, BUILT + 400);
    assert_eq!(stored(d, home, WHEAT), raised);
    assert_eq!(troops(d, home), [raised - 10 * one, 10 * one, 0]);
}

#[test]
fn a_castle_past_city_pays_the_next_level_only_with_labor_stores() {
    for level in 1_u8..3 {
        let (d, home) = castle(level);
        let upgrade = Command::LevelUp(home.entity_id);
        let next = (*crate::logic::upgrades::recipe(level + 1).costs.at(0)).amount;
        assert!(store_limit(d, home, LABOR) < next);
        grant(d, home, LABOR, next);
        assert_terminal_rejection(d, upgrade, FIXTURE_START);
        build_labor_stores(d, home, FIXTURE_START);
        assert_eq!(store_limit(d, home, LABOR), base_store(level) * if level == 1 {
            3
        } else {
            5
        } / 2);
        grant(d, home, LABOR, next);
        assert!(execute(d, upgrade, FIXTURE_START));
    }
}

#[test]
fn an_empire_with_three_labor_stores_pays_the_fifth_copy_of_an_empire_building() {
    let (d, home) = castle(3);
    assert_eq!(store_limit(d, home, LABOR), base_store(3) * 5 / 2);
    for direction in 0_u8..4 {
        drain(d, home, LABOR, BUILT);
        grant(d, home, LABOR, price(PASTURE, direction.into()));
        assert!(execute(d, create(home, PASTURE, direction), BUILT));
        assert_eq!(stored(d, home, LABOR), 0);
    }
    let fifth = price(PASTURE, 4);
    assert!(fifth > base_store(3));
    grant(d, home, LABOR, base_store(3));
    assert_terminal_rejection(d, create(home, PASTURE, 4), BUILT);
    grant(d, home, LABOR, fifth - base_store(3));
    assert!(execute(d, create(home, PASTURE, 4), BUILT));
    assert_eq!(stored(d, home, LABOR), 0);
}
