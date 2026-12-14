pub use starknet::ContractAddress;
pub use crate::troops::{ExplorerKey, Troops};

#[starknet::interface]
pub trait IFixture<T> {
    fn destroy(ref self: T, key: ExplorerKey);
    fn update_troops(ref self: T, key: ExplorerKey, troops: Troops);
    fn received_actor(self: @T) -> ContractAddress;
    fn received_root(self: @T) -> u256;
    fn received_timestamp(self: @T) -> u64;
}

#[starknet::contract]
pub mod TroopFixture {
    use starknet::ContractAddress;
    use starknet::storage::{StoragePointerReadAccess, StoragePointerWriteAccess};
    use crate::commands::{CreateExplorer, Explore};
    use crate::logic::troops::TroopState;
    use crate::troops::{Coord, ExplorerKey, ExplorerRecord, Stamina, TroopTier, TroopType, Troops};

    #[storage]
    struct Storage {
        actor: ContractAddress,
        root: u256,
        timestamp: u64,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        TroopEvent: TroopState::Event,
    }
    #[abi(embed_v0)]
    impl Fixture of super::IFixture<ContractState> {
        fn destroy(ref self: ContractState, key: ExplorerKey) {
            let coord = crate::logic::map::entity_coord(
                crate::resources::ResourceKey { game_id: key.game_id, entity_id: key.explorer_id },
            )
                .unwrap();
            crate::logic::map::MapState::vacate(crate::geometry::tile_key(key.game_id, coord), key.explorer_id);
            crate::logic::troops::TroopState::destroy(key);
        }
        fn update_troops(ref self: ContractState, key: ExplorerKey, troops: Troops) {
            crate::logic::troops::TroopState::update_troops(key, troops);
        }
        fn received_actor(self: @ContractState) -> ContractAddress {
            self.actor.read()
        }
        fn received_timestamp(self: @ContractState) -> u64 {
            self.timestamp.read()
        }
        fn received_root(self: @ContractState) -> u256 {
            self.root.read()
        }
    }
    #[abi(embed_v0)]
    impl Commands of crate::commands::ICreateExplorer<ContractState> {
        fn create_explorer(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: CreateExplorer,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);

            self.actor.write(actor);
            self.root.write(context.raw_root);
            self.timestamp.write(context.timestamp);
            let home = crate::resources::ResourceKey { game_id, entity_id: command.structure_id };
            if !crate::logic::structures::exists(home) {
                crate::logic::structures::StructureState::create(
                    home,
                    crate::structures::StructureRecord {
                        owner: actor,
                        base: crate::structures::StructureBase {
                            category: 1, troop_max_explorer_count: 1, ..Default::default(),
                        },
                        resources_packed: 0,
                        metadata: Default::default(),
                    },
                );
            }
            crate::logic::map::MapState::occupy(
                crate::geometry::tile_key(
                    game_id, Coord { alt: false, x: (command.structure_id + 5).try_into().unwrap(), y: 34 },
                ),
                command.structure_id,
                15,
                false,
            );
            crate::logic::troops::TroopState::create(
                ExplorerKey { game_id, explorer_id: command.structure_id },
                ExplorerRecord {
                    owner: command.structure_id,
                    troops: Troops {
                        category: TroopType::Knight,
                        tier: TroopTier::T1,
                        count: command.amount,
                        stamina: Stamina { amount: 0, settled_at: 0, remainder: 0 }.into(),
                        boosts: Default::default(),
                        battle_cooldown_end: 0,
                    },
                },
            );
            assert!(context.raw_root != 0, "fixture late rejection");

            ()
        }
    }
    #[abi(embed_v0)]
    impl Exploration of crate::commands::IExplore<ContractState> {
        fn explore(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: Explore,
            context: crate::commands::ActionContext,
        ) {
            panic!("fixture unsupported command");
        }
    }
}

#[starknet::contract]
pub mod ImpostorFixture {
    #[storage]
    struct Storage {}
    #[external(v0)]
    fn realms_id(self: @ContractState) -> felt252 {
        1
    }
}

#[starknet::contract]
pub mod StuckAccountFixture {
    use starknet::storage::StoragePointerReadAccess;
    #[storage]
    struct Storage {
        realms_id: felt252,
    }
    #[external(v0)]
    fn realms_id(self: @ContractState) -> felt252 {
        self.realms_id.read()
    }
}

#[starknet::contract]
pub mod SuccessorAccountFixture {
    use realms_player_account::games::{IGamesAuthenticationDispatcher, IGamesAuthenticationDispatcherTrait};
    use starknet::storage::{Map, StorageMapReadAccess, StoragePointerReadAccess};
    use starknet::syscalls::replace_class_syscall;
    use starknet::{ContractAddress, SyscallResultTrait};
    #[storage]
    struct Storage {
        realms_id: felt252,
        games: ContractAddress,
        devices: Map<felt252, bool>,
    }
    #[external(v0)]
    fn realms_id(self: @ContractState) -> felt252 {
        self.realms_id.read()
    }
    #[external(v0)]
    fn is_device(self: @ContractState, device_key: felt252) -> bool {
        self.devices.read(device_key)
    }
    #[external(v0)]
    fn upgrade(ref self: ContractState) {
        let games = IGamesAuthenticationDispatcher { contract_address: self.games.read() };
        replace_class_syscall(games.authentication().account_class).unwrap_syscall();
    }
}
