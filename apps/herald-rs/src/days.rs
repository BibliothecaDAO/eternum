use parking_lot::Mutex;
use starknet_crypto::Felt as StarkFelt;
use std::collections::HashMap;
use std::sync::LazyLock;

use crate::felt::Felt;
use crate::hash::{poseidon, remainder, stark, stark_hex};
use crate::tables::TABLES;

#[derive(Clone, Copy)]
pub struct Calendar {
    pub seed: Felt,
    pub start_main_at: i64,
    pub end_at: i64,
    pub scheduled_end_at: i64,
    pub day_unit_seconds: i64,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct SeasonDay {
    pub index: i64,
    pub start: i64,
    pub end: i64,
}

fn order_lengths(order: usize) -> [i64; 5] {
    let mut bag: Vec<i64> = vec![3];
    bag.insert(order % 2, 4);
    bag.insert((order / 2) % 3, 5);
    bag.insert((order / 6) % 4, 6);
    bag.insert(1 + order / 24, 2);
    [bag[0], bag[1], bag[2], bag[3], bag[4]]
}

type DrawnBags = Mutex<HashMap<(Felt, i64), [i64; 5]>>;

static DRAWN: LazyLock<DrawnBags> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn bag_lengths(seed: Felt, bag: i64) -> [i64; 5] {
    if let Some(lengths) = DRAWN.lock().get(&(seed, bag)) {
        return *lengths;
    }
    let draw = poseidon(&[stark(seed), stark_hex(&TABLES.days.bag_salt), StarkFelt::from(bag as u64)]);
    let lengths = order_lengths(remainder(draw, TABLES.days.bag_orders) as usize);
    DRAWN.lock().insert((seed, bag), lengths);
    lengths
}

pub fn day_of(calendar: &Calendar, timestamp: i64) -> Result<Option<SeasonDay>, String> {
    let unit = calendar.day_unit_seconds;
    let start_main_at = calendar.start_main_at;
    if unit <= 0 {
        return Err("A season's day unit must be positive".into());
    }
    if calendar.end_at <= start_main_at {
        return Err("A season must have a positive, finite window".into());
    }
    if timestamp < start_main_at || timestamp >= calendar.end_at {
        return Ok(None);
    }
    if calendar.scheduled_end_at < calendar.end_at {
        return Err("A season end must fit its scheduled calendar".into());
    }
    let season_units = (calendar.scheduled_end_at - start_main_at).div_euclid(unit);
    let final_day_probe = season_units - season_units.min(2);
    let at = ((timestamp - start_main_at).div_euclid(unit)).min(final_day_probe);
    let days = &TABLES.days;
    let bag = at.div_euclid(days.units_per_bag);
    let mut start = bag * days.units_per_bag;
    for (index, length) in (bag * days.per_bag..).zip(bag_lengths(calendar.seed, bag)) {
        let end = start + length;
        if at < end {
            return Ok(Some(SeasonDay {
                index,
                start: start_main_at + start * unit,
                end: calendar.end_at.min(if end > final_day_probe {
                    calendar.scheduled_end_at
                } else {
                    start_main_at + end * unit
                }),
            }));
        }
        start = end;
    }
    Err("A bag's days cover the bag".into())
}

pub fn day_at_index(calendar: &Calendar, index: i64) -> Result<SeasonDay, String> {
    if index < 0 {
        return Err("Invalid day index".into());
    }
    let days = &TABLES.days;
    let bag = index.div_euclid(days.per_bag);
    let lengths = bag_lengths(calendar.seed, bag);
    let units = bag * days.units_per_bag + lengths[..(index % days.per_bag) as usize].iter().sum::<i64>();
    match day_of(calendar, calendar.start_main_at + units * calendar.day_unit_seconds)? {
        Some(day) if day.index == index => Ok(day),
        _ => Err("Day index outside season".into()),
    }
}

pub fn total_season_days(calendar: &Calendar) -> Option<i64> {
    if calendar.day_unit_seconds <= 0 || calendar.end_at <= calendar.start_main_at || calendar.scheduled_end_at < calendar.end_at {
        return None;
    }
    day_of(calendar, calendar.end_at - 1).ok().flatten().map(|day| day.index + 1)
}
