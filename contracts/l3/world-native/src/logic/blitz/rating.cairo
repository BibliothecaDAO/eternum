use core::dict::{Felt252Dict, Felt252DictTrait};
use eternum_cubit::f128::types::fixed::{Fixed, FixedTrait};
use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::rating::{
    RATING_FLOOR, RATING_K, RATING_MAX_CHANGE, RATING_MEAN, RATING_REGRESSION_BPS, RATING_RESET_PERCENT, RATING_SPREAD,
    RATING_START,
};
use crate::fragments::ShopItemKind;
use crate::logic::blitz::results::RankedPlayer;

const BPS: u128 = 10_000;

pub fn rating_of(account: ContractAddress, season: u32) -> u128 {
    let (stored, rated_in) = crate::state::read().entry.account_rating.read(account);
    if stored == 0 {
        return RATING_START;
    }
    if rated_in == season {
        return stored.into();
    }
    soft_reset(stored.into())
}

pub fn soft_reset(rating: u128) -> u128 {
    if rating >= RATING_START {
        rating - (rating - RATING_START) * RATING_RESET_PERCENT / 100
    } else {
        rating + (RATING_START - rating) * RATING_RESET_PERCENT / 100
    }
}

pub fn rate_match(game_id: u32) {
    let players = crate::logic::blitz::results::ranked(game_id);
    let count = players.len();
    if count <= 1 {
        return;
    }
    let season = crate::logic::blitz::season::current();
    let mut ratings: Array<u128> = array![];
    let mut sorted: Felt252Dict<u128> = Default::default();
    for index in 0..count {
        let rating = rating_of(*players.at(index).wallet, season);
        ratings.append(rating);
        insert_sorted(ref sorted, index, rating);
    }
    let median = median(ref sorted, count);
    for index in 0..count {
        let player = *players.at(index);
        let current = *ratings.at(index);
        let ties = tie_count(players, index, player.rank);
        let calculated = player_rating(current, player.rank, ties, count.try_into().unwrap(), median);
        write_rating(player.wallet, with_gear(season, player.wallet, current, calculated), season);
    }
}

pub fn with_gear(season: u32, account: ContractAddress, current: u128, calculated: u128) -> u128 {
    if calculated > current && crate::logic::fragments::try_consume_item(season, account, ShopItemKind::Sword) {
        return current + (calculated - current) * 2;
    }
    if calculated < current && crate::logic::fragments::try_consume_item(season, account, ShopItemKind::Shield) {
        return current - (current - calculated) / 2;
    }
    calculated
}

pub fn player_rating(current: u128, rank: u16, ties: u16, count: u16, median: u128) -> u128 {
    if count <= 1 {
        return current;
    }
    let expected = expected_percentile(current, median);
    let actual = actual_percentile(rank, ties, count);
    let lobby = sqrt(fixed(count.into()) / fixed(6));
    let raw = fixed(RATING_K) * lobby * (expected - actual);
    let maximum = fixed(RATING_MAX_CHANGE);
    let capped = maximum * tanh(raw / maximum);
    let calculated = apply_delta(current, capped - regression(current));
    if calculated > current && calculated - current > RATING_MAX_CHANGE {
        current + RATING_MAX_CHANGE
    } else if calculated < current && current - calculated > RATING_MAX_CHANGE {
        current - RATING_MAX_CHANGE
    } else {
        calculated
    }
}

fn write_rating(account: ContractAddress, rating: u128, season: u32) {
    let stored: u32 = rating.try_into().expect('rating exceeds u32');
    crate::state::write().entry.account_rating.write(account, (stored, season));
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet {
                version: 1,
                model: 'AccountRating',
                keys: array![account.into()].span(),
                values: array![stored.into(), season.into()].span(),
            },
        ),
    );
}

fn actual_percentile(rank: u16, ties: u16, count: u16) -> Fixed {
    let position: u128 = 2 * Into::<u16, u128>::into(rank) + ties.into() - 3;
    fixed(position) / fixed(2 * (count - 1).into())
}

fn expected_percentile(rating: u128, median: u128) -> Fixed {
    let difference = if rating >= median {
        FixedTrait::new_unscaled(rating - median, false)
    } else {
        FixedTrait::new_unscaled(median - rating, true)
    };
    FixedTrait::ONE() / (FixedTrait::ONE() + (difference / fixed(RATING_SPREAD)).exp())
}

fn regression(rating: u128) -> Fixed {
    let deviation = if rating >= RATING_MEAN {
        FixedTrait::new_unscaled(rating - RATING_MEAN, false)
    } else {
        FixedTrait::new_unscaled(RATING_MEAN - rating, true)
    };
    fixed(RATING_REGRESSION_BPS) / fixed(BPS) * deviation
}

fn apply_delta(rating: u128, delta: Fixed) -> u128 {
    let magnitude = FixedTrait::new(delta.mag, false).mag / 18446744073709551616;
    let updated = if delta.sign {
        if magnitude < rating {
            rating - magnitude
        } else {
            0
        }
    } else {
        rating + magnitude
    };
    if updated < RATING_FLOOR {
        RATING_FLOOR
    } else {
        updated
    }
}

fn tanh(value: Fixed) -> Fixed {
    let exponential = (fixed(2) * value).exp();
    (exponential - FixedTrait::ONE()) / (exponential + FixedTrait::ONE())
}

fn sqrt(value: Fixed) -> Fixed {
    value.pow(FixedTrait::new(9223372036854775808, false))
}

fn fixed(value: u128) -> Fixed {
    FixedTrait::new_unscaled(value, false)
}

fn insert_sorted(ref values: Felt252Dict<u128>, length: u32, value: u128) {
    let mut index = length;
    while index > 0 && values.get(key(index - 1)) > value {
        values.insert(key(index), values.get(key(index - 1)));
        index -= 1;
    }
    values.insert(key(index), value);
}

fn median(ref values: Felt252Dict<u128>, length: u32) -> u128 {
    if length % 2 == 1 {
        values.get(key(length / 2))
    } else {
        (values.get(key(length / 2 - 1)) + values.get(key(length / 2))) / 2
    }
}

fn key(index: u32) -> felt252 {
    index.into()
}

fn tie_count(players: Span<RankedPlayer>, index: u32, rank: u16) -> u16 {
    let mut first = index;
    while first > 0 && *players.at(first - 1).rank == rank {
        first -= 1;
    }
    let mut last = index;
    while last + 1 < players.len() && *players.at(last + 1).rank == rank {
        last += 1;
    }
    (last - first + 1).try_into().unwrap()
}
