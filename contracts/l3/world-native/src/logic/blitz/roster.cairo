use core::num::traits::Zero;
use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};

pub fn record(game_id: u32, players: Span<ContractAddress>) {
    assert!(crate::logic::game::game_exists(game_id), "game does not exist");
    assert!(crate::logic::game::game(game_id).family == crate::game::BLITZ, "not a Blitz game");
    assert!(!players.is_empty(), "empty roster");
    assert!(players.len() <= crate::balance::map::REALM_PLACES.span().len(), "invalid roster");
    let state = crate::state::write();
    assert!(state.roster.sizes.read(game_id) == 0, "roster already recorded");
    let mut seen: core::dict::Felt252Dict<u8> = Default::default();
    for index in 0..players.len() {
        let player = *players.at(index);
        assert!(player.is_non_zero(), "zero roster player");
        assert!(seen.get(player.into()) == 0, "duplicate roster player");
        seen.insert(player.into(), 1);
        state.roster.players.write((game_id, index), player);
    }
    state.roster.sizes.write(game_id, players.len());
    crate::logic::blitz::map::lay_out(game_id);
}

pub fn size(game_id: u32) -> u32 {
    crate::state::read().roster.sizes.read(game_id)
}

pub fn seating(game_id: u32) -> bool {
    crate::state::read().settlements.progress.read(game_id).registered.into() < size(game_id)
}

pub fn draw_player(game_id: u32, seat: u32, seed: u256) -> ContractAddress {
    let state = crate::state::write();
    let remaining = size(game_id) - seat;
    let pick = seat + crate::random::range(seed, 98139, remaining.into()).try_into().unwrap();
    let player = state.roster.players.read((game_id, pick));
    state.roster.players.write((game_id, pick), state.roster.players.read((game_id, seat)));
    state.roster.players.write((game_id, seat), player);
    player
}
