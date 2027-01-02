#[starknet::contract]
pub mod PrizesLogic {
    use starknet::ContractAddress;
    use crate::events::RowSet;
    use crate::geometry::tile_key;
    use crate::logic::lords::LordsState;
    use crate::logic::race::RaceState;
    use crate::logic::release::ReleaseState;
    use crate::map::{BIOME_SCALE, BYTE_RANGE};
    use crate::resources::ResourceKey;
    use crate::troops::Coord;

    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    impl LifeInternal = ReleaseState::InternalImpl<ContractState>;
    component!(path: LordsState, storage: relics, event: RelicEvent);
    #[abi(embed_v0)]
    impl Lords = LordsState::LordsImpl<ContractState>;
    impl LordsInternal = LordsState::InternalImpl<ContractState>;
    component!(path: RaceState, storage: race, event: RaceEvent);
    #[abi(embed_v0)]
    impl DeepTicks = RaceState::DeepTicksImpl<ContractState>;
    #[abi(embed_v0)]
    impl DeepCaptures = RaceState::DeepCapturesImpl<ContractState>;
    #[abi(embed_v0)]
    impl Calendar of crate::days::ICalendar<ContractState> {
        fn day_at(self: @ContractState, game: crate::game::GameRegistry, timestamp: u64) -> crate::days::Day {
            crate::days::day_of(game, crate::clock::day_unit_seconds(game), timestamp)
        }
    }
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        relics: LordsState::Storage,
        #[substorage(v0)]
        release: ReleaseState::Storage,
        #[substorage(v0)]
        race: RaceState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        RelicEvent: LordsState::Event,
        ReleaseEvent: ReleaseState::Event,
        RaceEvent: RaceState::Event,
        MapEvent: crate::logic::map::MapState::Event,
        StoryEvent: crate::ownership::StoryEvent,
        RowSet: RowSet,
    }
    #[abi(embed_v0)]
    impl Achievements of crate::achievements::IAchievements<ContractState> {
        fn record_achievement(ref self: ContractState, home: ResourceKey, achievement: u8, amount: u128) {
            crate::logic::achievements::add(home, achievement, amount);
        }
        fn record_best_achievement(ref self: ContractState, home: ResourceKey, achievement: u8, value: u128) {
            crate::logic::achievements::raise_to(home, achievement, value);
        }
        fn record_daily_quest(ref self: ContractState, home: ResourceKey) {
            crate::logic::glory::credit(home, 0, 1, 0);
        }
        fn record_exchange(ref self: ContractState, exchange: crate::rivals::Exchange) {
            crate::logic::achievements::rivals::exchanged(exchange);
        }
        fn record_garrison(ref self: ContractState, joined: crate::guards::GuardKey) {
            crate::logic::achievements::rivals::guarded_together(joined);
        }
    }
    #[abi(embed_v0)]
    impl Extraction of crate::exploration_rewards::IExtraction<ContractState> {
        fn extract_exploration_reward(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            explorer_id: u64,
            coord: Coord,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(game_id, context);
            let explorer = crate::logic::extraction::revealing_explorer(game_id, actor, explorer_id, context);
            let reveal_percent = crate::logic::expeditions::ring_rules_at(game_id, coord).reveal_percent;
            let stands_on_empty_tile = explorer.coord == coord;
            if reveal_percent == 0 || !stands_on_empty_tile {
                return ();
            }
            let key = tile_key(game_id, coord);
            let tile = crate::logic::map::tile(key).expect('unrevealed extraction tile');
            assert!(tile.data / BIOME_SCALE % BYTE_RANGE != 0, "tile must be revealed");
            if tile.data / crate::map::REWARD_EXTRACTED_FLAG % 2 == 1 {
                return ();
            }
            let reward = crate::exploration_rewards::reveal_reward(explorer.troops, reveal_percent);
            let oaths = crate::logic::progression::held_oaths(
                crate::troops::ExplorerKey { game_id, explorer_id }, context,
            );
            let reward = crate::resources::ResourceAmount {
                amount: crate::oaths::reveal_pay(oaths, reward.amount), ..reward,
            };
            let paid = crate::logic::extraction::pay_reveal(game_id, explorer_id, explorer, coord, reward, context);
            crate::logic::map::MapState::mark_reward_extracted(key);

            crate::logic::extraction::record_story(game_id, actor, context.timestamp, paid);
            ()
        }
    }
}
