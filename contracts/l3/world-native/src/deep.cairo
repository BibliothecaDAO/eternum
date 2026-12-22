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

pub fn gate_radius(settings: DeepSettings, size: u8) -> u32 {
    settings.ring_spacing * (Into::<u8, u32>::into(size) + 2)
}

pub fn contains(coord: Coord, spacing: u32) -> bool {
    !coord.alt && coord.x / spacing == 0 && coord.y / spacing == 3
}

pub fn ring_at(distance: u128, settings: DeepSettings, size: u8) -> u8 {
    if distance > gate_radius(settings, size).into() {
        return size + 3;
    }
    let spacing: u128 = settings.ring_spacing.into();
    ((distance + spacing / 2) / spacing).try_into().unwrap()
}

pub fn ring_row(size: u8, ring: u8) -> u32 {
    assert!(size != 0 && ring <= size + 3, "invalid Deep ring");
    let mut row = ring;
    for smaller in 1..size {
        row += smaller + 4;
    }
    row.into()
}

pub fn is_core(kind: u8) -> bool {
    kind == crate::rules::DEEP_CORE || kind == crate::rules::DEEP_RICH_CORE
}

pub fn is_mine(kind: u8) -> bool {
    kind == crate::rules::DEEP_MINE || kind == crate::rules::DEEP_RICH_MINE
}

pub fn is_altar(kind: u8) -> bool {
    kind == crate::rules::DEEP_ALTAR
        || (kind >= crate::rules::DEEP_ALTAR_TRAVELLER && kind <= crate::rules::DEEP_ALTAR_WARRIOR)
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct DeepRingRules {
    pub first: u32,
    pub count: u32,
    pub guard: u128,
    pub poison: u128,
    pub pay: u128,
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
    let offset = index - site_count(1);
    if offset < 6 {
        DeepSlot { ring: 2, corner: offset, step: 1 }
    } else {
        DeepSlot { ring: 3, corner: offset - 6, step: 0 }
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
    let along = if point % 2 == 0 {
        radius / 2
    } else {
        radius - radius / 2
    };
    neighbor_at_distance(corner, (edge + 2) % 6, along)
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct DeepShadowKey {
    pub game_id: u32,
    pub aspect: u8,
    pub day: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct DeepShadow {
    pub site_id: u64,
    pub beaten: bool,
    pub joining: u128,
}

#[derive(Copy, Drop)]
pub struct DeepShadowRules {
    pub guards_percent: u8,
    pub dead_percent: u8,
    pub straggler_percent: u8,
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

pub fn ring_kinds(mut draw: u256, set: Span<u8>) -> Span<u8> {
    let mut kinds: Felt252Dict<u8> = Default::default();
    for position in 0..set.len() {
        kinds.insert(position.into(), *set.at(position));
    }
    let mut i = set.len() - 1;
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
    for position in 0..set.len() {
        result.append(kinds.get(position.into()));
    }
    result.span()
}

#[cfg(not(feature: "blitz"))]
pub fn assert_sizes_fit() {
    let spacing = crate::logic::settlement::spacing();
    let settings = crate::balance::deep::DEEP_SETTINGS;
    for size in 1..largest_size(settings) + 1 {
        let mut gates = array![];
        for point in 0_u8..4 {
            let entrance = gate(size, point, spacing, settings);
            assert!(contains(entrance, spacing), "Deep gate outside its region");
            assert!(from_heart(entrance, spacing) == gate_radius(settings, size).into(), "Deep gate off its distance");
            gates.append(entrance);
        }
        let mut sites = array![];
        for index in 0..site_count(size) {
            let slot = site_slot(index);
            let coord = site_place(slot, spacing, settings);
            assert!(contains(coord, spacing), "Deep site outside its region");
            assert!(ring_at(from_heart(coord, spacing), settings, size) == slot.ring, "Deep site outside its ring");
            for entrance in gates.span() {
                assert!(coord != *entrance, "Deep site blocks a gate");
            }
            for other in sites.span() {
                assert!(distance(coord, *other) >= settings.ring_spacing.into(), "Deep sites too close");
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

#[derive(Copy, Drop, Serde)]
pub struct DeepCapture {
    pub site: crate::resources::ResourceKey,
    pub slot: Option<crate::guards::GuardKey>,
    pub defender_home: u64,
    pub defender_before: u128,
    pub army_home: u64,
}

#[starknet::interface]
pub trait IDeepCaptures<T> {
    fn capture_deep_guard(ref self: T, taken: DeepCapture, timestamp: u64);
}
