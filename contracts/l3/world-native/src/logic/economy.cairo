#[starknet::contract]
pub mod EconomyLogic {
    use crate::events::RowSet;
    use crate::logic::race::RaceState;
    use crate::logic::release::ReleaseState;
    component!(path: RaceState, storage: race, event: RaceEvent);
    #[abi(embed_v0)]
    impl Race = RaceState::RaceImpl<ContractState>;
    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    impl LifecycleInternal = ReleaseState::InternalImpl<ContractState>;
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        race: RaceState::Storage,
        #[substorage(v0)]
        release: ReleaseState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        RaceEvent: RaceState::Event,
        ReleaseEvent: ReleaseState::Event,
        BattleEvent: crate::troops::BattleEvent,
        OwnershipRow: crate::events::RowSet,
        RowSet: RowSet,
        MapEvent: crate::logic::map::MapState::Event,
        GuardEvent: crate::logic::guards::GuardState::Event,
        TroopEvent: crate::logic::troops::TroopState::Event,
    }

    #[abi(embed_v0)]
    impl ArmyDays of crate::troops::IArmyDays<ContractState> {
        fn expire_explorer(
            ref self: ContractState,
            key: crate::troops::ExplorerKey,
            explorer: crate::troops::ExplorerTroops,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::army_days::expire_explorer(
                key, explorer, crate::commands::execution_context(key.game_id, context),
            );
        }
        fn expire_home_armies(
            ref self: ContractState, home: crate::resources::ResourceKey, context: crate::commands::ActionContext,
        ) {
            crate::logic::army_days::expire_home_armies(
                home, crate::commands::execution_context(home.game_id, context),
            );
        }
    }

    #[abi(embed_v0)]
    impl TroopTransfers of crate::troop_management::ITroopTransfers<ContractState> {
        fn transfer_troops(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: crate::troop_management::TransferTroopsCommand,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            crate::logic::troop_transfers::transfer_troops(
                game_id, actor, command, context.rules.unbox(), context.timestamp, context,
            );
        }
    }
}
