use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::events::RowSet;
use crate::stamina::{StaminaSourceTrait, StaminaTrait};
use crate::troops::{
    ArmySlot, ArmySlotKey, ArmySlotRecord, ExplorerKey, ExplorerRecord, ExplorerTroops, Stamina, StaminaRefill,
    StaminaSource, Troops,
};

pub fn read(key: ArmySlotKey) -> Option<ArmySlot> {
    let record = crate::state::read().troops.slots.read((key.game_id, key.structure_id, key.epoch, key.slot));
    if record.initialized {
        Some(record.value)
    } else {
        None
    }
}

fn write(key: ArmySlotKey, value: ArmySlot) {
    crate::state::write()
        .troops
        .slots
        .write((key.game_id, key.structure_id, key.epoch, key.slot), ArmySlotRecord { initialized: true, value });
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    value.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            RowSet { version: 1, model: 'ArmySlot', keys: keys.span(), values: values.span() },
        ),
    );
}

fn key_for(key: ExplorerKey, home: u64, slot: u8) -> ArmySlotKey {
    ArmySlotKey { game_id: key.game_id, structure_id: home, epoch: crate::logic::army_days::require(key), slot }
}

fn occupied(key: ArmySlotKey, explorer_id: u64) -> ArmySlot {
    let slot = read(key).expect('missing army slot');
    assert!(slot.explorer_id == explorer_id, "army slot occupant mismatch");
    slot
}

// Command arithmetic gets a transient bar; only persist writes it back, preserving the stored Slot tag.
pub fn resolve(key: ExplorerKey, mut explorer: ExplorerTroops, refill: Option<StaminaRefill>) -> ExplorerTroops {
    if let StaminaSource::Slot(slot) = explorer.troops.stamina {
        let slot_key = key_for(key, explorer.owner, slot);
        let mut stamina = occupied(slot_key, key.explorer_id).stamina;
        if let Some(refill) = refill {
            let progress = crate::logic::progression::require(key);
            let maximum = crate::progression::stamina_max(progress, explorer.troops.category, refill.stamina_config);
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

pub fn allocate(
    key: ExplorerKey, home: u64, epoch: u64, allowance: u8, slot: u8, initial: Stamina, maximum: u64,
) -> StaminaSource {
    assert!(slot < allowance, "army slot beyond allowance");
    let slot_key = ArmySlotKey { game_id: key.game_id, structure_id: home, epoch, slot };
    let value = read(slot_key);
    assert!(value.is_none() || value.unwrap().explorer_id == 0, "army slot occupied");
    let mut stamina = match value {
        Some(value) => value.stamina,
        None => initial,
    };
    stamina.clamp(maximum);
    crate::logic::army_days::create(key, epoch);
    crate::logic::aspect_activity::record_first_allocation(
        crate::resources::ResourceKey { game_id: key.game_id, entity_id: home }, epoch, allowance,
    );
    write(slot_key, ArmySlot { explorer_id: key.explorer_id, stamina });
    StaminaSource::Slot(slot)
}

pub fn persist(key: ExplorerKey, previous: ExplorerRecord, mut troops: Troops) -> Troops {
    if let StaminaSource::Slot(slot) = previous.troops.stamina {
        let slot_key = key_for(key, previous.owner, slot);
        let mut value = occupied(slot_key, key.explorer_id);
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

pub fn take_refill(key: ExplorerKey, previous: ExplorerRecord) -> u8 {
    let slot = match previous.troops.stamina {
        StaminaSource::Slot(slot) => slot,
        StaminaSource::Inline(_) => panic!("army has no slot"),
    };
    let slot_key = key_for(key, previous.owner, slot);
    let stored = (slot_key.game_id, slot_key.structure_id, slot_key.epoch, slot_key.slot);
    let used = crate::state::read().troops.slot_refills.read(stored);
    let percent = crate::fragments::stamina_refill_percent(used);
    assert!(percent != 0, "no refill left today");
    crate::state::write().troops.slot_refills.write(stored, used + 1);
    let mut keys = array![];
    slot_key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            RowSet {
                version: 1, model: 'ArmySlotRefills', keys: keys.span(), values: array![(used + 1).into()].span(),
            },
        ),
    );
    percent
}

pub fn release(key: ExplorerKey, explorer: ExplorerTroops) {
    let previous = crate::state::read().troops.explorers.read((key.game_id, key.explorer_id));
    if let StaminaSource::Slot(slot) = previous.troops.stamina {
        let slot_key = key_for(key, previous.owner, slot);
        let mut value = occupied(slot_key, key.explorer_id);
        if let StaminaSource::Inline(stamina) = explorer.troops.stamina {
            value.stamina = stamina;
        }
        value.explorer_id = 0;
        write(slot_key, value);
    }
}
