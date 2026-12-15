#[starknet::contract]
pub mod BridgeLogic {
    use crate::logic::banes::BaneState;
    use crate::logic::entry::EntryAdministration;
    use crate::logic::guilds::GuildState;
    use crate::logic::quests::QuestState;
    use crate::logic::release::ReleaseState;
    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    impl LifeInternal = ReleaseState::InternalImpl<ContractState>;

    component!(path: EntryAdministration, storage: administration, event: AdministrationEvent);
    #[abi(embed_v0)]
    impl LedgerOperator = EntryAdministration::LedgerOperatorImpl<ContractState>;
    #[abi(embed_v0)]
    impl HomeGrants = EntryAdministration::HomeGrantsImpl<ContractState>;
    #[abi(embed_v0)]
    impl ResourceContext = EntryAdministration::ResourceContextImpl<ContractState>;
    component!(path: BaneState, storage: banes, event: BaneEvent);
    #[abi(embed_v0)]
    impl BaneEffects = BaneState::EffectsImpl<ContractState>;
    #[abi(embed_v0)]
    impl BaneCalendar = BaneState::CalendarImpl<ContractState>;
    #[abi(embed_v0)]
    impl TeamBanes = BaneState::TeamImpl<ContractState>;
    component!(path: QuestState, storage: quests, event: QuestEvent);
    #[abi(embed_v0)]
    impl QuestProgress = QuestState::ProgressImpl<ContractState>;
    #[abi(embed_v0)]
    impl DailyQuest = QuestState::DailyQuestImpl<ContractState>;
    component!(path: GuildState, storage: guilds, event: GuildEvent);
    #[abi(embed_v0)]
    impl Guilds = GuildState::GuildsImpl<ContractState>;
    #[abi(embed_v0)]
    impl SealShop of crate::fragments::ISealShop<ContractState> {
        fn buy_seal(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::fragments::buy_seal(game_id, actor, context);
        }
        fn buy_gift_seal(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::fragments::buy_gift_seal(game_id, actor, context);
        }
        fn buy_item(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: crate::fragments::BuyItem,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::fragments::buy_item(game_id, actor, command, context);
        }
        fn spend_glory(
            ref self: ContractState,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: crate::fragments::SpendGlory,
            context: crate::commands::ActionContext,
        ) {
            crate::logic::fragments::spend_glory(game_id, actor, command, context);
        }
    }
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        guilds: GuildState::Storage,
        #[substorage(v0)]
        administration: EntryAdministration::Storage,
        #[substorage(v0)]
        quests: QuestState::Storage,
        #[substorage(v0)]
        banes: BaneState::Storage,
        #[substorage(v0)]
        release: ReleaseState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        GuildEvent: GuildState::Event,
        AdministrationEvent: EntryAdministration::Event,
        QuestEvent: QuestState::Event,
        BaneEvent: BaneState::Event,
        ReleaseEvent: ReleaseState::Event,
    }
}
