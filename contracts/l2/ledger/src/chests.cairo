use core::poseidon::poseidon_hash_span;
use game_ledger::types::ChestOdds;

fn percentile_position(rank: u16, tie_count: u16, player_count: u16) -> (u128, u128) {
    if player_count <= 1 {
        (0, 1)
    } else {
        (2 * Into::<u16, u128>::into(rank) + tie_count.into() - 3, 2 * (player_count - 1).into())
    }
}

pub fn rank_band(rank: u16, tie_count: u16, player_count: u16) -> u8 {
    let (position, total) = percentile_position(rank, tie_count, player_count);
    let band = position * 5 / total;
    if band >= 5 {
        4
    } else {
        band.try_into().unwrap()
    }
}

pub fn outcome_weights(odds: ChestOdds) -> Array<u16> {
    array![odds.common, odds.uncommon, odds.rare, odds.epic, odds.legendary, odds.lords, odds.sword, odds.shield]
}

pub fn draw_outcome(odds: ChestOdds, block_hash: felt252, token_id: u256, season_id: u32) -> u8 {
    let seed: u256 = poseidon_hash_span(
        array!['ETERNUM_CHEST_DRAW', block_hash, token_id.low.into(), token_id.high.into(), season_id.into()].span(),
    )
        .into();
    let weights = outcome_weights(odds);
    let mut total: u32 = 0;
    for weight in weights.span() {
        total += (*weight).into();
    }
    assert!(total > 0, "Ledger: empty chest draw");
    let mut roll: u32 = (seed % total.into()).try_into().unwrap();
    for index in 0_u32..8 {
        let weight = *weights.at(index);
        if roll < weight.into() {
            return index.try_into().unwrap();
        }
        roll -= weight.into();
    }
    panic!("Ledger: invalid chest odds")
}

pub fn draw_item_index(block_hash: felt252, token_id: u256, season_id: u32, count: u32) -> u32 {
    let seed: u256 = poseidon_hash_span(
        array!['ETERNUM_CHEST_ITEM', block_hash, token_id.low.into(), token_id.high.into(), season_id.into()].span(),
    )
        .into();
    (seed % count.into()).try_into().unwrap()
}
