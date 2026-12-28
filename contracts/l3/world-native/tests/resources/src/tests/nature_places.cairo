use core::dict::Felt252Dict;
use snforge_std::fs::{FileTrait, read_txt};
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::building_commands::*;
use crate::balance::structures::{BOARD, NATURE_GAINS, PLACE_LIKINGS, PLACE_NUMBERS};
use crate::logic::construction::building_output::{CASTLE_PLOT, PlacesAround, Plot, output, places_around, read_board};
use crate::research::{BARRACKS, FARM, GARDEN, PASTURE, POND, RANGE, SCOUTS_LODGE, TAVERN, WORKSHOP};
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
    level: u16,
    collection_bps: u16,
    around: Span<PlacesAround>,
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
        assert_eq!(output(base, case.category, BOARD, case.level, case.collection_bps, case.around), case.rate);
    }
}

#[derive(Drop, Serde)]
struct BoardPlot {
    category: u8,
    x: u32,
    y: u32,
    spot_bps: u16,
    fill_bps: u16,
    grown_bps: u16,
    rate: u64,
}

#[derive(Drop, Serde)]
struct BoardCase {
    level: u8,
    kinds: u8,
    plots: Span<BoardPlot>,
}

#[test]
fn a_whole_boards_likes_dislikes_castle_and_edge_match_the_shared_client_vectors() {
    let (d, home) = building_world();
    let base = IStructureOperationsDispatcher { contract_address: d.games }.structure(home).unwrap().base;
    let mut encoded = read_txt(@FileTrait::new("../fixtures/place-boards.txt")).span();
    let cases: Array<BoardCase> = Serde::deserialize(ref encoded).unwrap();
    assert!(!cases.is_empty());
    assert!(encoded.is_empty());
    for index in 0..cases.len() {
        let key = ResourceKey { entity_id: 1000000 + index.into(), ..home };
        snforge_std::interact_with_state(d.games, || check_board(key, base, cases.at(index)));
    }
}

fn check_board(home: ResourceKey, base: crate::structures::StructureBase, case: @BoardCase) {
    raise_plots(home, *case.plots);
    free_kinds(home, *case.kinds);
    let board = read_board(home, *case.level);
    assert_eq!(board.plots.len(), (*case.plots).len());
    for plot in *case.plots {
        let coord = Coord { alt: false, x: *plot.x, y: *plot.y };
        for place in board.places {
            if *place.coord == coord {
                assert_eq!(*place.spot_bps, *plot.spot_bps);
                assert_eq!(*place.grown_bps, *plot.grown_bps);
            }
        }
        if *plot.rate != 0 {
            let around = places_around(board.places, Plot { category: *plot.category, coord });
            assert_eq!(output(base, *plot.category, BOARD, 0, board.collection_bps, around), *plot.rate);
        }
    }
}

fn free_kinds(home: ResourceKey, kinds: u8) {
    let mut freed: u64 = 0;
    for kind in 1..=kinds {
        freed = freed | crate::pets::kind_bit(kind);
    }
    crate::state::write().buildings.pets_freed.write((home.game_id, home.entity_id), freed.into());
}

fn raise_plots(home: ResourceKey, plots: Span<BoardPlot>) {
    for plot in plots {
        crate::state::write()
            .buildings
            .buildings
            .write(
                (home.game_id, home.entity_id, *plot.x, *plot.y),
                crate::buildings::Building { category: *plot.category, paused: false, labor_paid: 0 },
            );
        crate::state::write()
            .buildings
            .pasture_fill
            .write((home.game_id, home.entity_id, *plot.x, *plot.y), *plot.fill_bps);
    }
}

pub fn part(category: u8, bps: u64) -> u64 {
    base_of(category) * bps / 10000
}

#[test]
fn a_pond_helps_a_farm_whole_beside_it_half_one_tile_further_and_a_second_pond_counts_half() {
    let (d, home) = research_world();
    let farm = array![0_u8].span();
    let beside = array![0_u8, 0].span();
    let second = array![0_u8, 5].span();
    let further = array![0_u8, 1, 1].span();
    let too_far = array![0_u8, 0, 0, 0].span();
    build(d, home, FARM, farm, NOW);
    let base = base_of(FARM);
    assert_eq!(an_hour(rate(d, home, WHEAT)), 240);
    build(d, home, POND, too_far, NOW);
    assert_eq!(rate(d, home, WHEAT), base);
    build(d, home, POND, further, NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 250));
    build(d, home, POND, beside, NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 625));
    build(d, home, POND, second, NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 900 + 450 + 62));
    demolish(d, home, coord_of(beside), NOW);
    demolish(d, home, coord_of(second), NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 250));
    demolish(d, home, coord_of(further), NOW);
    assert_eq!(rate(d, home, WHEAT), base);
}

#[test]
fn a_place_gains_by_each_neighbour_it_likes_loses_by_one_it_dislikes_and_never_falls_below_its_base() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    let base = base_of(FARM);
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 500));
    build(d, home, WORKSHOP, array![0_u8, 0, 0].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 500));
    build(d, home, POND, array![0_u8, 0, 0, 2].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), base + part(FARM, 700 + 175));
}

#[test]
fn a_pasture_likes_the_outer_wall_until_the_castle_grows_past_it() {
    let (d, home) = building_world();
    assert_eq!(pasture_spot(d, home, 2), 600);
    assert_eq!(pasture_spot(d, home, 3), 0);
}

fn pasture_spot(d: super::Deployment, home: ResourceKey, level: u8) -> u16 {
    snforge_std::interact_with_state(
        d.games,
        || {
            crate::state::write()
                .buildings
                .buildings
                .write(
                    (home.game_id, home.entity_id, 13, 10),
                    crate::buildings::Building { category: PASTURE, paused: false, labor_paid: 0 },
                );
            *crate::logic::construction::building_output::read_board(home, level).places.at(0).spot_bps
        },
    )
}

#[test]
fn each_place_helps_its_own_buildings_and_the_garden_helps_them_all() {
    let (d, home) = research_world();
    build(d, home, GARDEN, array![0_u8, 0].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), 0);
    build(d, home, FARM, array![0_u8].span(), NOW);
    let farm = base_of(FARM) + part(FARM, 1000);
    assert_eq!(rate(d, home, WHEAT), farm);
    assert_eq!(an_hour(farm), 264);
    let castle = rate(d, home, LABOR);
    build(d, home, WORKSHOP, array![1_u8].span(), NOW);
    build(d, home, TAVERN, array![0_u8, 1].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), farm);
    assert_eq!(rate(d, home, LABOR), castle + base_of(WORKSHOP) + part(WORKSHOP, 500) + part(WORKSHOP, 700));
}

#[test]
fn a_research_level_adds_to_every_building_beside_what_its_places_give() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, FARM, array![3_u8].span(), NOW);
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    let base = base_of(FARM);
    assert_eq!(rate(d, home, WHEAT), 2 * base + part(FARM, 500));
    super::resource_commands::assert_executes(d, home.game_id, research(home, crate::research::FIELDS_RESEARCH), NOW);
    assert_eq!(rate(d, home, WHEAT), 2 * (base + part(FARM, BOARD.output_step_bps.into())) + part(FARM, 500));
}

#[test]
fn what_a_farm_made_before_a_place_changes_counts_at_the_old_rate() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    let start = balance(d, home, WHEAT);
    let pond = array![0_u8, 0].span();
    let base: u128 = base_of(FARM).into();
    let raised: u128 = base + part(FARM, 500).into();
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
    let kinds = array![FARM, WORKSHOP, BARRACKS, RANGE, SCOUTS_LODGE, POND, GARDEN, PASTURE, TAVERN];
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
    let strengths = strengths_of(ref board);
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
                sum += gains_around(strengths, coord, category);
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

type Standing = (u8, Coord, u64);

fn strengths_of(ref board: Felt252Dict<u8>) -> Span<Standing> {
    let mut standing = array![];
    for plot in 0..PLOTS {
        let coord = coord_of(path(plot));
        let place = board.get(plot_key(coord));
        if place == POND || place == GARDEN || place == PASTURE || place == TAVERN {
            let extra_tiles = if place == GARDEN {
                0
            } else {
                tiles_joined(ref board, coord, place) - 1
            };
            standing
                .append(
                    (place, coord, spot_at(ref board, coord, place) + extra_tiles * PLACE_NUMBERS.joined_bps.into()),
                );
        }
    }
    standing.span()
}

fn tiles_joined(ref board: Felt252Dict<u8>, coord: Coord, place: u8) -> u64 {
    let mut joined = array![coord];
    let mut known: Felt252Dict<bool> = Default::default();
    known.insert(plot_key(coord), true);
    let mut index = 0;
    while index < joined.len() {
        for direction in 0_u8..6 {
            let beside = crate::geometry::neighbor(*joined.at(index), direction);
            if board.get(plot_key(beside)) == place && !known.get(plot_key(beside)) {
                known.insert(plot_key(beside), true);
                joined.append(beside);
            }
        }
        index += 1;
    }
    joined.len().into()
}

fn strongest(
    strengths: Span<Standing>, place: u8, coord: Coord, tiles: u128, ref taken: Felt252Dict<bool>,
) -> Option<u64> {
    let mut best: Option<(u64, felt252)> = None;
    for (kind, at, strength) in strengths {
        let slot = plot_key(*at);
        if *kind != place || taken.get(slot) || crate::geometry::distance(*at, coord) != tiles {
            continue;
        }
        let stronger = match best {
            Some((held, _)) => *strength > held,
            None => true,
        };
        if stronger {
            best = Some((*strength, slot));
        }
    }
    let (strength, slot) = best?;
    taken.insert(slot, true);
    Some(strength)
}

fn gains_around(strengths: Span<Standing>, coord: Coord, category: u8) -> u64 {
    let mut gains = 0;
    for place in array![POND, GARDEN, PASTURE, TAVERN] {
        let gain = gain_bps(place, category);
        if gain == 0 {
            continue;
        }
        let mut taken: Felt252Dict<bool> = Default::default();
        let mut sum = 0;
        let mut copy: u64 = 10000;
        for tiles in 1_u128..3 {
            while let Some(strength) = strongest(strengths, place, coord, tiles, ref taken) {
                let weight = if tiles == 1 {
                    copy
                } else {
                    copy * PLACE_NUMBERS.far_bps.into() / 10000
                };
                sum += (gain + strength) * weight / 10000;
                copy = copy * PLACE_NUMBERS.copy_bps.into() / 10000;
            }
        }
        gains += base_of(category) * sum / 10000;
    }
    gains
}

fn spot_at(ref board: Felt252Dict<u8>, coord: Coord, place: u8) -> u64 {
    let (mut up, mut down) = (0, 0);
    for row in PLACE_LIKINGS.span() {
        if *row.place != place {
            continue;
        }
        for direction in 0_u8..6 {
            let beside = crate::geometry::neighbor(coord, direction);
            let stands = if beside == CASTLE_PLOT {
                crate::research::CASTLE_NEIGHBOUR
            } else {
                board.get(plot_key(beside))
            };
            if stands == *row.neighbour {
                if *row.liked {
                    up += (*row.step_bps).into();
                } else {
                    down += (*row.step_bps).into();
                }
            }
        }
    }
    if up > down {
        up - down
    } else {
        0
    }
}
