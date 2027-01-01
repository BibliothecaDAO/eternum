use world_test_support::tests::building_commands::{build_stables, building_world, level_up, store_limit};
use world_test_support::tests::frontier_economy::{base_store, rate, settle, spend, store_exactly, stored};
use world_test_support::tests::resource_commands::{assert_terminal_rejection, execute, grant};
use crate::buildings::{ChangeBuilding, CreateBuilding};
use crate::commands::Command;
use crate::research::{BARRACKS, DONKEY_STABLE, FARM, RANGE, SCOUTS_LODGE};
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

fn build(d: super::Deployment, home: ResourceKey, category: u8, direction: u8, at: u64) {
    settle(d, home, LABOR, at);
    grant(d, home, LABOR, base_store(3));
    assert!(execute(d, create(home, category, direction), at));
}

fn create(home: ResourceKey, category: u8, direction: u8) -> Command {
    Command::CreateBuilding(
        CreateBuilding {
            structure_id: home.entity_id, directions: array![direction].span(), category, use_simple: true, facing: 0,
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
fn stables_raise_both_goods_and_training_buildings_need_research() {
    let (d, home) = castle(3);
    let base = base_store(3);
    for kind in array![LABOR, WHEAT] {
        assert_eq!(store_limit(d, home, kind), base * 22 / 10);
    }
    build(d, home, BARRACKS, 0, BUILT);
    build(d, home, RANGE, 1, BUILT);
    build(d, home, SCOUTS_LODGE, 2, BUILT);
    assert_eq!(store_limit(d, home, KNIGHTS), base);
    grant(d, home, crate::resources::ESSENCE, base);
    for row in array![crate::research::PACK_LOAD_RESEARCH, crate::research::TROOP_CAPACITY_RESEARCH] {
        assert!(execute(d, world_test_support::tests::building_commands::research(home, row), BUILT));
    }
    assert_eq!(store_limit(d, home, LABOR), base * 25 / 10);
    assert_eq!(store_limit(d, home, WHEAT), base * 25 / 10);
    assert_eq!(store_limit(d, home, ARCHERS), base * 13 / 10);
    demolish(d, home, 1, BUILT);
    assert_eq!(store_limit(d, home, SCOUTS), base * 12 / 10);
}

#[test]
fn production_before_a_stable_is_built_or_demolished_keeps_the_old_limit() {
    let (d, home) = castle(1);
    let base = base_store(1);
    build(d, home, FARM, 0, BUILT);
    let wheat = rate(d, home, WHEAT);
    store_exactly(d, home, WHEAT, base - 15 * wheat);
    build(d, home, DONKEY_STABLE, 3, BUILT + 100);
    assert_eq!(stored(d, home, WHEAT), base);
    settle(d, home, WHEAT, BUILT + 110);
    assert_eq!(stored(d, home, WHEAT), base + 10 * wheat);
    let raised = base * 14 / 10;
    store_exactly(d, home, WHEAT, raised - 15 * wheat);
    demolish(d, home, 3, BUILT + 300);
    assert_eq!(store_limit(d, home, WHEAT), base);
    settle(d, home, WHEAT, BUILT + 400);
    assert_eq!(stored(d, home, WHEAT), raised);
}

#[test]
fn only_empire_needs_stables_to_hold_the_upgrade_price() {
    let (d, home) = castle(1);
    let upgrade = Command::LevelUp(home.entity_id);
    let citadel = (*crate::logic::upgrades::recipe(2).costs.at(0)).amount;
    assert_eq!(store_limit(d, home, LABOR), citadel);
    grant(d, home, LABOR, citadel);
    assert!(execute(d, upgrade, FIXTURE_START));
    let empire = (*crate::logic::upgrades::recipe(3).costs.at(0)).amount;
    assert!(store_limit(d, home, LABOR) < empire);
    grant(d, home, LABOR, empire);
    assert_terminal_rejection(d, upgrade, FIXTURE_START);
    build_stables(d, home, FIXTURE_START);
    assert_eq!(store_limit(d, home, LABOR), base_store(2) * 22 / 10);
    grant(d, home, LABOR, empire);
    assert!(execute(d, upgrade, FIXTURE_START));
}
