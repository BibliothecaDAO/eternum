// This host replaces the separately deployed domains in behaviour fixtures.
#[starknet::contract]
pub mod GamesTest {
    use starknet::ContractAddress;
    use starknet::storage::{StoragePointerReadAccess, StoragePointerWriteAccess};
    use crate::games_entry::GamesEntry;
    use crate::logic::release::{
        ISlotAuthorityDispatcherTrait, ISlotFamilyViewDispatcherTrait, ISlotViewsDispatcherTrait, ReleaseState,
    };
    use crate::settlement::IRosterSeatingDispatcherTrait;
    component!(path: GamesEntry, storage: entry, event: EntryEvent);
    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    impl EntryInternal = GamesEntry::InternalImpl<ContractState>;
    #[abi(embed_v0)]
    impl Releases = ReleaseState::ReleasesImpl<ContractState>;
    #[abi(embed_v0)]
    impl AuthenticationViews = GamesEntry::AuthenticationImpl<ContractState>;
    #[abi(embed_v0)]
    impl Accounts = GamesEntry::AccountsImpl<ContractState>;
    #[abi(embed_v0)]
    impl RandomnessViews = GamesEntry::RandomnessImpl<ContractState>;
    #[abi(embed_v0)]
    impl Roles = GamesEntry::RolesImpl<ContractState>;
    #[abi(embed_v0)]
    impl Play = GamesEntry::PlayImpl<ContractState>;
    #[abi(embed_v0)]
    impl Registrar = GamesEntry::RegistrarImpl<ContractState>;
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        entry: GamesEntry::Storage,
        #[substorage(v0)]
        release: ReleaseState::Storage,
        last_applied: bool,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        #[flat]
        EntryEvent: GamesEntry::Event,
        ReleaseEvent: ReleaseState::Event,
    }
    #[constructor]
    fn constructor(
        ref self: ContractState,
        owner: ContractAddress,
        account_class: starknet::ClassHash,
        guardian_public_key: felt252,
        release_id: u32,
        release: crate::logic::release::Release,
        classes: Span<starknet::ClassHash>,
        vrf_public_key: realms_vrf_verifier::vendor::ecvrf::Point,
        l2_gas_bound: u64,
    ) {
        self
            .entry
            .initializer(
                owner, account_class, guardian_public_key, release_id, release, classes, vrf_public_key, l2_gas_bound,
            );
    }
    #[abi(embed_v0)]
    impl Slots of crate::games::IGamesSlots<ContractState> {
        fn view_call(self: @ContractState, game_id: u32, slot: u8, calldata: Span<felt252>) -> Span<felt252> {
            crate::logic::release::ISlotViewsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(game_id, slot),
            }
                .slot_view(game_id, calldata)
        }
        fn authority_call(ref self: ContractState, family: u8, slot: u8, calldata: Span<felt252>) -> Span<felt252> {
            crate::logic::release::assert_authority();
            crate::logic::release::ISlotAuthorityLibraryDispatcher {
                class_hash: crate::logic::release::family_class(family, slot),
            }
                .slot_authority(family, calldata)
        }
        fn family_view(self: @ContractState, family: u8, slot: u8, calldata: Span<felt252>) -> Span<felt252> {
            crate::logic::release::ISlotFamilyViewLibraryDispatcher {
                class_hash: crate::logic::release::family_class(family, slot),
            }
                .slot_family_view(family, calldata)
        }
        fn record_roster(ref self: ContractState, game_id: u32, players: Span<ContractAddress>) {
            crate::logic::release::assert_launcher();
            crate::settlement::IRosterSeatingLibraryDispatcher {
                class_hash: crate::logic::release::class_of(game_id, crate::slots::SETTLEMENT),
            }
                .record_roster(game_id, players);
        }
    }
    #[abi(embed_v0)]
    impl RootFixture of crate::tests::play_fixture::IPlayFixture<ContractState> {
        fn play_with_root(ref self: ContractState, game_id: u32, release_id: u32, command: Span<felt252>, root: u256) {
            let actor = self.entry.validate_play(game_id, release_id);
            self.entry.admit(game_id, actor, command);
            let applied = self.entry.apply_gameplay(game_id, actor, command, root, starknet::get_block_timestamp());
            self.last_applied.write(applied);
        }
        fn last_applied(self: @ContractState) -> bool {
            self.last_applied.read()
        }
    }
    use crate::tests::games_fixture::GamesFixture;
    #[abi(embed_v0)]
    impl ExpeditionRulesFixture = GamesFixture::ExpeditionRulesFixture<ContractState>;
    #[abi(embed_v0)]
    impl CaptureFixture = GamesFixture::CaptureFixture<ContractState>;
    #[abi(embed_v0)]
    #[abi(embed_v0)]
    impl SettlementPoolFixture = GamesFixture::SettlementPoolFixture<ContractState>;
    #[abi(embed_v0)]
    impl MapFixture = GamesFixture::MapFixture<ContractState>;
    #[abi(embed_v0)]
    impl ExtractionFixture = GamesFixture::ExtractionFixture<ContractState>;
    #[abi(embed_v0)]
    impl GuardsFixture = GamesFixture::GuardsFixture<ContractState>;
    #[abi(embed_v0)]
    impl GuardInitializationFixture = GamesFixture::GuardInitializationFixture<ContractState>;
    #[abi(embed_v0)]
    impl TroopManagementFixture = GamesFixture::TroopManagementFixture<ContractState>;
    #[abi(embed_v0)]
    impl TroopCommandsFixture = GamesFixture::TroopCommandsFixture<ContractState>;
    #[abi(embed_v0)]
    impl ExploreFixture = GamesFixture::ExploreFixture<ContractState>;
    #[abi(embed_v0)]
    impl BuildingRulesFixture = GamesFixture::BuildingRulesFixture<ContractState>;
    #[abi(embed_v0)]
    impl StructuresFixture = GamesFixture::StructuresFixture<ContractState>;
    #[abi(embed_v0)]
    impl SettlementCreationFixture = GamesFixture::SettlementCreationFixture<ContractState>;
    #[abi(embed_v0)]
    impl BuildingCommandsFixture = GamesFixture::BuildingCommandsFixture<ContractState>;
    #[abi(embed_v0)]
    impl NamesFixture = GamesFixture::NamesFixture<ContractState>;
    #[abi(embed_v0)]
    impl SeasonRealmsFixture = GamesFixture::SeasonRealmsFixture<ContractState>;
    #[abi(embed_v0)]
    impl VillagesFixture = GamesFixture::VillagesFixture<ContractState>;
    #[abi(embed_v0)]
    impl VillagePassesFixture = GamesFixture::VillagePassesFixture<ContractState>;
    #[abi(embed_v0)]
    impl SettlementViewsFixture = GamesFixture::SettlementViewsFixture<ContractState>;
    #[abi(embed_v0)]
    impl SettlementEntryFixture = GamesFixture::SettlementEntryFixture<ContractState>;
    #[abi(embed_v0)]
    impl ResourcesFixture = GamesFixture::ResourcesFixture<ContractState>;
    #[abi(embed_v0)]
    impl ResourceDeliveryFixture = GamesFixture::ResourceDeliveryFixture<ContractState>;
    #[abi(embed_v0)]
    impl MineRulesFixture = GamesFixture::MineRulesFixture<ContractState>;
    #[abi(embed_v0)]
    impl ExplorationGrantFixture = GamesFixture::ExplorationGrantFixture<ContractState>;
    #[abi(embed_v0)]
    impl ProductionRulesFixture = GamesFixture::ProductionRulesFixture<ContractState>;
    #[abi(embed_v0)]
    impl ProductionCommandsFixture = GamesFixture::ProductionCommandsFixture<ContractState>;
    #[abi(embed_v0)]
    impl ResourceCommandsFixture = GamesFixture::ResourceCommandsFixture<ContractState>;
    #[abi(embed_v0)]
    impl GameFixture = GamesFixture::GameFixture<ContractState>;
    #[abi(embed_v0)]
    impl GameSettlementFixture = GamesFixture::GameSettlementFixture<ContractState>;
    #[abi(embed_v0)]
    impl GuildsFixture = GamesFixture::GuildsFixture<ContractState>;
    #[abi(embed_v0)]
    impl LedgerOperatorFixture = GamesFixture::LedgerOperatorFixture<ContractState>;
    #[abi(embed_v0)]
    impl HomeGrantsFixture = GamesFixture::HomeGrantsFixture<ContractState>;
    #[abi(embed_v0)]
    impl RelicsFixture = GamesFixture::RelicsFixture<ContractState>;
    #[external(v0)]
    fn layout_tile(self: @ContractState, key: crate::map::TileKey) -> Option<crate::map::TileOpt> {
        crate::logic::map::tile(key)
    }
}
