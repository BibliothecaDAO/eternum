use starknet::storage::StorageMapReadAccess;
use crate::logic::slot_rows::{occupied, occupy, store, vacate};
use crate::stamina::{StaminaSourceTrait, StaminaTrait};
use crate::troops::{ExplorerKey, ExplorerRecord, ExplorerTroops, Stamina, StaminaRefill, StaminaSource, Troops};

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
                crate::clock::per_second(key.game_id, crate::oaths::regen_bonus_per_hour(progress.oaths).into())
                    .try_into()
                    .unwrap(),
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
    occupy(key, allocation, maximum);
    crate::logic::army_days::create(key, allocation.day);
    crate::logic::aspect_activity::record_first_allocation(
        crate::resources::ResourceKey { game_id: key.game_id, entity_id: allocation.home }, allocation.day,
    );
    StaminaSource::Slot(allocation.slot)
}

pub fn persist(key: ExplorerKey, previous: ExplorerRecord, mut troops: Troops) -> Troops {
    if let StaminaSource::Slot(slot) = previous.troops.stamina {
        let (slot_key, value) = occupied(key, previous.owner, previous.troops, slot);
        match troops.stamina {
            StaminaSource::Inline(stamina) => store(slot_key, value, stamina),
            StaminaSource::Slot(current) => assert!(current == slot, "army slot cannot change"),
        }
        troops.stamina = StaminaSource::Slot(slot);
    } else {
        troops.stamina.inline();
    }
    troops
}

pub fn release(key: ExplorerKey, explorer: ExplorerTroops, lost: bool, oaths: u16) {
    let previous = crate::state::read().troops.explorers.read((key.game_id, key.explorer_id));
    if let StaminaSource::Slot(slot) = previous.troops.stamina {
        let (slot_key, value) = occupied(key, previous.owner, previous.troops, slot);
        let mut stamina = value.stamina;
        if let StaminaSource::Inline(settled) = explorer.troops.stamina {
            stamina = settled;
        }
        if lost {
            stamina = Stamina { amount: 0, remainder: 0, ..stamina };
        }
        vacate(slot_key, stamina, oaths);
    }
}
