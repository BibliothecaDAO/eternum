use starknet::storage::StorageMapReadAccess;
use crate::guards::{Guard, GuardKey};
use crate::stamina::StaminaSourceTrait;

pub fn guard(key: GuardKey) -> Guard {
    let state = crate::state::read();
    assert!(key.slot < 4, "invalid guard slot");
    state.guards.guards.read((key.game_id, key.structure_id, key.slot))
}

pub fn add_troops(
    key: GuardKey,
    ref guard: Guard,
    incoming: crate::troops::Troops,
    amount: u128,
    home: crate::structures::Structure,
    rules: crate::rules::SliceRules,
    timestamp: u64,
    reset_stamina: bool,
) {
    assert!(key.slot < home.base.troop_max_guard_count, "invalid guard slot");
    let empty = guard.troops.count == 0;
    let tick = timestamp / rules.tick_config.armies_tick_in_seconds;
    if empty {
        if guard.destroyed_tick != 0 {
            let seconds: u64 = rules.troop_limit_config.guard_resurrection_delay.into();
            let duration = rules.tick_config.armies_tick_in_seconds;
            let delay = seconds / duration + if seconds % duration == 0 {
                0
            } else {
                1
            };
            assert!(tick >= Into::<u32, u64>::into(guard.destroyed_tick) + delay, "guard resurrection delay");
        }
        guard.troops.category = incoming.category;
        guard.troops.tier = incoming.tier;
    } else {
        crate::troop_management::assert_matching(incoming, guard.troops);
    }
    crate::troop_management::refill(ref guard.troops, rules, timestamp);
    if empty {
        guard.troops.stamina.set_amount(0);
    }
    if reset_stamina {
        guard.troops.stamina.revert_initial_amount(rules.troop_stamina_config, timestamp);
    }
    guard.troops.count += amount;
    crate::troop_management::assert_size(guard.troops, home.base.level, rules);
}

pub mod GuardState {
    use starknet::Event as EventTrait;
    use starknet::storage::StorageMapWriteAccess;
    use crate::events::{RowDeleted, RowSet};
    use crate::guards::{Guard, GuardKey};
    use crate::resources::ResourceKey;

    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: RowSet,
        RowDeleted: RowDeleted,
    }

    pub fn save(key: GuardKey, mut guard: Guard) {
        if guard.troops.count == 0 {
            guard.antidote = Default::default();
            crate::logic::boss_powers::remove_guard(key);
        }
        let state = crate::state::write();
        if crate::logic::guards::guard(key) == guard {
            return;
        }
        state.guards.guards.write((key.game_id, key.structure_id, key.slot), guard);
        let mut keys = array![];
        key.serialize(ref keys);
        let mut values = array![];
        guard.serialize(ref values);
        if guard == Default::default() {
            emit(Event::RowDeleted(RowDeleted { version: 1, model: 'Guard', keys: keys.span() }));
        } else {
            emit(Event::RowSet(RowSet { version: 1, model: 'Guard', keys: keys.span(), values: values.span() }));
        }
    }
    pub fn reset(key: ResourceKey) {
        for slot in 0_u8..4 {
            save(GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot }, Default::default());
        }
    }
    // Attack the highest occupied functional slot first; Delta is slot zero.
    pub fn next(key: ResourceKey, maximum: u8) -> Option<GuardKey> {
        assert!(maximum <= 4, "invalid guard slot limit");
        let mut counts = array![];
        for slot in 0..maximum {
            counts
                .append(
                    crate::logic::guards::guard(GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot })
                        .troops
                        .count,
                );
        }
        next_slot(counts.span()).map(|slot| GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot })
    }

    pub fn next_slot(counts: Span<u128>) -> Option<u8> {
        assert!(counts.len() <= 4, "invalid guard slot limit");
        let mut slot = counts.len();
        while slot != 0 {
            slot -= 1;
            if *counts.at(slot) != 0 {
                return Some(slot.try_into().unwrap());
            }
        }
        None
    }

    pub fn emit(event: Event) {
        let mut keys = array![selector!("GuardEvent")];
        let mut data = array![];
        event.append_keys_and_data(ref keys, ref data);
        starknet::syscalls::emit_event_syscall(keys.span(), data.span()).unwrap();
    }
}
