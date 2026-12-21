pub use fixtures::{IFixtureDispatcher, IFixtureDispatcherTrait};
pub use play_fixture::{IPlayFixtureSafeDispatcher, IPlayFixtureSafeDispatcherTrait, TestAction};
use snforge_std::signature::KeyPairTrait;
use snforge_std::signature::stark_curve::{StarkCurveKeyPair, StarkCurveKeyPairImpl};
pub use snforge_std::{
    ContractClassTrait, DeclareResultTrait, EventSpyTrait, EventsFilterTrait, declare, spy_events,
    start_cheat_block_timestamp, start_cheat_caller_address,
};
pub use starknet::storage::StorageMapReadAccess;
pub use starknet::{ClassHash, ContractAddress};
pub use crate::commands::{
    Command, CreateExplorer, ExecutionContext, ICreateExplorerSafeDispatcher, ICreateExplorerSafeDispatcherTrait,
    ICreateExplorerSafeLibraryDispatcher,
};
pub use crate::game::IGameDispatcherTrait;
pub use crate::games::{
    IGamesAuthenticationDispatcher, IGamesAuthenticationDispatcherTrait, IGamesPlaySafeDispatcher,
    IGamesPlaySafeDispatcherTrait, IGamesRandomnessDispatcherTrait, IGamesRolesDispatcher, IGamesRolesDispatcherTrait,
    IGamesRolesSafeDispatcher, IGamesRolesSafeDispatcherTrait,
};
pub use crate::logic::release::{IReleasesDispatcher, IReleasesDispatcherTrait};
pub use crate::tests::state::{GameState, TroopObservationTrait};
pub use crate::troops::ExplorerKey;
pub use crate::upgrades::{UpgradeLimits, UpgradeRecipe};
#[cfg(not(feature: "blitz"))]
pub mod army_merge;
pub mod building_commands;
pub mod camps;
pub mod combat_actions;
pub mod combat_formula;
pub mod days;
pub mod entity_ids;
pub mod entry;
pub mod fact_wire;
pub mod fixtures;
pub mod frontier_combat_vectors;
#[cfg(not(feature: "blitz"))]
pub mod frontier_discovery;
pub mod frontier_economy;
pub mod frontier_guards;
pub mod frontier_reveal;
pub mod games_fixture;
pub mod games_host;
pub mod guilds;
pub mod mines;
pub mod play_fixture;
pub mod production;
pub mod progression;
pub mod random_vectors;
pub mod realms;
pub mod registrar;
pub mod releases;
pub mod resource_commands;
pub mod resources;
pub mod roll_independence;
pub mod rule_storage;
pub mod settlement;
pub mod shared_storage;
pub mod spatial_replay;
pub mod spires;
pub mod stamina;
pub mod state;
pub mod structure_rules;
pub mod structure_storage;
pub mod terrain;
pub mod troop_management;
pub mod unlimited_production;
pub mod village;

#[derive(Drop, Copy)]
pub struct Deployment {
    pub games: ContractAddress,
    pub actor: ContractAddress,
}
pub fn guardian() -> StarkCurveKeyPair {
    KeyPairTrait::from_secret_key(0x6a4d)
}
pub const TEST_L2_GAS_BOUND: u64 = 1200000000;
pub fn vrf_key() -> realms_vrf_verifier::vendor::ecvrf::Point {
    realms_vrf_verifier::vendor::ecvrf::Point { x: core::ec::stark_curve::GEN_X, y: core::ec::stark_curve::GEN_Y }
}
pub fn append_vrf_configuration(ref calldata: Array<felt252>) {
    vrf_key().serialize(ref calldata);
    calldata.append(TEST_L2_GAS_BOUND.into());
}
pub fn append_accounts(ref calldata: Array<felt252>) {
    calldata.append(declare_logic("RealmsAccount").into());
    calldata.append(guardian().public_key);
}
pub fn player_address(games: ContractAddress, realms_id: felt252) -> ContractAddress {
    crate::games::player_account_address(realms_id, declare_logic("RealmsAccount"), games)
}
pub fn deploy_player(games: ContractAddress, realms_id: felt252) -> ContractAddress {
    let address = player_address(games, realms_id);
    if starknet::syscalls::get_class_hash_at_syscall(address).unwrap() == 0.try_into().unwrap() {
        let (deployed, _) = starknet::syscalls::deploy_syscall(
            declare_logic("RealmsAccount"), realms_id, array![realms_id, games.into()].span(), true,
        )
            .unwrap();
        assert_eq!(deployed, address);
    }
    address
}
pub fn authority() -> ContractAddress {
    'authority'.try_into().unwrap()
}
pub fn deploy(name: ByteArray, calldata: @Array<felt252>) -> (ContractAddress, ClassHash) {
    let class = declare(name).unwrap().contract_class();
    let (address, _) = class.deploy(calldata).unwrap();
    (address, *class.class_hash)
}
pub fn setup(seed_games: bool) -> Deployment {
    setup_with_structures(seed_games, "MapLogic")
}
pub fn setup_with_structures(seed_games: bool, structures_class: ByteArray) -> Deployment {
    setup_with_domains(seed_games, structures_class, "TroopFixture")
}
pub fn second_player(d: Deployment) -> Deployment {
    Deployment { actor: deploy_player(d.games, 2), ..d }
}
pub fn declare_logic(name: ByteArray) -> ClassHash {
    *declare(name).unwrap().contract_class().class_hash
}
pub fn setup_with_domains(seed_games: bool, structures_class: ByteArray, troops_class: ByteArray) -> Deployment {
    setup_with_host(seed_games, structures_class, troops_class, "GamesTest")
}
pub fn setup_with_host(
    seed_games: bool, structures_class: ByteArray, troops_class: ByteArray, host: ByteArray,
) -> Deployment {
    setup_family(seed_games, structures_class, troops_class, host, crate::game::FRONTIER)
}
fn free_games_address() -> ContractAddress {
    let mut address = 'games';
    while starknet::syscalls::get_class_hash_at_syscall(address.try_into().unwrap()).unwrap().into() != 0_felt252 {
        address += 1;
    }
    address.try_into().unwrap()
}
pub fn setup_family(
    seed_games: bool, structures_class: ByteArray, troops_class: ByteArray, host: ByteArray, family: u8,
) -> Deployment {
    let movement = if troops_class == "TroopFixture" {
        declare_logic("TroopFixture")
    } else {
        declare_logic("MovementLogic")
    };
    let classes = array![
        declare_logic("SeasonLogic"), declare_logic("MapLogic"), declare_logic("PlacementLogic"),
        declare_logic("ConstructionLogic"), declare_logic("ProductionLogic"), declare_logic(structures_class),
        declare_logic(troops_class), declare_logic("SettlementLogic"), declare_logic("ResourcesLogic"),
        declare_logic("EconomyLogic"), declare_logic("PrizesLogic"), declare_logic("RegistryLogic"),
        declare_logic("CombatLogic"), declare_logic("BridgeLogic"), declare_logic("RelicsLogic"), movement,
    ];
    let mut calldata = array![authority().into()];
    append_accounts(ref calldata);
    calldata.append(1);
    crate::logic::release::Release {
        family, previous: 0, slot_count: crate::slots::required_slots(family), migration: 0.try_into().unwrap(),
    }
        .serialize(ref calldata);
    classes.span().serialize(ref calldata);
    append_vrf_configuration(ref calldata);
    let (games, _) = declare(host).unwrap().contract_class().deploy_at(@calldata, free_games_address()).unwrap();
    let actor = deploy_player(games, 1);
    set_launcher(Deployment { games, actor }, authority());
    if seed_games {
        play_fixture::create_games(games);
    }
    start_cheat_caller_address(games, actor);
    snforge_std::start_cheat_account_contract_address(games, actor);
    start_cheat_block_timestamp(games, play_fixture::FIXTURE_START);
    Deployment { games, actor }
}
pub fn context(games: ContractAddress, game_id: u32) -> ExecutionContext {
    if starknet::get_contract_address() == games {
        read_context(game_id)
    } else {
        snforge_std::interact_with_state(games, || read_context(game_id))
    }
}
pub fn read_context(game_id: u32) -> ExecutionContext {
    let state = crate::state::read();
    ExecutionContext {
        raw_root: 987654321,
        timestamp: play_fixture::FIXTURE_START,
        game_id,
        game: BoxTrait::new(state.games.games.read(game_id)),
        rules: BoxTrait::new(crate::logic::game::rules(game_id)),
    }
}
pub fn map_center(games: ContractAddress, game_id: u32) -> crate::troops::Coord {
    crate::settlement_grid::map_center(context(games, game_id).rules.unbox().map_center_offset)
}
pub fn action(deployment: Deployment, game_id: u32) -> TestAction {
    TestAction {
        game_id,
        actor: deployment.actor,
        command: Command::CreateExplorer(
            CreateExplorer {
                slot: 0,
                structure_id: crate::tests::registrar::next_setup_entity(deployment, game_id).into(),
                category: 0,
                tier: 0,
                amount: 0,
                direction: 0,
            },
        ),
    }
}
pub fn execute(deployment: Deployment, action: TestAction) {
    assert!(play_fixture::play(deployment.games, action, 987654321, play_fixture::FIXTURE_START));
}
pub fn set_launcher(deployment: Deployment, launcher: ContractAddress) {
    start_cheat_caller_address(deployment.games, authority());
    IGamesRolesDispatcher { contract_address: deployment.games }.set_launcher(launcher);
}

pub fn assert_refused(error: Array<felt252>, message: ByteArray) {
    let mut expected = array![core::byte_array::BYTE_ARRAY_MAGIC];
    message.serialize(ref expected);
    assert!(error.len() > expected.len(), "refusal without a message");
    assert_eq!(error.span().slice(0, expected.len()), expected.span());
}

#[feature("safe_dispatcher")]
pub fn assert_entry_refusal(
    deployment: Deployment, game_id: u32, release: u32, command: Span<felt252>, message: ByteArray,
) {
    let before = play_fixture::pins(deployment.games, 1);
    let mut spy = spy_events();
    assert_refused(
        IPlayFixtureSafeDispatcher { contract_address: deployment.games }
            .play_with_root(game_id, release, command, 987654321)
            .unwrap_err(),
        message,
    );
    assert_eq!(play_fixture::pins(deployment.games, 1), before);
    assert!(
        GameState { contract_address: deployment.games }.explorer(ExplorerKey { game_id: 1, explorer_id: 7 }).is_none(),
    );
    assert!(spy.get_events().emitted_by(deployment.games).events.is_empty());
}
