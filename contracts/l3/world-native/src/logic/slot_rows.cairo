use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::events::RowSet;
use crate::stamina::StaminaTrait;
use crate::troops::{
    ArmySlotAllocation, ExplorerKey, ExplorerRecord, RealmSlot, RealmSlotKey, Stamina, StaminaSource, Troops,
};

pub fn read(key: RealmSlotKey) -> Option<RealmSlot> {
    crate::state::read().troops.realm_slots.read((key.game_id, key.structure_id, key.slot))
}

fn write(key: RealmSlotKey, value: RealmSlot) {
    crate::state::write().troops.realm_slots.write((key.game_id, key.structure_id, key.slot), Some(value));
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    value.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            RowSet { version: 1, model: 'RealmSlot', keys: keys.span(), values: values.span() },
        ),
    );
}

pub fn occupied(key: ExplorerKey, home: u64, _troops: Troops, slot: u8) -> (RealmSlotKey, RealmSlot) {
    let slot_key = RealmSlotKey { game_id: key.game_id, structure_id: home, slot };
    let value = read(slot_key).expect('missing army slot');
    assert!(value.explorer_id == key.explorer_id, "army slot occupant mismatch");
    (slot_key, value)
}

pub fn occupy(key: ExplorerKey, allocation: ArmySlotAllocation, maximum: u64) {
    let slot_key = allocated_key(key.game_id, allocation);
    if let Some(value) = read(slot_key) {
        assert!(value.explorer_id == 0, "army slot occupied");
    }
    let fresh = RealmSlot {
        explorer_id: 0,
        stamina: Stamina { amount: maximum, remainder: 0, ..allocation.initial },
        day: allocation.day,
        refills: 0,
        oaths: 0,
    };
    let mut value = used_today(slot_key, allocation.day).unwrap_or(fresh);
    value.stamina.clamp(maximum);
    write(slot_key, RealmSlot { explorer_id: key.explorer_id, oaths: 0, ..value });
}

pub fn store(slot_key: RealmSlotKey, held: RealmSlot, stamina: Stamina) {
    write(slot_key, RealmSlot { stamina, ..held });
}

pub fn vacate(slot_key: RealmSlotKey, stamina: Stamina, oaths: u16) {
    write(slot_key, RealmSlot { explorer_id: 0, stamina, oaths, ..read(slot_key).expect('missing army slot') });
}

pub fn kept_oaths(game_id: u32, allocation: ArmySlotAllocation) -> u16 {
    match used_today(allocated_key(game_id, allocation), allocation.day) {
        Some(value) => value.oaths,
        None => 0,
    }
}

pub fn held_oaths(key: ExplorerKey, _context: crate::commands::ExecutionContext) -> u16 {
    crate::logic::progression::require(key).oaths
}

pub fn oaths_held_elsewhere(key: ExplorerKey, home: u64) -> u16 {
    let today = crate::logic::army_days::require(key);
    let mut oaths = crate::logic::deep_garrisons::oaths_held(
        crate::resources::ResourceKey { game_id: key.game_id, entity_id: home }, today,
    );
    for slot in 0..crate::troops::most_armies(crate::balance::rules::TROOP_LIMIT_CONFIG) {
        if let Some(place) = used_today(RealmSlotKey { game_id: key.game_id, structure_id: home, slot }, today) {
            oaths = oaths | place_oaths(key, place);
        }
    }
    oaths
}

fn place_oaths(key: ExplorerKey, place: RealmSlot) -> u16 {
    if place.explorer_id == 0 {
        place.oaths
    } else if place.explorer_id == key.explorer_id {
        0
    } else {
        crate::logic::progression::require(ExplorerKey { explorer_id: place.explorer_id, ..key }).oaths
    }
}

pub fn take_refill(key: ExplorerKey, previous: ExplorerRecord) {
    let slot = match previous.troops.stamina {
        StaminaSource::Slot(slot) => slot,
        StaminaSource::Inline(_) => panic!("army has no slot"),
    };
    let (slot_key, value) = occupied(key, previous.owner, previous.troops, slot);
    assert!(value.refills < crate::fragments::STAMINA_REFILL_DAILY_LIMIT, "no refill left today");
    write(slot_key, RealmSlot { refills: value.refills + 1, ..value });
}

fn allocated_key(game_id: u32, allocation: ArmySlotAllocation) -> RealmSlotKey {
    RealmSlotKey { game_id, structure_id: allocation.home, slot: allocation.slot }
}

fn used_today(slot_key: RealmSlotKey, today: u64) -> Option<RealmSlot> {
    match read(slot_key) {
        Some(value) => if value.day == today {
            Some(value)
        } else {
            None
        },
        None => None,
    }
}
