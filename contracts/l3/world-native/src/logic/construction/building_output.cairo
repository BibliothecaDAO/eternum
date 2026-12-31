use crate::buildings::BoardRules;
use crate::geometry::{distance, neighbor_at_distance};
use crate::logic::buildings::{building, building_key};
use crate::resources::ResourceKey;
use crate::structures::StructureBase;
use crate::troops::Coord;

const WHOLE_BPS: u128 = 10000;
pub const CASTLE_PLOT: Coord = Coord { alt: false, x: 10, y: 10 };

#[derive(Copy, Drop)]
pub struct Plot {
    pub category: u8,
    pub coord: Coord,
}

#[derive(Copy, Drop)]
pub struct Board {
    pub plots: Span<Plot>,
    pub housed_bps: u16,
    pub architecture_bps: u128,
}

pub fn output(base: StructureBase, plot: Plot, rules: BoardRules, level: u16, board: Board) -> u64 {
    let rate: u128 = base_rate(base, plot.category, crate::buildings::produced_resource(plot.category), rules).into();
    let (supports, gain) = adjacent_support(board, plot);
    let raised = rate
        + share(rate, level.into() * rules.output_step_bps.into())
        + share(rate, board.housed_bps.into())
        + share(rate, supports * (gain + board.architecture_bps));
    raised.try_into().unwrap()
}

fn adjacent_support(board: Board, plot: Plot) -> (u128, u128) {
    for row in crate::balance::structures::NATURE_GAINS.span() {
        if *row.building == plot.category {
            let mut count = 0;
            for other in board.plots {
                if *other.category == *row.place && distance(*other.coord, plot.coord) == 1 {
                    count += 1;
                }
            }
            return (count, (*row.gain_bps).into());
        }
    }
    (0, 0)
}

fn base_rate(base: StructureBase, category: u8, resource_type: u8, board: BoardRules) -> u64 {
    if category == crate::research::WORKSHOP {
        return board.workshop_rate;
    }
    let rule = crate::logic::resources::rule(resource_type);
    if base.category == crate::taxonomy::REALM_CATEGORY {
        rule.realm_rate
    } else {
        rule.village_rate
    }
}

fn share(rate: u128, bps: u128) -> u128 {
    rate * bps / WHOLE_BPS
}

pub fn is_nature_place(category: u8) -> bool {
    category == crate::research::POND || category == crate::research::PASTURE
}

pub fn category_at(key: ResourceKey, coord: Coord) -> u8 {
    match building(building_key(key, coord)) {
        Some(found) => found.category,
        None => 0,
    }
}

pub fn read_board(key: ResourceKey, level: u8) -> Board {
    let radius = Into::<u8, u32>::into(level) + 1;
    let plots = standing_plots(key, radius);
    let mut housed_bps = 0;
    let cap = crate::research::pasture_cap_for_level(level);
    let mut pastures = 0;
    for plot in plots {
        if *plot.category == crate::research::PASTURE && pastures < cap {
            housed_bps += crate::logic::construction::pets::fill_bps(key, *plot.coord);
            pastures += 1;
        }
    }
    let level: u128 = crate::logic::research::level(key, crate::research::ARCHITECTURE_RESEARCH).into();
    Board { plots, housed_bps, architecture_bps: level * crate::research::ARCHITECTURE_STEP_BPS.into() }
}

fn standing_plots(key: ResourceKey, board_radius: u32) -> Span<Plot> {
    let mut plots = array![];
    for radius in 1..board_radius + 1 {
        for direction in 0_u8..6 {
            let corner = neighbor_at_distance(CASTLE_PLOT, direction, radius);
            for step in 0..radius {
                let coord = neighbor_at_distance(corner, (direction + 2) % 6, step);
                let category = category_at(key, coord);
                if category != 0 {
                    plots.append(Plot { category, coord });
                }
            }
        }
    }
    plots.span()
}

pub fn gardens(board: Board) -> u128 {
    let mut gardens = 0;
    for plot in board.plots {
        let (count, _) = adjacent_support(board, *plot);
        if count >= crate::balance::glory::GARDEN_PLACE_KINDS.into() {
            gardens += 1;
        }
    }
    gardens
}

pub fn board_output(key: ResourceKey, base: StructureBase, board: Board, category: u8) -> (u64, u8) {
    let rules = crate::logic::buildings::board();
    let level = output_level(key, category);
    let mut sum = 0;
    let mut buildings = 0;
    for plot in board.plots {
        if *plot.category == category {
            sum += output(base, *plot, rules, level, board);
            buildings += 1;
        }
    }
    (sum, buildings)
}

pub fn standing_buildings(key: ResourceKey) -> u128 {
    let counts = crate::logic::buildings::counts(key);
    let mut standing: u128 = 0;
    for category in 1..=crate::buildings::BOARD_CATEGORY_COUNT {
        standing += crate::buildings::building_count(counts, category).into();
    }
    standing - 1
}

pub fn realm_output(sum: u64, percent_bps: u128) -> u64 {
    let sum: u128 = sum.into();
    (sum + share(sum, percent_bps)).try_into().unwrap()
}

pub fn production_percent(key: ResourceKey, resource_type: u8) -> u128 {
    let kind: u8 = crate::logic::research::level(key, crate::research::DOCTRINE_KIND).try_into().unwrap();
    if kind == 0 || crate::research::doctrine_resource(kind) != resource_type {
        return 0;
    }
    let level: u128 = crate::logic::research::level(key, crate::research::DOCTRINE_RESEARCH).into();
    level * crate::balance::structures::DOCTRINE_STEP_BPS.into()
}

pub fn output_level(key: ResourceKey, category: u8) -> u16 {
    match crate::research::output_research(category) {
        Some(row) => crate::logic::research::level(key, row),
        None => 0,
    }
}
