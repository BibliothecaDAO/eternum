use starknet::Event;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::boons::{BOON_KINDS, BoonDay, BoonDayKey, BoonKind, SentBane};

const DIGIT: u64 = 8;

pub fn on_day(key: BoonDayKey) -> BoonDay {
    let mut stored = stored(key);
    let boon = kind_of(stored % DIGIT);
    let mut banes = array![];
    for sender in 1_u8..5 {
        stored /= DIGIT;
        if let Some(kind) = kind_of(stored % DIGIT) {
            banes.append(SentBane { kind, sender });
        }
    }
    BoonDay { boon, banes: banes.span() }
}

pub fn bless(key: BoonDayKey, kind: BoonKind) {
    assert!(on_day(key).boon.is_none(), "this Aspect already has a Boon that day");
    write(key, stored(key) + digit_of(kind));
}

pub fn curse(key: BoonDayKey, bane: SentBane) {
    let mut place = 1;
    for _ in 0..bane.sender {
        place *= DIGIT;
    }
    assert!(stored(key) / place % DIGIT == 0, "this Aspect already sent a Bane that day");
    write(key, stored(key) + digit_of(bane.kind) * place);
}

fn stored(key: BoonDayKey) -> u64 {
    crate::state::read().banes.boon_days.read((key.game_id, key.aspect, key.day))
}

fn write(key: BoonDayKey, value: u64) {
    crate::state::write().banes.boon_days.write((key.game_id, key.aspect, key.day), value);
    emit('BoonDay', key, on_day(key));
}

fn kind_of(digit: u64) -> Option<BoonKind> {
    if digit == 0 {
        return None;
    }
    Some(*BOON_KINDS.span().at((digit - 1).try_into().unwrap()))
}

fn digit_of(kind: BoonKind) -> u64 {
    match kind {
        BoonKind::Traveller => 1,
        BoonKind::Hunter => 2,
        BoonKind::Worker => 3,
        BoonKind::Warrior => 4,
    }
}

pub fn emit<K, V, +Serde<K>, +Serde<V>, +Drop<K>, +Drop<V>>(model: felt252, key: K, value: V) {
    let mut keys = array![];
    let mut values = array![];
    key.serialize(ref keys);
    value.serialize(ref values);
    let event = BoonState::Event::RowSet(
        crate::events::RowSet { version: 1, model, keys: keys.span(), values: values.span() },
    );
    let mut event_keys = array![selector!("BaneEvent")];
    let mut data = array![];
    event.append_keys_and_data(ref event_keys, ref data);
    starknet::syscalls::emit_event_syscall(event_keys.span(), data.span()).unwrap();
}

#[starknet::component]
pub mod BoonState {
    use crate::boons::{BoonWindow, RateWindow};
    use crate::resources::ResourceKey;

    #[storage]
    pub struct Storage {}
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: crate::events::RowSet,
    }
    #[embeddable_as(EffectsImpl)]
    pub impl Effects<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::boons::IBoonEffects<ComponentState<TContractState>> {
        fn traveller_windows(
            self: @ComponentState<TContractState>, home: ResourceKey, from: u64, until: u64,
        ) -> Span<BoonWindow> {
            crate::logic::boon_effects::read_windows(home, crate::boons::BoonKind::Traveller, from, until)
        }
        fn worker_rates(
            self: @ComponentState<TContractState>, home: ResourceKey, resource_types: Span<u8>, from: u64, until: u64,
        ) -> Span<Span<RateWindow>> {
            crate::logic::boon_effects::read_worker_rates(home, resource_types, from, until)
        }
    }
}
