use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};

pub fn award(game_id: u32, player: ContractAddress, points: u128) {
    let total = crate::state::read().season.player_points.read((game_id, player)) + points;
    crate::state::write().season.player_points.write((game_id, player), total);
    crate::logic::blitz::rows::set(
        'BlitzPoints', array![game_id.into(), player.into()].span(), array![total.into()].span(),
    );
}
