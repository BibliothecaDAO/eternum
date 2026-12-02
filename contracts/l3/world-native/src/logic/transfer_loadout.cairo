use crate::army_relics::ArmyRelicEffectKey;
use crate::guards::{Guard, GuardKey};
use crate::troop_management::{Army, GuardSlot, TransferTroopsCommand};
use crate::troops::ExplorerKey;

pub fn commitment(game_id: u32, command: TransferTroopsCommand, timestamp: u64) -> felt252 {
    if !crate::rules::DEEP_IN_PLAY || !command.expected_source_ends {
        return 0;
    }
    let mut values = array![];
    match (command.source, command.target) {
        (
            Army::Explorer(source), Army::Explorer(target),
        ) => {
            append_army(ref values, ExplorerKey { game_id, explorer_id: source }, timestamp);
            append_training(ref values, ExplorerKey { game_id, explorer_id: source });
            append_training(ref values, ExplorerKey { game_id, explorer_id: target });
        },
        (
            Army::Explorer(source), Army::Guard(target),
        ) => {
            if !crate::logic::deep_garrisons::is_site(game_id, target.structure_id) {
                return 0;
            }
            append_army(ref values, ExplorerKey { game_id, explorer_id: source }, timestamp);
            if !command.expected_target_empty {
                append_guard(ref values, guard(game_id, target), timestamp);
            }
        },
        (
            Army::Guard(source), Army::Explorer(_),
        ) => {
            if !crate::logic::deep_garrisons::is_site(game_id, source.structure_id) {
                return 0;
            }
            append_guard(ref values, guard(game_id, source), timestamp);
        },
        _ => { return 0; },
    }
    core::poseidon::poseidon_hash_span(values.span())
}

fn append_army(ref values: Array<felt252>, key: ExplorerKey, timestamp: u64) {
    values.append(crate::logic::progression::require(key).oaths.into());
    let carried = crate::logic::army_relics::read(key);
    for id in 0_u8..crate::army_relics::RELIC_KIND_COUNT {
        let kind = crate::army_relics::kind_at(id);
        let active = crate::logic::army_relics::effect(
            ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind },
        )
            .unwrap_or(Default::default());
        values.append(crate::army_relics::rank_of(carried, kind).into());
        append_effect(ref values, active.rank, active.expires_at, timestamp);
    }
}

fn append_training(ref values: Array<felt252>, key: ExplorerKey) {
    let training = crate::logic::progression::require(key);
    values.append(training.logistics.into());
    values.append(training.oath_slots.into());
}

fn append_guard(ref values: Array<felt252>, guard: Guard, timestamp: u64) {
    let boosts = guard.troops.boosts;
    values.append(guard.oaths.into());
    let blade: u32 = boosts.incr_damage_dealt_percent_num.into();
    let ward: u32 = boosts.decr_damage_gotten_percent_num.into();
    append_effect(
        ref values,
        (blade / crate::rules::RELIC_BLADE_BPS).try_into().unwrap(),
        boosts.incr_damage_dealt_end_at.into(),
        timestamp,
    );
    append_effect(
        ref values,
        (ward / crate::rules::RELIC_WARD_BPS).try_into().unwrap(),
        boosts.decr_damage_gotten_end_at.into(),
        timestamp,
    );
    append_effect(ref values, guard.antidote.rank, guard.antidote.expires_at, timestamp);
}

fn append_effect(ref values: Array<felt252>, rank: u8, expires_at: u64, timestamp: u64) {
    if rank != 0 && timestamp < expires_at {
        values.append(rank.into());
        values.append(expires_at.into());
    } else {
        values.append(0);
        values.append(0);
    }
}

fn guard(game_id: u32, slot: GuardSlot) -> Guard {
    crate::logic::guards::guard(GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot })
}
