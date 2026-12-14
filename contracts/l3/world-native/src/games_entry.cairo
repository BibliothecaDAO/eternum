#[starknet::component]
pub mod GamesEntry {
    use core::num::traits::Zero;
    use realms_player_account::realms_account::{
        IRealmsAccountDispatcher, IRealmsAccountDispatcherTrait, IRealmsAccountLibraryDispatcher,
    };
    use realms_vrf_verifier::vendor::ecvrf::Point;
    use starknet::storage::{
        StorageMapReadAccess, StorageMapWriteAccess, StoragePointerReadAccess, StoragePointerWriteAccess,
    };
    use starknet::syscalls::{deploy_syscall, get_class_hash_at_syscall};
    use starknet::{
        ClassHash, ContractAddress, SyscallResultTrait, get_caller_address, get_contract_address, get_tx_info,
    };
    use crate::games::{
        Authentication, IGamesRolesDispatcherTrait, IGamesRolesLibraryDispatcher, player_account_address,
    };
    use crate::logic::release::ReleaseState;
    use crate::registrar::{CreateGameParams, IRegistrarDispatcherTrait, IRegistrarLibraryDispatcher};

    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    pub struct Storage {
        #[flat]
        data: crate::state::Storage,
        #[flat]
        authentication_state: games_storage::authentication::AuthenticationStorage<Authentication>,
        vrf_key_x: felt252,
        vrf_key_y: felt252,
        vrf_gas_bound: u64,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        GameplayRejected: crate::commands::GameplayRejected,
        BatchProgress: crate::commands::BatchProgress,
        StoryEvent: crate::ownership::StoryEvent,
        RowSet: crate::events::RowSet,
    }

    #[embeddable_as(AuthenticationImpl)]
    pub impl AuthenticationViews<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::games::IGamesAuthentication<ComponentState<TContractState>> {
        fn authentication(self: @ComponentState<TContractState>) -> Authentication {
            self.authentication_state.authentication.read()
        }
    }

    #[embeddable_as(AccountsImpl)]
    pub impl Accounts<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::games::IGamesAccounts<ComponentState<TContractState>> {
        fn join(
            ref self: ComponentState<TContractState>,
            realms_id: felt252,
            device_key: felt252,
            guardian_r: felt252,
            guardian_s: felt252,
        ) {
            let origin = self.authentication_state.authentication.read().origin_class;
            let games = get_contract_address();
            let account = player_account_address(realms_id, origin, games);
            if get_class_hash_at_syscall(account).unwrap_syscall().is_zero() {
                deploy_syscall(origin, realms_id, array![realms_id, games.into()].span(), true).unwrap_syscall();
            }
            IRealmsAccountDispatcher { contract_address: account }.add_device(device_key, guardian_r, guardian_s);
        }
        fn set_guardian(ref self: ComponentState<TContractState>, guardian_public_key: felt252) {
            crate::logic::release::assert_authority();
            assert!(guardian_public_key.is_non_zero(), "zero guardian");
            let current = self.authentication_state.authentication.read();
            self.authentication_state.authentication.write(Authentication { guardian_public_key, ..current });
        }
        fn approve_account_class(ref self: ComponentState<TContractState>, class_hash: ClassHash) {
            crate::logic::release::assert_authority();
            assert!(
                IRealmsAccountLibraryDispatcher { class_hash }.realms_id().is_zero(), "class is not a player account",
            );
            let current = self.authentication_state.authentication.read();
            self.authentication_state.authentication.write(Authentication { account_class: class_hash, ..current });
        }
    }

    #[embeddable_as(RandomnessImpl)]
    pub impl RandomnessViews<
        TContractState,
        +HasComponent<TContractState>,
        impl Release: ReleaseState::HasComponent<TContractState>,
        +Drop<TContractState>,
    > of crate::games::IGamesRandomness<ComponentState<TContractState>> {
        fn vrf_public_key(self: @ComponentState<TContractState>) -> Point {
            Point { x: self.vrf_key_x.read(), y: self.vrf_key_y.read() }
        }
        fn l2_gas_bound(self: @ComponentState<TContractState>) -> u64 {
            self.vrf_gas_bound.read()
        }
        fn set_randomness(ref self: ComponentState<TContractState>, vrf_public_key: Point, l2_gas_bound: u64) {
            crate::logic::release::assert_authority();
            self.write_randomness(vrf_public_key, l2_gas_bound);
        }
    }

    #[embeddable_as(RolesImpl)]
    pub impl Roles<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::games::IGamesRoles<ComponentState<TContractState>> {
        fn owner(self: @ComponentState<TContractState>) -> ContractAddress {
            self.data.authority.read()
        }
        fn launcher(self: @ComponentState<TContractState>) -> ContractAddress {
            self.data.launcher.read()
        }
        fn set_launcher(ref self: ComponentState<TContractState>, launcher: ContractAddress) {
            crate::logic::release::assert_authority();
            assert!(launcher.is_non_zero(), "zero launcher");
            self.data.launcher.write(launcher);
        }
        fn upgrade(ref self: ComponentState<TContractState>, class_hash: ClassHash) {
            crate::logic::release::assert_authority();
            assert!(
                IGamesRolesLibraryDispatcher { class_hash }.owner() == self.data.authority.read(),
                "class is not a Games",
            );
            starknet::syscalls::replace_class_syscall(class_hash).unwrap_syscall();
        }
    }

    #[embeddable_as(PlayImpl)]
    pub impl Play<
        TContractState,
        +HasComponent<TContractState>,
        impl Release: ReleaseState::HasComponent<TContractState>,
        +Drop<TContractState>,
    > of crate::games::IGamesPlay<ComponentState<TContractState>> {
        fn play(ref self: ComponentState<TContractState>, game_id: u32, release_id: u32, command: Span<felt252>) {
            let actor = self.validate_play(game_id, release_id);
            let timestamp = starknet::get_block_timestamp();
            self.admit(game_id, actor, command);
            let raw_root = self.verify_stamp_before_roll();
            self.apply_gameplay(game_id, actor, command, raw_root, timestamp);
        }
    }

    #[generate_trait]
    pub impl InternalImpl<
        TContractState,
        +HasComponent<TContractState>,
        impl Release: ReleaseState::HasComponent<TContractState>,
        +Drop<TContractState>,
    > of InternalTrait<TContractState> {
        fn initializer(
            ref self: ComponentState<TContractState>,
            owner: ContractAddress,
            account_class: ClassHash,
            guardian_public_key: felt252,
            release_id: u32,
            release: crate::logic::release::Release,
            classes: Span<starknet::ClassHash>,
            vrf_public_key: Point,
            l2_gas_bound: u64,
        ) {
            assert!(owner.is_non_zero(), "zero owner");
            assert!(account_class.is_non_zero(), "zero account class");
            assert!(guardian_public_key.is_non_zero(), "zero guardian");
            assert!(release_id != 0, "zero release id");
            assert!(release.family != 0 && release.previous == 0, "first release of a family");
            self.write_randomness(vrf_public_key, l2_gas_bound);
            self.data.authority.write(owner);
            crate::logic::release::write_release(release_id, release, classes);
            self.data.open_releases.write(release.family, release_id);
            self.data.registrar.next_game.write(1);
            self
                .authentication_state
                .authentication
                .write(Authentication { origin_class: account_class, account_class, guardian_public_key });
        }

        fn write_randomness(ref self: ComponentState<TContractState>, vrf_public_key: Point, l2_gas_bound: u64) {
            assert!(core::ec::EcPointImpl::new(vrf_public_key.x, vrf_public_key.y).is_some(), "invalid VRF key");
            assert!(l2_gas_bound != 0, "zero L2 gas bound");
            self.vrf_key_x.write(vrf_public_key.x);
            self.vrf_key_y.write(vrf_public_key.y);
            self.vrf_gas_bound.write(l2_gas_bound);
        }

        fn validate_play(self: @ComponentState<TContractState>, game_id: u32, release_id: u32) -> ContractAddress {
            let actor = get_caller_address();
            assert!(
                actor.is_non_zero() && actor == get_tx_info().unbox().account_contract_address,
                "direct account required",
            );
            self.assert_player_account(actor);
            assert!(game_id != 0 && crate::logic::game::game_exists(game_id), "invalid game");
            assert!(release_id == self.data.game_releases.read(game_id), "stale release");
            actor
        }

        fn admit(self: @ComponentState<TContractState>, game_id: u32, actor: ContractAddress, command: Span<felt252>) {
            crate::commands::ICommandIngressDispatcherTrait::admit(
                crate::commands::ICommandIngressLibraryDispatcher {
                    class_hash: crate::logic::release::class_of(game_id, crate::slots::INGRESS),
                },
                game_id,
                actor,
                command,
            );
        }

        fn assert_player_account(self: @ComponentState<TContractState>, actor: ContractAddress) {
            let identity = starknet::syscalls::call_contract_syscall(actor, selector!("realms_id"), array![].span())
                .expect('INVALID_ACTOR');
            assert!(identity.len() == 1, "invalid account identity");
            let origin = self.authentication_state.authentication.read().origin_class;
            assert!(
                actor == player_account_address(*identity[0], origin, get_contract_address()), "not a player account",
            );
        }

        fn verify_stamp_before_roll(self: @ComponentState<TContractState>) -> u256 {
            crate::vrf::checked_root(
                Point { x: self.vrf_key_x.read(), y: self.vrf_key_y.read() }, self.vrf_gas_bound.read(),
            )
        }

        fn apply_gameplay(
            ref self: ComponentState<TContractState>,
            game_id: u32,
            actor: ContractAddress,
            command: Span<felt252>,
            raw_root: u256,
            timestamp: u64,
        ) -> bool {
            let mut calldata = array![game_id.into(), actor.into()];
            command.serialize(ref calldata);
            raw_root.serialize(ref calldata);
            timestamp.serialize(ref calldata);
            let outcome =
                match starknet::syscalls::library_call_syscall(
                    crate::logic::release::class_of(game_id, crate::slots::GAMEPLAY),
                    selector!("execute_gameplay"),
                    calldata.span(),
                ) {
                Ok(mut output) => match Serde::<
                    Result<Span<felt252>, crate::commands::Rejection>,
                >::deserialize(ref output) {
                    Some(result) => if output.is_empty() {
                        result
                    } else {
                        Err(crate::commands::rejection('INVALID_GAMEPLAY_RESULT'))
                    },
                    None => Err(crate::commands::rejection('INVALID_GAMEPLAY_RESULT')),
                },
                Err(error) => Err(crate::commands::domain_rejection(error)),
            };
            if let Err(rejected) = outcome {
                self
                    .emit(
                        crate::commands::GameplayRejected {
                            version: 1,
                            game_id,
                            actor,
                            tx_hash: get_tx_info().unbox().transaction_hash,
                            status_class: rejected.status_class,
                            reason: rejected.reason,
                        },
                    );
                false
            } else {
                true
            }
        }

        fn registrar(self: @ComponentState<TContractState>, family: u8) -> IRegistrarLibraryDispatcher {
            IRegistrarLibraryDispatcher {
                class_hash: crate::logic::release::family_class(family, crate::slots::REGISTRY),
            }
        }
    }

    #[embeddable_as(RegistrarImpl)]
    pub impl Registrar<
        TContractState,
        +HasComponent<TContractState>,
        impl Release: ReleaseState::HasComponent<TContractState>,
        +Drop<TContractState>,
    > of crate::registrar::IRegistrar<ComponentState<TContractState>> {
        fn create_game(ref self: ComponentState<TContractState>, params: CreateGameParams) -> u32 {
            crate::logic::release::assert_launcher();
            self.registrar(params.family).create_game(params)
        }

        fn next_game_id(self: @ComponentState<TContractState>) -> u32 {
            self.data.registrar.next_game.read()
        }
        fn game_id_by_name(self: @ComponentState<TContractState>, name: felt252) -> u32 {
            self.data.registrar.launch_ids.read(name)
        }
    }
}
