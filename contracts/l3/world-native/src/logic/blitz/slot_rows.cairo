use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::events::{RowDeleted, RowSet};
use crate::stamina::StaminaTrait;
use crate::troops::{
    ArmySlot, ArmySlotAllocation, ArmySlotKey, ArmySlotRecord, ExplorerKey, ExplorerRecord, Stamina, StaminaSource,
    TroopSlotKey, Troops,
};

pub fn read(key: TroopSlotKey) -> Option<ArmySlot> {
    let record = crate::state::read().troops.troop_slots.read((key.game_id, key.structure_id, key.category, key.slot));
    if record.initialized {
        Some(record.value)
    } else {
        None
    }
}

fn write(key: TroopSlotKey, value: ArmySlot) {
    crate::state::write()
        .troops
        .troop_slots
        .write((key.game_id, key.structure_id, key.category, key.slot), ArmySlotRecord { initialized: true, value });
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    value.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            RowSet { version: 1, model: 'TroopSlot', keys: keys.span(), values: values.span() },
        ),
    );
}

fn key_for(key: ExplorerKey, home: u64, troops: Troops, slot: u8) -> TroopSlotKey {
    TroopSlotKey { game_id: key.game_id, structure_id: home, category: troops.category.into(), slot }
}

pub fn occupied(key: ExplorerKey, home: u64, troops: Troops, slot: u8) -> (TroopSlotKey, ArmySlot) {
    let typed = key_for(key, home, troops, slot);
    if let Some(value) = read(typed) {
        if value.explorer_id == key.explorer_id {
            return (typed, value);
        }
    }
    let value = move_day_slot(
        ArmySlotKey { game_id: key.game_id, structure_id: home, epoch: crate::logic::army_days::require(key), slot },
        typed,
    )
        .expect('missing army slot');
    assert!(value.explorer_id == key.explorer_id, "army slot occupant mismatch");
    (typed, value)
}

fn move_day_slot(day: ArmySlotKey, typed: TroopSlotKey) -> Option<ArmySlot> {
    let state = crate::state::write();
    let stored = (day.game_id, day.structure_id, day.epoch, day.slot);
    let record = state.troops.slots.read(stored);
    if !record.initialized {
        return None;
    }
    let held = read(typed);
    assert!(held.is_none() || held.unwrap().explorer_id == 0, "army slot occupied");
    state.troops.slots.write(stored, Default::default());
    let mut keys = array![];
    day.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            RowDeleted { version: 1, model: 'ArmySlot', keys: keys.span() },
        ),
    );
    write(typed, record.value);
    Some(record.value)
}

fn move_day_occupant(game_id: u32, home: u64, day: u64, slot: u8) {
    let stored = crate::state::read().troops.slots.read((game_id, home, day, slot));
    if !stored.initialized || stored.value.explorer_id == 0 {
        return;
    }
    let key = ExplorerKey { game_id, explorer_id: stored.value.explorer_id };
    let explorer = crate::logic::troops::explorer(key).expect('missing slot explorer');
    occupied(key, home, explorer.troops, slot);
}

pub fn occupy(key: ExplorerKey, allocation: ArmySlotAllocation, maximum: u64) {
    move_day_occupant(key.game_id, allocation.home, allocation.day, allocation.slot);
    let slot_key = TroopSlotKey {
        game_id: key.game_id,
        structure_id: allocation.home,
        category: allocation.category.into(),
        slot: allocation.slot,
    };
    let value = read(slot_key);
    assert!(value.is_none() || value.unwrap().explorer_id == 0, "army slot occupied");
    let mut stamina = match value {
        Some(value) => value.stamina,
        None => allocation.initial,
    };
    stamina.clamp(maximum);
    write(slot_key, ArmySlot { explorer_id: key.explorer_id, stamina });
}

pub fn store(slot_key: TroopSlotKey, held: ArmySlot, stamina: Stamina) {
    write(slot_key, ArmySlot { stamina, ..held });
}

pub fn vacate(slot_key: TroopSlotKey, stamina: Stamina, _oaths: u16) {
    write(slot_key, ArmySlot { explorer_id: 0, stamina });
}

pub fn kept_oaths(_game_id: u32, _allocation: ArmySlotAllocation) -> u16 {
    0
}

pub fn held_oaths(_key: ExplorerKey, _context: crate::commands::ExecutionContext) -> u16 {
    0
}

pub fn oaths_held_elsewhere(_key: ExplorerKey, _home: u64) -> u16 {
    0
}

pub fn take_refill(key: ExplorerKey, previous: ExplorerRecord) {
    let slot = match previous.troops.stamina {
        StaminaSource::Slot(slot) => slot,
        StaminaSource::Inline(_) => panic!("army has no slot"),
    };
    let slot_key = key_for(key, previous.owner, previous.troops, slot);
    let stored = (
        slot_key.game_id,
        slot_key.structure_id,
        slot_key.category,
        slot_key.slot,
        crate::logic::army_days::require(key),
    );
    let used = crate::state::read().troops.troop_slot_refills.read(stored);
    assert!(used < crate::fragments::STAMINA_REFILL_DAILY_LIMIT, "no refill left today");
    crate::state::write().troops.troop_slot_refills.write(stored, used + 1);
}
