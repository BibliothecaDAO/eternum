use starknet::storage::{StoragePointerReadAccess, StoragePointerWriteAccess};

pub fn current() -> u32 {
    crate::state::read().entry.current_season.read()
}

pub fn open(season_game_id: u32) {
    assert!(crate::logic::game::game_exists(season_game_id), "game does not exist");
    crate::state::write().entry.current_season.write(season_game_id);
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet {
                version: 1,
                model: 'CurrentSeason',
                keys: array![crate::game::BLITZ.into()].span(),
                values: array![season_game_id.into()].span(),
            },
        ),
    );
}
