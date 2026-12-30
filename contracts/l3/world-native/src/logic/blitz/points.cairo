use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};

pub fn award(game_id: u32, player: ContractAddress, points: u128, now: u64) {
    let total = crate::state::read().season.player_points.read((game_id, player)) + points;
    crate::state::write().season.player_points.write((game_id, player), total);
    publish('BlitzPoints', array![game_id.into(), player.into()].span(), array![total.into()].span());
    if total >= crate::balance::points::POINTS_TO_WIN {
        end_match(game_id, now);
    }
}

fn end_match(game_id: u32, now: u64) {
    let mut game = crate::logic::game::game(game_id);
    if now < game.end_at {
        game.end_at = now;
        crate::logic::game::write_game(game_id, game);
    }
}

pub fn publish(model: felt252, keys: Span<felt252>, values: Span<felt252>) {
    let row = crate::events::RowSet { version: 1, model, keys, values };
    let mut event_keys = array![selector!("RowSet")];
    let mut event_data = array![];
    starknet::Event::append_keys_and_data(@row, ref event_keys, ref event_data);
    starknet::syscalls::emit_event_syscall(event_keys.span(), event_data.span()).unwrap();
}
