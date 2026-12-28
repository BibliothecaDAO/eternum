use crate::buildings::BoardRules;
use crate::geometry::{distance, neighbor, neighbor_at_distance};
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
pub struct Place {
    pub category: u8,
    pub coord: Coord,
    pub spot_bps: u16,
    pub grown_bps: u16,
}

#[derive(Copy, Drop)]
pub struct Board {
    pub plots: Span<Plot>,
    pub places: Span<Place>,
    pub collection_bps: u16,
}

#[derive(Copy, Drop, Serde)]
pub struct PlacesAround {
    pub near: Span<u16>,
    pub far: Span<u16>,
}

pub fn output(
    base: StructureBase, category: u8, board: BoardRules, level: u16, collection_bps: u16, around: Span<PlacesAround>,
) -> u64 {
    let base_rate: u128 = base_rate(base, category, crate::buildings::produced_resource(category), board).into();
    let mut rate = base_rate
        + share(base_rate, level.into() * board.output_step_bps.into())
        + share(base_rate, collection_bps.into());
    for places in around {
        rate += share(base_rate, gain_of(*places));
    }
    rate.try_into().unwrap()
}

pub fn strength_now(place: Place, building: u8) -> u16 {
    nature_gain(place.category, building) + place.spot_bps + place.grown_bps
}

fn gain_of(places: PlacesAround) -> u128 {
    let reach = crate::balance::structures::PLACE_NUMBERS;
    let mut copy = WHOLE_BPS;
    let mut gain = 0;
    for strength in best_first(places.near) {
        gain += share((*strength).into(), copy);
        copy = share(copy, reach.copy_bps.into());
    }
    for strength in best_first(places.far) {
        gain += share((*strength).into(), share(copy, reach.far_bps.into()));
        copy = share(copy, reach.copy_bps.into());
    }
    gain
}

fn best_first(strengths: Span<u16>) -> Span<u16> {
    let mut sorted = array![].span();
    for strength in strengths {
        let mut next = array![];
        let mut placed = false;
        for held in sorted {
            if !placed && *strength > *held {
                next.append(*strength);
                placed = true;
            }
            next.append(*held);
        }
        if !placed {
            next.append(*strength);
        }
        sorted = next.span();
    }
    sorted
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

pub fn nature_gain(place: u8, category: u8) -> u16 {
    for row in crate::balance::structures::NATURE_GAINS.span() {
        if *row.place == place && *row.building == category {
            return *row.gain_bps;
        }
    }
    0
}

pub fn is_nature_place(category: u8) -> bool {
    category >= crate::research::POND && category <= crate::research::PASTURE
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
    Board {
        plots,
        places: standing_places(key, plots, radius.into()),
        collection_bps: crate::logic::construction::pets::collection_bps(key),
    }
}

pub fn joined_tiles(key: ResourceKey, level: u8, coord: Coord) -> u32 {
    let first = Plot { category: category_at(key, coord), coord };
    let mut others = array![];
    for plot in standing_plots(key, Into::<u8, u32>::into(level) + 1) {
        if *plot.coord != coord {
            others.append(*plot);
        }
    }
    let (joined, _) = join(first, others.span());
    joined.len()
}

fn standing_places(key: ResourceKey, plots: Span<Plot>, board_radius: u128) -> Span<Place> {
    let mut left = helping_plots(plots);
    let mut places = array![];
    while let Some(first) = left.pop_front() {
        let (joined, others) = join(*first, left);
        left = others;
        let grown_bps = growth_of(key, joined);
        for plot in joined {
            places
                .append(
                    Place {
                        category: *plot.category,
                        coord: *plot.coord,
                        spot_bps: spot_of(plots, *plot, board_radius),
                        grown_bps,
                    },
                );
        }
    }
    places.span()
}

fn helping_plots(plots: Span<Plot>) -> Span<Plot> {
    let mut helping = array![];
    for plot in plots {
        if helps(*plot.category) {
            helping.append(*plot);
        }
    }
    helping.span()
}

fn join(first: Plot, others: Span<Plot>) -> (Span<Plot>, Span<Plot>) {
    let mut joined = array![first];
    let mut left = others;
    if !grows(first.category) {
        return (joined.span(), left);
    }
    let mut index = 0;
    while index < joined.len() {
        let from = *joined.at(index);
        let mut apart = array![];
        for plot in left {
            if *plot.category == first.category && distance(from.coord, *plot.coord) == 1 {
                joined.append(*plot);
            } else {
                apart.append(*plot);
            }
        }
        left = apart.span();
        index += 1;
    }
    (joined.span(), left)
}

fn growth_of(key: ResourceKey, joined: Span<Plot>) -> u16 {
    if !grows(*joined.at(0).category) {
        return 0;
    }
    let mut fill: u32 = 0;
    for plot in joined {
        fill += fill_of(key, *plot).into();
    }
    let extra_tiles: u32 = joined.len() - 1;
    (fill / joined.len() + extra_tiles * crate::balance::structures::PLACE_NUMBERS.joined_bps.into())
        .try_into()
        .unwrap()
}

fn grows(category: u8) -> bool {
    for place in crate::balance::structures::GROWING_PLACES.span() {
        if *place == category {
            return true;
        }
    }
    false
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

fn fill_of(key: ResourceKey, place: Plot) -> u16 {
    if place.category == crate::research::PASTURE {
        crate::logic::construction::pets::fill_bps(key, place.coord)
    } else if place.category == crate::research::POND {
        crate::logic::construction::fishing::fill_bps(key, place.coord)
    } else {
        0
    }
}

fn helps(category: u8) -> bool {
    for row in crate::balance::structures::NATURE_GAINS.span() {
        if *row.place == category {
            return true;
        }
    }
    false
}

fn spot_of(plots: Span<Plot>, place: Plot, board_radius: u128) -> u16 {
    let (mut liked, mut disliked) = (0, 0);
    for direction in 0_u8..6 {
        let neighbour = neighbour_at(plots, neighbor(place.coord, direction), board_radius);
        if neighbour == 0 {
            continue;
        }
        for row in crate::balance::structures::PLACE_LIKINGS.span() {
            if *row.place == place.category && *row.neighbour == neighbour {
                if *row.liked {
                    liked += *row.step_bps;
                } else {
                    disliked += *row.step_bps;
                }
            }
        }
    }
    if liked > disliked {
        liked - disliked
    } else {
        0
    }
}

fn neighbour_at(plots: Span<Plot>, coord: Coord, board_radius: u128) -> u8 {
    let from_castle = distance(CASTLE_PLOT, coord);
    if from_castle == 0 {
        return crate::research::CASTLE_NEIGHBOUR;
    }
    if from_castle > board_radius {
        return crate::research::EDGE_NEIGHBOUR;
    }
    for plot in plots {
        if *plot.coord == coord {
            return *plot.category;
        }
    }
    0
}

pub fn places_around(places: Span<Place>, building: Plot) -> Span<PlacesAround> {
    let mut around = array![];
    for row in crate::balance::structures::NATURE_GAINS.span() {
        if *row.building != building.category {
            continue;
        }
        let (mut near, mut far) = (array![], array![]);
        for place in places {
            if *place.category == *row.place {
                let steps = distance(*place.coord, building.coord);
                if steps == 1 {
                    near.append(strength_now(*place, building.category));
                } else if steps == 2 {
                    far.append(strength_now(*place, building.category));
                }
            }
        }
        if near.len() + far.len() != 0 {
            around.append(PlacesAround { near: near.span(), far: far.span() });
        }
    }
    around.span()
}

pub fn gardens(board: Board) -> u128 {
    let mut gardens = 0;
    for plot in board.plots {
        if places_around(board.places, *plot).len() >= crate::balance::glory::GARDEN_PLACE_KINDS.into() {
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
            sum += output(base, category, rules, level, board.collection_bps, places_around(board.places, *plot));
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
