use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::events::{RowDeleted, RowSet};
use crate::logic::troops::TroopState;
use crate::troops::ExplorerKey;

#[cfg(feature: "blitz")]
pub fn create(_key: ExplorerKey) {}

#[cfg(not(feature: "blitz"))]
pub fn create(key: ExplorerKey) {
    write(key, 0);
}

pub fn read(key: ExplorerKey) -> Option<u8> {
    crate::state::read().troops.army_empty_reveals.read((key.game_id, key.explorer_id))
}

pub fn write(key: ExplorerKey, empty_reveals: u8) {
    crate::state::write().troops.army_empty_reveals.write((key.game_id, key.explorer_id), Some(empty_reveals));
    let mut keys = array![];
    key.serialize(ref keys);
    TroopState::emit(
        TroopState::Event::RowSet(
            RowSet {
                version: 1, model: 'ArmyDiscovery', keys: keys.span(), values: array![empty_reveals.into()].span(),
            },
        ),
    );
}

#[cfg(feature: "blitz")]
pub fn remove(_key: ExplorerKey) {}

#[cfg(not(feature: "blitz"))]
pub fn remove(key: ExplorerKey) {
    let state = crate::state::write();
    if state.troops.army_empty_reveals.read((key.game_id, key.explorer_id)).is_none() {
        return;
    }
    state.troops.army_empty_reveals.write((key.game_id, key.explorer_id), None);
    let mut keys = array![];
    key.serialize(ref keys);
    TroopState::emit(
        TroopState::Event::RowDeleted(RowDeleted { version: 1, model: 'ArmyDiscovery', keys: keys.span() }),
    );
}
