use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};

pub fn award(game_id: u32, player: ContractAddress, points: u128) {
    let total = crate::state::read().season.player_points.read((game_id, player)) + points;
    crate::state::write().season.player_points.write((game_id, player), total);
    publish_total(game_id, player, total);
}

fn publish_total(game_id: u32, player: ContractAddress, total: u128) {
    let row = crate::events::RowSet {
        version: 1,
        model: 'BlitzPoints',
        keys: array![game_id.into(), player.into()].span(),
        values: array![total.into()].span(),
    };
    let mut event_keys = array![selector!("RowSet")];
    let mut event_data = array![];
    starknet::Event::append_keys_and_data(@row, ref event_keys, ref event_data);
    starknet::syscalls::emit_event_syscall(event_keys.span(), event_data.span()).unwrap();
}
