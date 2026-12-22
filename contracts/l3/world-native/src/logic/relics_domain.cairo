#[starknet::contract]
pub mod RelicsLogic {
    use crate::logic::release::ReleaseState;
    use crate::logic::relics::RelicState;

    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    component!(path: RelicState, storage: relics, event: RelicEvent);
    component!(path: crate::logic::army_relics::ArmyRelicState, storage: army_relics, event: ArmyRelicEvent);
    #[abi(embed_v0)]
    impl ArmyRelics = crate::logic::army_relics::ArmyRelicState::ViewsImpl<ContractState>;
    impl LifecycleInternal = ReleaseState::InternalImpl<ContractState>;
    #[abi(embed_v0)]
    impl Relics = RelicState::RelicsImpl<ContractState>;
    #[abi(embed_v0)]
    impl CaptureRewards = RelicState::CaptureRewardsImpl<ContractState>;
    #[abi(embed_v0)]
    impl ArmySlotStamina = RelicState::ArmySlotStaminaImpl<ContractState>;
    #[abi(embed_v0)]
    impl ArmyProgression = RelicState::ArmyProgressionImpl<ContractState>;

    #[abi(embed_v0)]
    impl ItemShop of crate::fragments::IItemShop<ContractState> {
        fn use_item(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: crate::fragments::UseItem,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::fragments::use_item(game_id, actor, command, context);
        }
    }

    #[abi(embed_v0)]
    impl Oaths of crate::oaths::IOaths<ContractState> {
        fn choose_oath(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: crate::oaths::ChooseOath,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::oaths::choose(game_id, actor, command, context);
        }
        fn reroll_oath(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: crate::oaths::RerollOath,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::oaths::reroll(game_id, actor, command, context);
        }
        fn offer_oaths(
            ref self: ContractState, key: crate::troops::ExplorerKey, coord: crate::troops::Coord, seed: u256,
        ) {
            crate::logic::oaths::offer(key, coord, seed);
        }
    }

    #[cfg(not(feature: "blitz"))]
    #[abi(embed_v0)]
    impl BossPowers of crate::boss_powers::IBossPowers<ContractState> {
        fn strengths(
            self: @ContractState,
            game_id: u32,
            fighters: (crate::boss_powers::Fighter, crate::boss_powers::Fighter),
        ) -> (crate::boss_powers::Strength, crate::boss_powers::Strength) {
            crate::logic::boss_powers::strengths(game_id, fighters)
        }
        fn leave_effects(
            ref self: ContractState,
            game_id: u32,
            fighters: (crate::boss_powers::Fighter, crate::boss_powers::Fighter),
            struck: (crate::boss_powers::Struck, crate::boss_powers::Struck),
            tick: u64,
        ) -> (u64, u64) {
            crate::logic::boss_powers::leave_effects(game_id, fighters, struck, tick)
        }
        fn settle_guard(
            ref self: ContractState, key: crate::guards::GuardKey, tick: u64,
        ) -> crate::guards::Guard {
            crate::logic::boss_powers::settle_guard(key, tick)
        }
    }

    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        release: ReleaseState::Storage,
        #[substorage(v0)]
        army_relics: crate::logic::army_relics::ArmyRelicState::Storage,
        #[substorage(v0)]
        relics: RelicState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        ReleaseEvent: ReleaseState::Event,
        RelicEvent: RelicState::Event,
        ArmyRelicEvent: crate::logic::army_relics::ArmyRelicState::Event,
    }
}
