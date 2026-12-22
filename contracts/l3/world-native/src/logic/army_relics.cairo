use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::army_relics::{ArmyRelic, ArmyRelicEffect, ArmyRelicEffectKey, ArmyRelics, RelicCollected, RelicKind};
use crate::resources::ResourceKey;
use crate::troops::ExplorerKey;

pub fn read(key: ExplorerKey) -> ArmyRelics {
    let packed = crate::state::read().relics.army_relics.read((key.game_id, key.explorer_id));
    ArmyRelics {
        blade: (packed % 8).try_into().unwrap(),
        ward: (packed / 8 % 8).try_into().unwrap(),
        plunder: (packed / 64 % 8).try_into().unwrap(),
        stamina_regen: (packed / 512 % 8).try_into().unwrap(),
        antidote: (packed / 4096 % 8).try_into().unwrap(),
    }
}

pub fn write(key: ExplorerKey, loadout: ArmyRelics) {
    assert!(
        loadout.blade <= 5
            && loadout.ward <= 5
            && loadout.plunder <= 5
            && loadout.stamina_regen <= 5
            && loadout.antidote <= 5,
        "invalid relic rank",
    );
    let packed: u32 = loadout.blade.into()
        + Into::<u8, u32>::into(loadout.ward) * 8
        + Into::<u8, u32>::into(loadout.plunder) * 64
        + Into::<u8, u32>::into(loadout.stamina_regen) * 512
        + Into::<u8, u32>::into(loadout.antidote) * 4096;
    crate::state::write().relics.army_relics.write((key.game_id, key.explorer_id), packed);
    emit_row('ArmyRelics', key, loadout);
}

pub fn effect(key: ArmyRelicEffectKey) -> Option<ArmyRelicEffect> {
    crate::state::read()
        .relics
        .army_relic_effects
        .read((key.game_id, key.explorer_id, crate::army_relics::kind_id(key.kind)))
        .map(|value| {
            let (rank, expires_at) = value;
            ArmyRelicEffect { rank, expires_at }
        })
}

pub fn bonus(key: ExplorerKey, kind: RelicKind, timestamp: u64) -> u32 {
    match effect(ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind }) {
        Some(value) => if timestamp < value.expires_at {
            crate::army_relics::bonus_bps(kind, value.rank)
        } else {
            0
        },
        None => 0,
    }
}

pub fn take_from_straggler(
    key: ExplorerKey,
    army: crate::troops::ExplorerTroops,
    site: ResourceKey,
    context: crate::commands::ExecutionContext,
) {
    let row = crate::logic::expeditions::expedition_site(site).expect('missing expedition site');
    let coord = crate::troops::Coord { alt: row.alt, x: row.col, y: row.row };
    if row.category != crate::taxonomy::BEASTS_CATEGORY
        || crate::logic::expeditions::depth_at(site.game_id, coord) != crate::expeditions::HOLLOW {
        return;
    }
    let mut raw_root = context.raw_root;
    let seed = crate::random::game_root(ref raw_root, site.game_id);
    let odds = crate::logic::expedition_rules::stragglers_per_relic();
    let Some(relic) = crate::army_relics::straggler_relic(seed, crate::logic::expeditions::ring_at(coord), odds) else {
        return;
    };
    let regen_changed = collect(
        key, army.owner, site, relic, context.timestamp, context.rules.unbox().relic_seconds_per_rank,
    );
    if regen_changed {
        start_stamina_regen(key, army);
    }
}

fn collect(key: ExplorerKey, home: u64, site: ResourceKey, relic: ArmyRelic, now: u64, seconds_per_rank: u32) -> bool {
    let carried = read(key);
    let effect_key = ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind: relic.kind };
    let prior = effect(effect_key);
    let mut loadout = carried;
    let mut effect_after = prior;
    let (previous_rank, result_rank, outcome) = crate::army_relics::pickup(
        ref loadout, ref effect_after, relic, now, seconds_per_rank,
    );
    if loadout != carried {
        write(key, loadout);
    }
    let effect_changed = effect_after != prior;
    if effect_changed {
        write_effect(effect_key, effect_after);
    }
    crate::logic::stories::emit_entity_story(
        ResourceKey { game_id: key.game_id, entity_id: key.explorer_id },
        crate::logic::structures::owner(ResourceKey { game_id: key.game_id, entity_id: home }),
        crate::ownership::Story::RelicCollected(
            RelicCollected {
                explorer_id: key.explorer_id,
                site_id: site.entity_id,
                kind: relic.kind,
                found_rank: relic.rank,
                previous_rank,
                result_rank,
                outcome,
            },
        ),
        now,
    );
    effect_changed && relic.kind == RelicKind::StaminaRegen
}

pub fn activate(
    key: ExplorerKey, kind: RelicKind, expected_rank: u8, timestamp: u64, seconds_per_rank: u32,
) -> ArmyRelic {
    let mut loadout = read(key);
    let rank = crate::army_relics::rank_of(loadout, kind);
    assert!(rank != 0, "empty relic slot");
    assert!(rank == expected_rank, "relic slot changed");
    crate::army_relics::set_rank(ref loadout, kind, 0);
    write(key, loadout);
    let effect_key = ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind };
    let value = ArmyRelicEffect {
        rank, expires_at: timestamp + Into::<u32, u64>::into(seconds_per_rank) * rank.into(),
    };
    write_effect(effect_key, Some(value));
    ArmyRelic { kind, rank }
}

fn write_effect(key: ArmyRelicEffectKey, effect: Option<ArmyRelicEffect>) {
    let slot = (key.game_id, key.explorer_id, crate::army_relics::kind_id(key.kind));
    match effect {
        Some(value) => {
            crate::state::write().relics.army_relic_effects.write(slot, Some((value.rank, value.expires_at)));
            emit_row('ArmyRelicEffect', key, value);
        },
        None => {
            crate::state::write().relics.army_relic_effects.write(slot, None);
            delete_row('ArmyRelicEffect', key);
        },
    }
}

pub fn active_boost(key: ExplorerKey, kind: RelicKind, timestamp: u64) -> (u16, u32) {
    match effect(ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind }) {
        Some(value) => if timestamp < value.expires_at {
            (crate::army_relics::bonus_bps(kind, value.rank).try_into().unwrap(), value.expires_at.try_into().unwrap())
        } else {
            (0, 0)
        },
        None => (0, 0),
    }
}

pub fn combat_boosts(key: ExplorerKey, ref boosts: crate::troops::TroopBoosts, timestamp: u64) {
    boosts.incr_damage_dealt_percent_num += bonus(key, RelicKind::Blade, timestamp).try_into().unwrap();
    boosts.decr_damage_gotten_percent_num += bonus(key, RelicKind::Ward, timestamp).try_into().unwrap();
}

pub fn destroy(key: ExplorerKey) {
    if read(key) != Default::default() {
        crate::state::write().relics.army_relics.write((key.game_id, key.explorer_id), 0);
        delete_row('ArmyRelics', key);
    }
    for kind in crate::army_relics::RELIC_KINDS.span() {
        let effect_key = ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind: *kind };
        if effect(effect_key).is_some() {
            write_effect(effect_key, None);
        }
    }
}

fn emit_row<K, V, +Serde<K>, +Serde<V>, +Drop<K>, +Drop<V>>(model: felt252, key: K, value: V) {
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    value.serialize(ref values);
    ArmyRelicState::emit(
        ArmyRelicState::Event::RowSet(
            crate::events::RowSet { version: 1, model, keys: keys.span(), values: values.span() },
        ),
    );
}

fn delete_row<K, +Serde<K>, +Drop<K>>(model: felt252, key: K) {
    let mut keys = array![];
    key.serialize(ref keys);
    ArmyRelicState::emit(
        ArmyRelicState::Event::RowDeleted(crate::events::RowDeleted { version: 1, model, keys: keys.span() }),
    );
}

pub fn start_stamina_regen(key: ExplorerKey, settled: crate::troops::ExplorerTroops) {
    let stored = crate::logic::troops::explorer(key).expect('missing explorer');
    let army = crate::troops::ExplorerTroops {
        troops: crate::troops::Troops { boosts: stored.troops.boosts, ..settled.troops }, ..settled,
    };
    crate::logic::troops::TroopState::save(key, crate::troops::ExplorerRecordTrait::into_record(army));
}

pub fn stamina_regen_boost(key: ExplorerKey, settled_at: u64) -> (u16, u16) {
    let Some(active) = effect(
        ArmyRelicEffectKey { game_id: key.game_id, explorer_id: key.explorer_id, kind: RelicKind::StaminaRegen },
    ) else {
        return (0, 0);
    };
    if active.expires_at <= settled_at {
        return (0, 0);
    }
    (
        crate::army_relics::bonus_bps(RelicKind::StaminaRegen, active.rank).try_into().unwrap(),
        core::cmp::min(active.expires_at - settled_at, 65535).try_into().unwrap(),
    )
}

#[starknet::component]
pub mod ArmyRelicState {
    use starknet::Event as EventTrait;
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    pub struct Storage {
        #[flat]
        pub data: crate::state::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: crate::events::RowSet,
        RowDeleted: crate::events::RowDeleted,
    }
    pub fn emit(event: Event) {
        let mut keys = array![selector!("ArmyRelicEvent")];
        let mut data = array![];
        event.append_keys_and_data(ref keys, ref data);
        starknet::syscalls::emit_event_syscall(keys.span(), data.span()).unwrap();
    }
    #[embeddable_as(ViewsImpl)]
    pub impl Views<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::army_relics::IArmyRelics<ComponentState<TContractState>> {
        fn army_relics(
            self: @ComponentState<TContractState>, key: crate::troops::ExplorerKey,
        ) -> crate::army_relics::ArmyRelics {
            super::read(key)
        }
        fn army_relic_effect(
            self: @ComponentState<TContractState>, key: crate::army_relics::ArmyRelicEffectKey,
        ) -> Option<crate::army_relics::ArmyRelicEffect> {
            super::effect(key)
        }
    }
}
