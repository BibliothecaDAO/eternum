use core::dict::Felt252Dict;
use crate::geometry::{distance, neighbor_at_distance};
use crate::troops::Coord;

pub fn center(spacing: u32) -> Coord {
    Coord { alt: false, x: spacing / 2, y: spacing * 3 + spacing / 2 }
}

pub fn to_coord(q: i32, r: i32, spacing: u32) -> Coord {
    let heart = center(spacing);
    let cy: i64 = heart.y.into();
    let y: i64 = cy + r.into();
    let x: i64 = Into::<u32, i64>::into(heart.x) + q.into() + (y + y % 2) / 2 - (cy + cy % 2) / 2;
    Coord { alt: false, x: x.try_into().unwrap(), y: y.try_into().unwrap() }
}

pub fn to_axial(tile: Coord, spacing: u32) -> (i32, i32) {
    let heart = center(spacing);
    let y: i64 = tile.y.into();
    let cy: i64 = heart.y.into();
    let x: i64 = tile.x.into();
    let cx: i64 = heart.x.into();
    let q = x - (y + y % 2) / 2 - cx + (cy + cy % 2) / 2;
    (q.try_into().unwrap(), (y - cy).try_into().unwrap())
}

pub fn axial_distance(q: i32, r: i32) -> i32 {
    let sum = q + r;
    let q = if q < 0 {
        -q
    } else {
        q
    };
    let r = if r < 0 {
        -r
    } else {
        r
    };
    let sum = if sum < 0 {
        -sum
    } else {
        sum
    };
    core::cmp::max(core::cmp::max(q, r), sum)
}

#[derive(Copy, Drop, PartialEq)]
pub struct ArrivalPriority {
    pub heart: i32,
    pub q: i32,
    pub r: i32,
}

pub fn arrival_priority(point: u8, q: i32, r: i32) -> ArrivalPriority {
    let (mq, mr) = match point {
        0 => (q, r),
        1 => (-q - r, r),
        2 => (-q, -r),
        3 => (q + r, -r),
        _ => panic!("invalid Deep gate"),
    };
    ArrivalPriority { heart: axial_distance(q, r), q: mq, r: mr }
}

pub fn arrives_before(a: ArrivalPriority, b: ArrivalPriority) -> bool {
    a.heart < b.heart || (a.heart == b.heart && (a.q < b.q || (a.q == b.q && a.r < b.r)))
}

pub fn from_heart(coord: Coord, spacing: u32) -> u128 {
    distance(coord, center(spacing))
}

pub fn largest_size(settings: DeepSettings) -> u8 {
    1 + settings.growth_count
}

pub fn map_radius(settings: DeepSettings, size: u8) -> u32 {
    gate_radius(settings, size) + settings.ring_spacing * Into::<u8, u32>::into(settings.edge_rings)
}

fn gate_radius(settings: DeepSettings, size: u8) -> u32 {
    settings.ring_spacing * (Into::<u8, u32>::into(size) + 2)
}

pub fn fits(spacing: u32, settings: DeepSettings) -> bool {
    let rings: u64 = Into::<u8, u64>::into(settings.growth_count) + 3 + settings.edge_rings.into();
    Into::<u32, u64>::into(spacing) >= 2 * Into::<u32, u64>::into(settings.ring_spacing) * rings + 2
}

pub fn on_map(coord: Coord, spacing: u32, settings: DeepSettings, size: u8) -> bool {
    !coord.alt && fits(spacing, settings) && from_heart(coord, spacing) <= map_radius(settings, size).into()
}

pub fn contains(coord: Coord, spacing: u32, settings: DeepSettings) -> bool {
    on_map(coord, spacing, settings, largest_size(settings))
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct DeepBeast {
    pub count: u128,
    pub bow: bool,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct DeepPay {
    pub center: u32,
    pub ring: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct DeepSettings {
    pub ring_spacing: u32,
    pub growth_count: u8,
    pub edge_rings: u8,
    pub loss_per_tick: u128,
    pub core_per_tick: u128,
    pub mine_per_tick: u128,
    pub building_pay: DeepPay,
    pub altar_threshold: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct DeepSite {
    pub kind: u8,
    pub ring: u8,
    pub day: u64,
    pub aspect: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct DeepSlot {
    pub ring: u8,
    pub corner: u8,
    pub step: u8,
}

pub fn site_count(size: u8) -> u8 {
    7 + 3 * size * (size + 1)
}

pub fn site_slot(index: u8) -> DeepSlot {
    if index == 0 {
        return DeepSlot { ring: 0, corner: 0, step: 0 };
    }
    if index < 7 {
        return DeepSlot { ring: 1, corner: index - 1, step: 0 };
    }
    if index < site_count(1) {
        return DeepSlot { ring: 2, corner: index - 7, step: 0 };
    }
    let size = if index < site_count(2) {
        2
    } else {
        3
    };
    let prior = site_count(size - 1);
    let offset = index - prior;
    let steps = size - 1;
    if offset < 6 * steps {
        DeepSlot { ring: size, corner: offset / steps, step: offset % steps + 1 }
    } else {
        DeepSlot { ring: size + 1, corner: offset - 6 * steps, step: 0 }
    }
}

pub fn slot_index(slot: DeepSlot) -> u8 {
    if slot.ring == 0 {
        0
    } else if slot.step != 0 {
        site_count(slot.ring - 1) + slot.corner * (slot.ring - 1) + slot.step - 1
    } else if slot.ring <= 2 {
        1 + 6 * (slot.ring - 1) + slot.corner
    } else {
        site_count(slot.ring - 2) + 6 * (slot.ring - 2) + slot.corner
    }
}

pub fn is_present(size: u8, slot: DeepSlot) -> bool {
    slot_index(slot) < site_count(size)
}

pub fn ring_position(size: u8, slot: DeepSlot) -> u8 {
    if slot.ring <= size {
        slot.corner * slot.ring + slot.step
    } else {
        slot.corner
    }
}

pub fn site_place(slot: DeepSlot, spacing: u32, settings: DeepSettings) -> Coord {
    let corner = neighbor_at_distance(center(spacing), slot.corner, settings.ring_spacing * slot.ring.into());
    neighbor_at_distance(corner, (slot.corner + 2) % 6, settings.ring_spacing * slot.step.into())
}

pub fn gate(size: u8, point: u8, spacing: u32, settings: DeepSettings) -> Coord {
    let edge = match point {
        0 => 3,
        1 => 5,
        2 => 0,
        3 => 2,
        _ => panic!("invalid Deep gate"),
    };
    let radius = gate_radius(settings, size);
    let corner = neighbor_at_distance(center(spacing), edge, radius);
    neighbor_at_distance(corner, (edge + 2) % 6, radius / 2)
}

pub fn site_pay(pay: DeepPay, ring: u8) -> u32 {
    if ring == 0 {
        pay.center
    } else {
        pay.ring
    }
}

pub fn altar_charge(previous: u32, amount: u32, threshold: u32) -> u32 {
    previous + core::cmp::min(threshold - previous, amount)
}

pub const SEAT_BAG_DAYS: u64 = 6;

pub fn seat_draw(raw_root: u256, game_id: u32, day: u64) -> u256 {
    core::poseidon::poseidon_hash_span(
        array![raw_root.low.into(), raw_root.high.into(), game_id.into(), 'deep seats', day.into()].span(),
    )
        .into()
}

pub fn seat_bit(arrangement: u8) -> u8 {
    let mut bit = 1;
    for _ in 0..arrangement {
        bit *= 2;
    }
    bit
}

pub fn seat(draw: u256, mask: u8) -> (u8, u8) {
    let mut available = array![];
    for arrangement in 0_u8..6 {
        if mask & seat_bit(arrangement) == 0 {
            available.append(arrangement);
        }
    }
    let count: u256 = available.len().into();
    let chosen: u32 = (draw % count).try_into().unwrap();
    (*available.at(chosen), (draw / count % 4).try_into().unwrap())
}

pub fn point_of(arrangement: u8, mirror: u8, aspect: u8) -> u8 {
    let points = match arrangement {
        0 => array![0_u8, 1, 2, 3],
        1 => array![0_u8, 1, 3, 2],
        2 => array![0_u8, 2, 1, 3],
        3 => array![0_u8, 3, 1, 2],
        4 => array![0_u8, 2, 3, 1],
        5 => array![0_u8, 3, 2, 1],
        _ => panic!("invalid Deep seating"),
    };
    let point = *points.at((aspect - 1).into());
    let reflection = match mirror {
        0 => 0,
        1 => 1,
        2 => 3,
        3 => 2,
        _ => panic!("invalid Deep mirror"),
    };
    point ^ reflection
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct DeepDay {
    pub size: u8,
    pub points: Span<u8>,
}

pub fn ring_draw(raw_root: u256, game_id: u32, ring: u8, day: u64) -> u256 {
    core::poseidon::poseidon_hash_span(
        array![raw_root.low.into(), raw_root.high.into(), game_id.into(), ring.into(), day.into()].span(),
    )
        .into()
}


pub fn ring_kinds(mut draw: u256, size: u8, ring: u8) -> Span<u8> {
    if ring == 0 {
        return array![crate::rules::DEEP_FOUNDATION].span();
    }

    let outer = ring == size + 1;
    let count: u32 = if outer {
        6
    } else {
        6 * ring.into()
    };
    let first: u8 = if outer {
        1
    } else {
        0
    };
    let weight: u256 = if outer {
        8
    } else {
        9
    };
    let mut kinds: Felt252Dict<u8> = Default::default();
    let mut length = 0_u32;
    for kind in first..crate::rules::DEEP_KIND_COUNT {
        kinds.insert(length.into(), kind);
        length += 1;
    }
    while length < count {
        let digit: u8 = (draw % weight).try_into().unwrap();
        let roll = digit + first;
        let kind = if roll == 0 {
            crate::rules::DEEP_FOUNDATION
        } else if roll < 4 {
            crate::rules::DEEP_CORE
        } else if roll < 7 {
            crate::rules::DEEP_MINE
        } else {
            crate::rules::DEEP_ALTAR
        };
        kinds.insert(length.into(), kind);
        draw /= weight;
        length += 1;
    }

    let mut i = count - 1;
    while i > 0 {
        let radix: u256 = (i + 1).into();
        let j: u32 = (draw % radix).try_into().unwrap();
        draw /= radix;
        let left = kinds.get(i.into());
        let right = kinds.get(j.into());
        kinds.insert(i.into(), right);
        kinds.insert(j.into(), left);
        i -= 1;
    }

    let mut result = array![];
    for position in 0..count {
        result.append(kinds.get(position.into()));
    }
    result.span()
}

#[cfg(not(feature: "blitz"))]
pub fn assert_sizes_fit() {
    let spacing = crate::logic::settlement::spacing();
    let settings = crate::balance::deep::DEEP_SETTINGS;
    assert!(fits(spacing, settings), "Deep does not fit its expedition region");
    for size in 1..largest_size(settings) + 1 {
        let mut gates = array![];
        for point in 0_u8..4 {
            let entrance = gate(size, point, spacing, settings);
            assert!(on_map(entrance, spacing, settings, size), "Deep gate outside map");
            gates.append(entrance);
        }
        let mut sites = array![];
        for index in 0..site_count(size) {
            let coord = site_place(site_slot(index), spacing, settings);
            assert!(on_map(coord, spacing, settings, size), "Deep site outside map");
            for entrance in gates.span() {
                assert!(coord != *entrance, "Deep site blocks a gate");
            }
            for other in sites.span() {
                assert!(distance(coord, *other) >= crate::rules::DEEP_SITE_SPACING, "Deep sites too close");
            }
            sites.append(coord);
        }
    }
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct GarrisonSlot {
    pub home: u64,
}

#[starknet::interface]
pub trait IDeepSites<T> {
    fn initialize_deep(ref self: T, game_id: u32);
    fn rollover_deep(ref self: T, game_id: u32, context: crate::commands::ActionContext) -> bool;
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct DeepArmy {
    pub last_tick: u64,
}

pub fn troops_after_ticks(count: u128, last_tick: u64, tick: u64, loss_per_tick: u128) -> u128 {
    let elapsed = tick - core::cmp::min(tick, last_tick);
    let loss: u256 = Into::<u64, u256>::into(elapsed) * Into::<u128, u256>::into(loss_per_tick);
    if loss >= count.into() {
        0
    } else {
        count - loss.try_into().unwrap()
    }
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct DeepShare {
    pub home: u64,
    pub troops: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct AltarBar {
    pub charge: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct TeamBaneKey {
    pub game_id: u32,
    pub aspect: u8,
    pub day: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct TeamBane {
    pub source: u8,
    pub issued_day: u64,
    pub quest: u8,
}

#[starknet::interface]
pub trait IDeepTicks<T> {
    fn settle_deep(ref self: T, game_id: u32, context: crate::commands::ActionContext);
}

#[starknet::interface]
pub trait IDeepBanes<T> {
    fn height_block_end(self: @T, game_id: u32, aspect: u8, timestamp: u64) -> u64;
    fn settle_altar(ref self: T, game_id: u32, source: u8, charge: u32, boundary: u64, heights: Span<u32>) -> u32;
    fn team_quest(self: @T, home: crate::resources::ResourceKey, day: u64) -> Option<u8>;
}
