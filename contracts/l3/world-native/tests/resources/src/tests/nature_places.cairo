use core::dict::Felt252Dict;
use snforge_std::fs::{FileTrait, read_txt};
use world_test_support::tests::building_commands::*;
use crate::balance::structures::{BOARD, NATURE_GAINS};
use crate::logic::construction::building_output::{Board, CASTLE_PLOT, Plot, output};
use crate::research::{ARMORY, BARRACKS, FARM, POND, RANGE, SCOUTS_LODGE, TAVERN, WORKSHOP};
use crate::resources::{LABOR, WHEAT};
use super::play_fixture::FIXTURE_START;

const NOW: u64 = FIXTURE_START + 40;
const PLOTS: u8 = 18;

fn path(plot: u8) -> Span<u8> {
    let direction = plot % 6;
    if plot < 6 {
        array![direction].span()
    } else if plot < 12 {
        array![direction, direction].span()
    } else {
        array![direction, (direction + 1) % 6].span()
    }
}

pub fn coord_of(path: Span<u8>) -> Coord {
    let mut coord = CASTLE_PLOT;
    for direction in path {
        coord = crate::geometry::neighbor(coord, *direction);
    }
    coord
}

pub fn build(d: super::Deployment, home: ResourceKey, category: u8, directions: Span<u8>, at: u64) {
    super::resource_commands::stock(d, home, LABOR, 100000000 * crate::rules::RESOURCE_PRECISION);
    super::resource_commands::assert_executes(
        d,
        home.game_id,
        Command::CreateBuilding(
            CreateBuilding { structure_id: home.entity_id, directions, category, use_simple: true, facing: 0 },
        ),
        at,
    );
}

pub fn demolish(d: super::Deployment, home: ResourceKey, coord: Coord, at: u64) {
    super::resource_commands::assert_executes(
        d, home.game_id, Command::DestroyBuilding(ChangeBuilding { structure_id: home.entity_id, coord }), at,
    );
}

pub fn base_of(category: u8) -> u64 {
    if category == WORKSHOP {
        BOARD.workshop_rate
    } else {
        crate::logic::resources::rule(crate::buildings::produced_resource(category)).realm_rate
    }
}

fn gain_bps(place: u8, category: u8) -> u64 {
    for row in NATURE_GAINS.span() {
        if *row.place == place && *row.building == category {
            return (*row.gain_bps).into();
        }
    }
    0
}

pub fn an_hour(rate: u64) -> u64 {
    (rate * 3600 + crate::rules::RESOURCE_PRECISION.try_into().unwrap() / 2)
        / crate::rules::RESOURCE_PRECISION.try_into().unwrap()
}

#[derive(Drop, Serde)]
struct OutputCase {
    category: u8,
    place: u8,
    level: u16,
    housed_bps: u16,
    count: u8,
    architecture_bps: u128,
    rate: u64,
}

#[test]
fn a_buildings_output_matches_the_shared_client_vectors() {
    let (d, home) = building_world();
    let base = IStructureOperationsDispatcher { contract_address: d.games }.structure(home).unwrap().base;
    let mut encoded = read_txt(@FileTrait::new("../fixtures/building-output.txt")).span();
    let cases: Array<OutputCase> = Serde::deserialize(ref encoded).unwrap();
    assert!(!cases.is_empty());
    assert!(encoded.is_empty());
    for case in cases {
        let mut plots = array![];
        for direction in 0_u8..case.count {
            plots.append(Plot { category: case.place, coord: crate::geometry::neighbor(CASTLE_PLOT, direction) });
        }
        let board = Board { plots: plots.span(), housed_bps: case.housed_bps, architecture_bps: case.architecture_bps };
        let plot = Plot { category: case.category, coord: CASTLE_PLOT };
        assert_eq!(output(base, plot, BOARD, case.level, board), case.rate);
    }
}

pub fn part(category: u8, bps: u64) -> u64 {
    base_of(category) * bps / 10000
}

#[test]
fn only_adjacent_matching_support_scales_with_architecture() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, POND, array![0_u8, 0, 0].span(), NOW);
    build(d, home, ARMORY, array![1_u8].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), base_of(FARM));
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), base_of(FARM) + part(FARM, 2000));
    super::resource_commands::assert_executes(
        d, home.game_id, research(home, crate::research::ARCHITECTURE_RESEARCH), NOW,
    );
    assert_eq!(rate(d, home, WHEAT), base_of(FARM) + part(FARM, 2500));
}

#[test]
fn each_castle_rank_opens_one_more_pasture() {
    let (d, home) = building_world();
    for level in 0_u8..4 {
        if level > 0 {
            level_up(d, home, NOW);
        }
        build(d, home, crate::research::PASTURE, array![level].span(), NOW);
        let mut refused = snforge_std::spy_events();
        assert!(!execute(d, build_toward(home, crate::research::PASTURE, level + 1), NOW));
        assert_eq!(super::play_fixture::rejection(ref refused, d.games).reason, "pasture limit reached");
    }
    demolish(d, home, coord_of(array![0_u8].span()), NOW);
    build(d, home, crate::research::PASTURE, array![4_u8].span(), NOW);
}

#[test]
fn a_research_level_adds_to_every_building_beside_what_its_places_give() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, FARM, array![3_u8].span(), NOW);
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    let base = base_of(FARM);
    assert_eq!(rate(d, home, WHEAT), 2 * base + part(FARM, 2000));
    super::resource_commands::assert_executes(d, home.game_id, research(home, crate::research::FIELDS_RESEARCH), NOW);
    assert_eq!(rate(d, home, WHEAT), 2 * (base + part(FARM, BOARD.output_step_bps.into())) + part(FARM, 2000));
}

#[test]
fn what_a_farm_made_before_a_place_changes_counts_at_the_old_rate() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    let start = balance(d, home, WHEAT);
    let pond = array![0_u8, 0].span();
    let base: u128 = base_of(FARM).into();
    let raised: u128 = base + part(FARM, 2000).into();
    build(d, home, POND, pond, NOW + 100);
    assert_eq!(balance(d, home, WHEAT), start + 100 * base);
    demolish(d, home, coord_of(pond), NOW + 300);
    assert_eq!(balance(d, home, WHEAT), start + 100 * base + 200 * raised);
    super::unlimited_production::settle(d, home, WHEAT, NOW + 350);
    assert_eq!(balance(d, home, WHEAT), start + 150 * base + 200 * raised);
}

#[test]
fn a_demolition_reads_the_board_whatever_layer_its_coordinate_names() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    demolish(d, home, Coord { alt: true, ..coord_of(array![0_u8, 0].span()) }, NOW);
    assert_eq!(rate(d, home, WHEAT), base_of(FARM));
    assert_terminal_rejection(
        d,
        Command::DestroyBuilding(
            ChangeBuilding { structure_id: home.entity_id, coord: Coord { alt: true, ..CASTLE_PLOT } },
        ),
        NOW,
    );
}

#[test]
fn the_running_rates_equal_the_sum_of_the_buildings_after_two_hundred_changes() {
    check_random_changes(1);
}

#[test]
fn the_running_rates_equal_the_sum_of_the_buildings_after_two_hundred_other_changes() {
    check_random_changes(2);
}

fn check_random_changes(seed: felt252) {
    let (d, home) = research_world();
    for direction in 0_u8..6 {
        for ring in 1_u32..5 {
            let mut directions = array![];
            for _ in 0..ring {
                directions.append(direction);
            }
            let coord = coord_of(directions.span());
            let standing = IStructureOperationsDispatcher { contract_address: d.games }
                .building(
                    BuildingKey {
                        game_id: home.game_id, structure_id: home.entity_id, inner_col: coord.x, inner_row: coord.y,
                    },
                );
            if standing.is_some() {
                demolish(d, home, coord, NOW);
            }
        }
    }
    let castle = rate(d, home, LABOR);
    let kinds = array![FARM, WORKSHOP, BARRACKS, RANGE, SCOUTS_LODGE, POND, ARMORY, TAVERN];
    let rows = array![
        crate::research::FIELDS_RESEARCH, crate::research::TOOLS_RESEARCH, crate::research::CONSCRIPTION_RESEARCH,
    ];
    let mut board: Felt252Dict<u8> = Default::default();
    for step in 0_u32..200 {
        let roll: u256 = core::poseidon::poseidon_hash_span(array![seed, step.into()].span()).into();
        let at = NOW + step.into() * 7;
        let pick = roll.low / 0x10000;
        if roll.low % 10 == 0 {
            let next = match rows.get((pick % 4).try_into().unwrap()) {
                Some(row) => research(home, *row.unbox()),
                None => doctrine(home, (roll.high % 3).try_into().unwrap() + 1),
            };
            super::resource_commands::stock(
                d, home, crate::resources::ESSENCE, 100000000 * crate::rules::RESOURCE_PRECISION,
            );
            super::resource_commands::assert_executes(d, home.game_id, next, at);
        } else {
            let plot: u8 = (pick % PLOTS.into()).try_into().unwrap();
            let slot = plot_key(coord_of(path(plot)));
            if board.get(slot) == 0 {
                let category = *kinds.at((roll.high % kinds.len().into()).try_into().unwrap());
                build(d, home, category, path(plot), at);
                board.insert(slot, category);
            } else {
                demolish(d, home, coord_of(path(plot)), at);
                board.insert(slot, 0);
            }
        }
        if step % 10 == 9 {
            assert_rates_are_the_sum(d, home, ref board, castle);
        }
    }
    for plot in 0..PLOTS {
        let coord = coord_of(path(plot));
        if board.get(plot_key(coord)) != 0 {
            demolish(d, home, coord, NOW + 1500);
        }
    }
    for resource_type in array![WHEAT, 26_u8, 29, 32] {
        assert_eq!(rate(d, home, resource_type), 0);
    }
    assert_eq!(rate(d, home, LABOR), castle);
}

fn plot_key(coord: Coord) -> felt252 {
    coord.x.into() * 100 + coord.y.into()
}

fn assert_rates_are_the_sum(d: super::Deployment, home: ResourceKey, ref board: Felt252Dict<u8>, castle: u64) {
    for (category, row) in array![
        (FARM, crate::research::FIELDS_RESEARCH), (WORKSHOP, crate::research::TOOLS_RESEARCH),
        (BARRACKS, crate::research::CONSCRIPTION_RESEARCH), (RANGE, crate::research::CONSCRIPTION_RESEARCH),
        (SCOUTS_LODGE, crate::research::CONSCRIPTION_RESEARCH),
    ] {
        let level: u64 = research_level(d, home, row).into();
        let mut sum = if category == WORKSHOP {
            castle
        } else {
            0
        };
        for plot in 0..PLOTS {
            let coord = coord_of(path(plot));
            if board.get(plot_key(coord)) == category {
                sum += base_of(category) + base_of(category) * level * BOARD.output_step_bps.into() / 10000;
                let mut gain = 0;
                for direction in 0_u8..6 {
                    let neighbor = crate::geometry::neighbor(coord, direction);
                    gain += gain_bps(board.get(plot_key(neighbor)), category);
                }
                sum += part(category, gain);
            }
        }
        sum += sum * doctrine_bps(d, home, category) / 10000;
        assert_eq!(rate(d, home, crate::buildings::produced_resource(category)), sum);
    }
}

fn doctrine_bps(d: super::Deployment, home: ResourceKey, category: u8) -> u64 {
    let kind = research_level(d, home, crate::research::DOCTRINE_KIND);
    let raised = if category == BARRACKS {
        crate::research::DOCTRINE_KNIGHTS
    } else if category == RANGE {
        crate::research::DOCTRINE_ARCHERS
    } else if category == SCOUTS_LODGE {
        crate::research::DOCTRINE_SCOUTS
    } else {
        return 0;
    };
    if kind != raised.into() {
        return 0;
    }
    let level: u64 = research_level(d, home, crate::research::DOCTRINE_RESEARCH).into();
    level * crate::balance::structures::DOCTRINE_STEP_BPS.into()
}
