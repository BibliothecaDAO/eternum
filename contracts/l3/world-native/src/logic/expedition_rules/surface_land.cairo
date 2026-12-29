use core::cmp::{max, min};
use eternum_cubit::f128::types::fixed::ONE_u128;
use crate::balance::surface_land::{DAY_KINDS, LAND_STEPS, SURFACE};
use crate::ground_noise::ground_noise;
use crate::troops::Coord;

const DEEP_OCEAN: u8 = 1;
const OCEAN: u8 = 2;
const BEACH: u8 = 3;

const WHOLE: i64 = 10000;
const REACH: i64 = 30;
const HEIGHT_UNIT: i64 = 300000;
const WARMTH_STEP: i64 = 300;
const HEIGHT_WAVE_TILES: u128 = 24;
const RAIN_WAVE_TILES: u128 = 16;

const DRAW_PRIME: u64 = 2147483647;
const COLD_SIDE: u64 = 4;
const COAST_SIDE: u64 = 5;
const KIND_ORDER: u64 = 6;

#[derive(Copy, Drop)]
pub struct SurfaceNumbers {
    pub first_day: u64,
    pub ground: i64,
    pub shore_drop: i64,
    pub shore_from: i64,
    pub realm_lift: i64,
    pub realm_reach: i64,
    pub deep_ocean: i64,
    pub ocean: i64,
    pub beach: i64,
}

#[derive(Copy, Drop)]
pub struct DayKind {
    pub warmth: i64,
    pub cooling: i64,
    pub wetness: i64,
    pub rain: i64,
    pub sea: i64,
}

#[derive(Copy, Drop)]
pub struct LandStep {
    pub cooler_than: i64,
    pub drier_than: i64,
    pub land: u8,
}

#[derive(Copy, Drop)]
pub struct Seeds {
    pub height: u32,
    pub rain: u32,
}

#[derive(Copy, Drop)]
struct SurfaceDay {
    kind: DayKind,
    cold_side: u8,
    coast_side: u8,
    centre: Coord,
    seeds: Seeds,
}

#[derive(Copy, Drop)]
struct Steps {
    east: i64,
    north_east: i64,
}

pub fn covers(coord: Coord, day: u64, spacing: u32) -> bool {
    !coord.alt && crate::expeditions::layer(coord, spacing) == crate::expeditions::SURFACE && day >= SURFACE.first_day
}

pub fn land(coord: Coord, centre: Coord, day: u64, seeds: Seeds) -> u8 {
    let day = surface_day(centre, day, seeds);
    let steps = steps_from(centre, coord);
    let ground = ground(day, steps);
    let height = ground + realm_lift(steps);
    if height < SURFACE.deep_ocean * REACH {
        DEEP_OCEAN
    } else if is_water(height) {
        OCEAN
    } else if height < SURFACE.beach * REACH && is_beside_water(day, steps) {
        BEACH
    } else {
        grown_land(warmth(day, steps, ground), wetness(day, steps))
    }
}

fn surface_day(centre: Coord, day: u64, seeds: Seeds) -> SurfaceDay {
    let cold_side: u8 = (draw(day, COLD_SIDE) % 6).try_into().unwrap();
    let turns = [1_u8, 2, 4, 5];
    let turn = *turns.span()[(draw(day, COAST_SIDE) % 4).try_into().unwrap()];
    SurfaceDay { kind: *DAY_KINDS.span()[kind_on(day)], cold_side, coast_side: (cold_side + turn) % 6, centre, seeds }
}

pub fn kind_on(day: u64) -> u32 {
    let block = day / 4;
    let place: u32 = (day % 4).try_into().unwrap();
    let kinds = kinds_of_block(block);
    let opens_on_yesterday = place < 2 && *kinds[0] == *kinds_of_block(block - 1)[3];
    let drawn = if opens_on_yesterday {
        1 - place
    } else {
        place
    };
    *kinds[drawn]
}

fn kinds_of_block(block: u64) -> Span<u32> {
    let mut rest: u32 = (draw(block, KIND_ORDER) % 24).try_into().unwrap();
    let mut left = array![0_u32, 1, 2, 3].span();
    let mut kinds = array![];
    for ways in [6_u32, 2, 1, 1].span() {
        let place = rest / *ways;
        rest = rest % *ways;
        kinds.append(*left[place]);
        left = without(left, place);
    }
    kinds.span()
}

fn without(kinds: Span<u32>, place: u32) -> Span<u32> {
    let mut left = array![];
    for index in 0..kinds.len() {
        if index != place {
            left.append(*kinds[index]);
        }
    }
    left.span()
}

fn draw(day: u64, purpose: u64) -> u64 {
    let first = (day * 48271 + purpose * 69621 + 1) % DRAW_PRIME;
    let second = (first * first + 40692) % DRAW_PRIME;
    (second * second + purpose + 7) % DRAW_PRIME
}

fn steps_from(centre: Coord, coord: Coord) -> Steps {
    Steps {
        east: whole(coord.x) - whole(centre.x) - lean(coord.y) + lean(centre.y),
        north_east: whole(coord.y) - whole(centre.y),
    }
}

fn place_at(centre: Coord, steps: Steps) -> (u128, u128) {
    let row: u32 = (whole(centre.y) + steps.north_east).try_into().unwrap();
    let col: u128 = (whole(centre.x) - lean(centre.y) + steps.east + lean(row)).try_into().unwrap();
    (col, row.into())
}

fn whole(coordinate: u32) -> i64 {
    coordinate.into()
}

fn lean(row: u32) -> i64 {
    ((row + row % 2) / 2).into()
}

fn towards(side: u8, steps: Steps) -> i64 {
    let along = match side % 3 {
        0 => 2 * steps.east + steps.north_east,
        1 => steps.east + 2 * steps.north_east,
        _ => steps.north_east - steps.east,
    };
    let along = if side < 3 {
        along
    } else {
        -along
    };
    max(-REACH, min(REACH, along))
}

fn ground(day: SurfaceDay, steps: Steps) -> i64 {
    let coast = towards(day.coast_side, steps);
    REACH * (wave(day, steps, day.seeds.height, HEIGHT_WAVE_TILES) + SURFACE.ground)
        - day.kind.sea * coast
        - SURFACE.shore_drop * max(0, coast - SURFACE.shore_from)
}

fn realm_lift(steps: Steps) -> i64 {
    let from_realm = max(
        magnitude(steps.east), max(magnitude(steps.north_east), magnitude(steps.east + steps.north_east)),
    );
    SURFACE.realm_lift * max(0, SURFACE.realm_reach - from_realm)
}

fn height(day: SurfaceDay, steps: Steps) -> i64 {
    ground(day, steps) + realm_lift(steps)
}

fn magnitude(value: i64) -> i64 {
    max(value, -value)
}

fn is_water(height: i64) -> bool {
    height < SURFACE.ocean * REACH
}

fn is_beside_water(day: SurfaceDay, steps: Steps) -> bool {
    let (east, north_east) = match day.coast_side % 3 {
        0 => (2, 0),
        1 => (0, 2),
        _ => (-2, 2),
    };
    is_water(height(day, Steps { east: steps.east + east, north_east: steps.north_east + north_east }))
        || is_water(height(day, Steps { east: steps.east - east, north_east: steps.north_east - north_east }))
}

fn warmth(day: SurfaceDay, steps: Steps, ground: i64) -> i64 {
    WARMTH_STEP * day.kind.warmth
        - 10 * day.kind.cooling * towards(day.cold_side, steps)
        - 7 * max(0, ground - HEIGHT_UNIT / 2)
}

fn wetness(day: SurfaceDay, steps: Steps) -> i64 {
    REACH * day.kind.wetness
        + day.kind.rain * towards(day.coast_side, steps)
        + 18 * (wave(day, steps, day.seeds.rain, RAIN_WAVE_TILES) - WHOLE / 2)
}

fn wave(day: SurfaceDay, steps: Steps, seed: u32, tiles: u128) -> i64 {
    let (col, row) = place_at(day.centre, steps);
    let noise = ground_noise((col + seed.into()) * ONE_u128 / tiles, (row + seed.into()) * ONE_u128 / tiles);
    let raised: u128 = (5000 * noise + (10000 * ONE_u128).into()).try_into().unwrap();
    (raised / ONE_u128).try_into().unwrap() - 5000
}

fn grown_land(warmth: i64, wetness: i64) -> u8 {
    for step in LAND_STEPS.span() {
        if warmth < *step.cooler_than * WARMTH_STEP && wetness < *step.drier_than * REACH {
            return *step.land;
        }
    }
    panic!("a land step for every climate")
}
