use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::events::{RowDeleted, RowSet};
use crate::stamina::{StaminaSourceTrait, StaminaTrait};
use crate::troops::{
    ArmySlot, ArmySlotKey, ArmySlotRecord, ExplorerKey, ExplorerRecord, ExplorerTroops, Stamina, StaminaRefill,
    StaminaSource, TroopSlotKey, Troops,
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

fn occupied(key: ExplorerKey, home: u64, troops: Troops, slot: u8) -> (TroopSlotKey, ArmySlot) {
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

// Command arithmetic gets a transient bar; only persist writes it back, preserving the stored Slot tag.
pub fn resolve(key: ExplorerKey, mut explorer: ExplorerTroops, refill: Option<StaminaRefill>) -> ExplorerTroops {
    if let StaminaSource::Slot(slot) = explorer.troops.stamina {
        let (_, value) = occupied(key, explorer.owner, explorer.troops, slot);
        let mut stamina = value.stamina;
        if let Some(refill) = refill {
            let progress = crate::logic::progression::require(key);
            let maximum = crate::progression::stamina_max(
                crate::logic::progression::stamina_level(key),
                progress.oaths,
                explorer.troops.category,
                explorer.troops.tier,
                refill.stamina_config,
            );
            let (regen_bps, regen_seconds) = crate::logic::army_relics::stamina_regen_boost(
                key, stamina.settled_at.into(),
            );
            explorer.troops.boosts.incr_stamina_regen_percent_num = regen_bps;
            explorer.troops.boosts.incr_stamina_regen_seconds_left = regen_seconds;
            crate::logic::stamina_effects::refill(
                crate::resources::ResourceKey { game_id: key.game_id, entity_id: explorer.owner },
                explorer.coord,
                ref stamina,
                ref explorer.troops.boosts,
                maximum,
                10000,
                crate::oaths::regen_bonus_per_hour(progress.oaths),
                refill,
            );
            stamina.clamp(maximum);
        }
        explorer.troops.stamina = StaminaSource::Inline(stamina);
    }
    explorer
}

pub fn allocate(key: ExplorerKey, allocation: crate::troops::ArmySlotAllocation, maximum: u64) -> StaminaSource {
    assert!(allocation.slot < allocation.allowance, "army slot beyond allowance");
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
    crate::logic::army_days::create(key, allocation.day);
    crate::logic::aspect_activity::record_first_allocation(
        crate::resources::ResourceKey { game_id: key.game_id, entity_id: allocation.home }, allocation.day,
    );
    write(slot_key, ArmySlot { explorer_id: key.explorer_id, stamina });
    StaminaSource::Slot(allocation.slot)
}

pub fn persist(key: ExplorerKey, previous: ExplorerRecord, mut troops: Troops) -> Troops {
    if let StaminaSource::Slot(slot) = previous.troops.stamina {
        let (slot_key, mut value) = occupied(key, previous.owner, previous.troops, slot);
        match troops.stamina {
            StaminaSource::Inline(stamina) => {
                value.stamina = stamina;
                write(slot_key, value);
            },
            StaminaSource::Slot(current) => assert!(current == slot, "army slot cannot change"),
        }
        troops.stamina = StaminaSource::Slot(slot);
    } else {
        troops.stamina.inline();
    }
    troops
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

pub fn release(key: ExplorerKey, explorer: ExplorerTroops, lost: bool) {
    let previous = crate::state::read().troops.explorers.read((key.game_id, key.explorer_id));
    if let StaminaSource::Slot(slot) = previous.troops.stamina {
        let (slot_key, mut value) = occupied(key, previous.owner, previous.troops, slot);
        if let StaminaSource::Inline(stamina) = explorer.troops.stamina {
            value.stamina = stamina;
        }
        if lost {
            value.stamina = Stamina { amount: 0, remainder: 0, ..value.stamina };
        }
        value.explorer_id = 0;
        write(slot_key, value);
    }
}
