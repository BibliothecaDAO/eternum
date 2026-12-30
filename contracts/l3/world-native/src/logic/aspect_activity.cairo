use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::resources::ResourceKey;

pub fn record_first_allocation(home: ResourceKey, day: u64) {
    if !crate::rules::DAYS_IN_PLAY {
        return;
    }
    let state = crate::state::write();
    if state.troops.home_active_days.read((home.game_id, home.entity_id)) == day + 1 {
        return;
    }
    state.troops.home_active_days.write((home.game_id, home.entity_id), day + 1);
    let aspect = crate::logic::aspects::home_aspect(home);
    let key = (home.game_id, aspect, day);
    let active = state.troops.aspect_activity.read(key) + 1;
    state.troops.aspect_activity.write(key, active);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1,
                model: 'AspectActivity',
                keys: array![home.game_id.into(), aspect.into(), day.into()].span(),
                values: array![active.into()].span(),
            },
        ),
    );
}
