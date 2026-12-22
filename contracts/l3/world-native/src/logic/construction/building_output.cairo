use crate::buildings::BoardRules;
use crate::geometry::{neighbor, neighbor_at_distance};
use crate::logic::buildings::{building, building_key};
use crate::resources::ResourceKey;
use crate::structures::StructureBase;
use crate::troops::Coord;

const WHOLE_BPS: u128 = 10000;
pub const CASTLE_PLOT: Coord = Coord { alt: false, x: 10, y: 10 };

pub fn output(base: StructureBase, category: u8, board: BoardRules, level: u16, places: Span<u8>) -> (u8, u64) {
    let resource_type = crate::buildings::produced_resource(category);
    if resource_type == 0 {
        return (0, 0);
    }
    let base_rate: u128 = base_rate(base, category, resource_type, board).into();
    let mut rate = base_rate + share(base_rate, level.into() * board.output_step_bps.into());
    for place in places {
        rate += share(base_rate, nature_gain(*place, category).into());
    }
    (resource_type, rate.try_into().unwrap())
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

pub fn places_touching(key: ResourceKey, coord: Coord, ignored: Coord) -> Array<u8> {
    let mut places = array![];
    for direction in 0_u8..6 {
        let beside = neighbor(coord, direction);
        if beside != ignored {
            let category = category_at(key, beside);
            if is_nature_place(category) && !holds(places.span(), category) {
                places.append(category);
            }
        }
    }
    places
}

fn is_garden(key: ResourceKey, coord: Coord) -> bool {
    let category = category_at(key, coord);
    coord != CASTLE_PLOT
        && category != 0
        && crate::buildings::produced_resource(category) != 0
        && places_touching(key, coord, coord).len() >= crate::balance::glory::GARDEN_PLACE_KINDS.into()
}

pub fn touches_garden(key: ResourceKey, coord: Coord) -> bool {
    if is_garden(key, coord) {
        return true;
    }
    for direction in 0_u8..6 {
        if is_garden(key, neighbor(coord, direction)) {
            return true;
        }
    }
    false
}

pub fn gardens(key: ResourceKey, level: u8) -> u128 {
    let mut gardens = 0;
    for radius in 1..Into::<u8, u32>::into(level) + 2 {
        for direction in 0_u8..6 {
            let corner = neighbor_at_distance(CASTLE_PLOT, direction, radius);
            for step in 0..radius {
                if is_garden(key, neighbor_at_distance(corner, (direction + 2) % 6, step)) {
                    gardens += 1;
                }
            }
        }
    }
    gardens
}

pub fn standing_buildings(key: ResourceKey) -> u128 {
    let counts = crate::logic::buildings::counts(key);
    let mut standing: u128 = 0;
    for category in 1..=crate::buildings::BOARD_CATEGORY_COUNT {
        standing += crate::buildings::building_count(counts, category).into();
    }
    standing - 1
}

pub fn holds(places: Span<u8>, place: u8) -> bool {
    for held in places {
        if *held == place {
            return true;
        }
    }
    false
}

pub fn is_troop_output(resource_type: u8) -> bool {
    resource_type == crate::research::doctrine_resource(crate::research::DOCTRINE_KNIGHTS)
        || resource_type == crate::research::doctrine_resource(crate::research::DOCTRINE_ARCHERS)
        || resource_type == crate::research::doctrine_resource(crate::research::DOCTRINE_SCOUTS)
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
