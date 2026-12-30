use core::dict::Felt252Dict;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::race::{AspectHyperstructure, AspectKey, RaceGoal, RaceMember, RaceResult};
use crate::resources::ResourceKey;

#[cfg(feature: "blitz")]
pub fn rules() -> RaceGoal {
    panic!("this family has no race")
}

#[cfg(not(feature: "blitz"))]
pub fn rules() -> RaceGoal {
    crate::balance::race::RACE_GOAL
}

pub fn member(key: ResourceKey) -> RaceMember {
    let (glory, contribution) = crate::state::read().season.race_members.read((key.game_id, key.entity_id));
    RaceMember { glory, contribution }
}

pub fn hyperstructure(key: AspectKey) -> AspectHyperstructure {
    assert!(key.aspect >= 1 && key.aspect <= 4, "invalid Aspect");
    let state = crate::state::read();
    AspectHyperstructure { height: state.season.aspect_heights.read((key.game_id, key.aspect)) }
}

pub fn result(game_id: u32) -> Option<RaceResult> {
    crate::state::read()
        .season
        .race_winners
        .read(game_id)
        .map(
            |winner| {
                let game = crate::logic::game::game(game_id);
                RaceResult {
                    winner: if winner == 0 {
                        None
                    } else {
                        Some(winner)
                    },
                    ended_at: game.end_at,
                    scheduled_end_at: game.scheduled_end_at,
                }
            },
        )
}

#[cfg(feature: "blitz")]
fn initialize(_game_id: u32) {}

#[cfg(not(feature: "blitz"))]
fn initialize(game_id: u32) {
    validate_game(game_id);
    for aspect in 1_u8..5 {
        let key = AspectKey { game_id, aspect };
        emit('AspectHyperstructure', key, hyperstructure(key));
    }
}

fn validate_game(game_id: u32) {
    let game = crate::logic::game::game(game_id);
    let unit: u64 = crate::clock::day_unit_seconds(game).into();
    let duration = rules().season_days / crate::days::DAYS_PER_BAG * crate::days::UNITS_PER_BAG * unit;
    assert!(game.scheduled_end_at - game.start_main_at <= duration, "race exceeds season day limit");
}


#[derive(Destruct)]
pub struct DeepRace {
    game_id: u32,
    finish_height: u32,
    heights: Felt252Dict<u32>,
    raised: Array<u8>,
    contribution: Felt252Dict<u128>,
    homes: Array<u64>,
    finishers: Array<u8>,
    past_goal: Felt252Dict<u32>,
}

#[generate_trait]
pub impl DeepRaceImpl of DeepRaceTrait {
    fn load(game_id: u32) -> DeepRace {
        let mut heights: Felt252Dict<u32> = Default::default();
        for aspect in 1_u8..5 {
            heights.insert(aspect.into(), hyperstructure(AspectKey { game_id, aspect }).height);
        }
        DeepRace {
            game_id,
            finish_height: rules().height,
            heights,
            raised: array![],
            contribution: Default::default(),
            homes: array![],
            finishers: array![],
            past_goal: Default::default(),
        }
    }

    fn build_archive(ref self: DeepRace, aspect: u8, shares: Span<crate::deep::DeepShare>, amount: u32) -> Span<u128> {
        let height: u128 = self.build(aspect, amount).into();
        crate::race::split_payment(height * crate::rules::RESOURCE_PRECISION, shares)
    }

    fn contribute(ref self: DeepRace, home: u64, contribution: u128) {
        if contribution == 0 {
            return;
        }
        let key: felt252 = home.into();
        let built = self.contribution.get(key);
        if built == 0 {
            self.homes.append(home);
        }
        self.contribution.insert(key, built + contribution);
    }

    fn heights(ref self: DeepRace) -> Span<u32> {
        let mut heights = array![];
        for aspect in 1_u8..5 {
            heights.append(self.heights.get(aspect.into()));
        }
        heights.span()
    }

    fn finish_tick(ref self: DeepRace, heart_holder: u8, boundary: u64) -> bool {
        if self.finishers.is_empty() {
            return false;
        }
        finish(self.game_id, Some(self.winner(heart_holder)), boundary);
        true
    }

    fn winner(ref self: DeepRace, heart_holder: u8) -> u8 {
        let mut winner = *self.finishers.at(0);
        let mut best = self.past_goal.get(winner.into());
        for finisher in self.finishers.span() {
            let past = self.past_goal.get((*finisher).into());
            if past > best || (past == best && *finisher == heart_holder) {
                winner = *finisher;
                best = past;
            }
        }
        winner
    }

    fn flush(ref self: DeepRace) {
        let game_id = self.game_id;
        for aspect in self.raised.span() {
            let key = AspectKey { game_id, aspect: *aspect };
            let height = self.heights.get((*aspect).into());
            crate::state::write().season.aspect_heights.write((game_id, *aspect), height);
            emit('AspectHyperstructure', key, AspectHyperstructure { height });
        }
        for home in self.homes.span() {
            crate::logic::glory::credit(
                ResourceKey { game_id, entity_id: *home }, 0, 0, self.contribution.get((*home).into()),
            );
        }
    }

    fn build(ref self: DeepRace, aspect: u8, amount: u32) -> u32 {
        let before = self.heights.get(aspect.into());
        let height = before + core::cmp::min(amount, self.finish_height - before);
        let past = self.past_goal.get(aspect.into()) + before + amount - height;
        self.past_goal.insert(aspect.into(), past);
        if height == before {
            return 0;
        }
        let mut raised = true;
        for value in self.raised.span() {
            if *value == aspect {
                raised = false;
            }
        }
        if raised {
            self.raised.append(aspect);
        }
        self.heights.insert(aspect.into(), height);
        if height == self.finish_height {
            self.finishers.append(aspect);
        }
        height - before
    }
}

#[cfg(feature: "blitz")]
pub fn finish_expired(_game_id: u32, _timestamp: u64) {}

#[cfg(not(feature: "blitz"))]
pub fn finish_expired(game_id: u32, timestamp: u64) {
    if result(game_id).is_some() {
        return;
    }
    let game = crate::logic::game::game(game_id);
    if timestamp >= game.end_at {
        finish(game_id, None, game.end_at);
    }
}

fn finish(game_id: u32, winner: Option<u8>, timestamp: u64) {
    assert!(result(game_id).is_none(), "race already finished");
    let mut game = crate::logic::game::game(game_id);
    assert!(timestamp <= game.end_at, "race finish after season");
    game.end_at = timestamp;
    crate::logic::game::write_game(game_id, game);
    crate::state::write().season.race_winners.write(game_id, Some(winner.unwrap_or(0)));
    emit('RaceResult', game_id, result(game_id).unwrap());
}

pub fn emit<K, V, +Serde<K>, +Serde<V>, +Drop<K>, +Drop<V>>(model: felt252, key: K, value: V) {
    let mut keys = array![];
    let mut values = array![];
    key.serialize(ref keys);
    value.serialize(ref values);
    RaceState::emit(
        RaceState::Event::RowSet(crate::events::RowSet { version: 1, model, keys: keys.span(), values: values.span() }),
    );
}

#[starknet::component]
pub mod RaceState {
    use starknet::Event as EventTrait;
    #[storage]
    pub struct Storage {}
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: crate::events::RowSet,
    }
    pub fn emit(event: Event) {
        let mut keys = array![selector!("RaceEvent")];
        let mut data = array![];
        event.append_keys_and_data(ref keys, ref data);
        starknet::syscalls::emit_event_syscall(keys.span(), data.span()).unwrap();
    }
    #[embeddable_as(RaceImpl)]
    pub impl Race<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::race::IRace<ComponentState<TContractState>> {
        fn initialize_race(ref self: ComponentState<TContractState>, game_id: u32) {
            super::initialize(game_id);
        }
        fn race_member(
            self: @ComponentState<TContractState>, key: crate::resources::ResourceKey,
        ) -> crate::race::RaceMember {
            super::member(key)
        }
        fn aspect_hyperstructure(
            self: @ComponentState<TContractState>, key: crate::race::AspectKey,
        ) -> crate::race::AspectHyperstructure {
            super::hyperstructure(key)
        }
        fn race_result(self: @ComponentState<TContractState>, game_id: u32) -> Option<crate::race::RaceResult> {
            super::result(game_id)
        }
    }
    #[embeddable_as(DeepCapturesImpl)]
    pub impl DeepCaptures<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::deep::IDeepCaptures<ComponentState<TContractState>> {
        fn capture_deep_guard(
            ref self: ComponentState<TContractState>, taken: crate::deep::DeepCapture, timestamp: u64,
        ) {
            crate::logic::deep_garrisons::capture(taken, timestamp);
        }
    }
    #[embeddable_as(DeepTicksImpl)]
    pub impl DeepTicks<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::deep::IDeepTicks<ComponentState<TContractState>> {
        fn settle_deep(
            ref self: ComponentState<TContractState>, game_id: u32, context: crate::commands::ActionContext,
        ) {
            crate::logic::deep_ticks::settle(game_id, crate::commands::execution_context(game_id, context));
        }
    }
}
