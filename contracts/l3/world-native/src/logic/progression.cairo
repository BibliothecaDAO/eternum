use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
pub use crate::logic::slot_rows::held_oaths;
use crate::progression::ArmyProgress;
use crate::troops::ExplorerKey;


#[inline(never)]
pub fn read(key: ExplorerKey) -> Option<ArmyProgress> {
    crate::state::read().troops.progress.read((key.game_id, key.explorer_id))
}

#[inline(never)]
pub fn require(key: ExplorerKey) -> ArmyProgress {
    read(key).expect('missing army progress')
}

pub fn create(key: ExplorerKey, home: crate::resources::ResourceKey, oaths: u16) -> ArmyProgress {
    assert!(read(key).is_none(), "army progress already exists");
    let progress = ArmyProgress {
        oaths, ..crate::progression::trained(crate::logic::research::level(home, crate::research::OATH_SLOTS_RESEARCH)),
    };
    write(key, progress);
    write_stamina_level(key, crate::logic::research::level(home, crate::research::STAMINA_RESEARCH));
    progress
}

pub fn stamina_level(key: ExplorerKey) -> u16 {
    crate::state::read().troops.stamina_levels.read((key.game_id, key.explorer_id))
}

fn write_stamina_level(key: ExplorerKey, level: u16) {
    if level == 0 {
        return;
    }
    crate::state::write().troops.stamina_levels.write((key.game_id, key.explorer_id), level);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'ArmyStamina', keys: keys.span(), values: array![level.into()].span(),
            },
        ),
    );
}

fn delete_stamina_level(key: ExplorerKey) {
    if stamina_level(key) == 0 {
        return;
    }
    crate::state::write().troops.stamina_levels.write((key.game_id, key.explorer_id), 0);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'ArmyStamina', keys: keys.span() },
        ),
    );
}

pub fn give_up_oaths(key: ExplorerKey) {
    write(key, ArmyProgress { oaths: 0, ..require(key) });
}

#[inline(never)]
pub fn write(key: ExplorerKey, progress: ArmyProgress) {
    crate::state::write().troops.progress.write((key.game_id, key.explorer_id), Some(progress));
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    progress.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'ArmyProgress', keys: keys.span(), values: values.span() },
        ),
    );
}

pub fn destroy(key: ExplorerKey) {
    require(key);
    delete_stamina_level(key);
    crate::state::write().troops.progress.write((key.game_id, key.explorer_id), None);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'ArmyProgress', keys: keys.span() },
        ),
    );
}

pub fn stamina_max(
    key: ExplorerKey,
    category: crate::troops::TroopType,
    tier: crate::troops::TroopTier,
    rules: crate::rules::TroopStaminaConfig,
) -> u64 {
    match read(key) {
        Some(progress) => crate::progression::stamina_max(stamina_level(key), progress.oaths, category, tier, rules),
        None => crate::stamina::StaminaImpl::max(category, tier, rules),
    }
}
