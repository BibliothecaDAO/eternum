use starknet::ContractAddress;
use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};
use crate::structures::Structure;

pub fn active_explorer(
    key: ExplorerKey, timestamp: u64, game_context: crate::commands::ExecutionContext,
) -> ExplorerTroops {
    let explorer = crate::logic::troops::explorer(key).expect('missing explorer');
    let rules = game_context.rules.unbox();
    let today = crate::logic::army_days::today(game_context.game.unbox(), timestamp);
    assert!(crate::logic::army_days::require(key) == today, "EXPIRED_ARMY");
    let refill = crate::troops::StaminaRefill {
        timestamp,
        stamina_config: rules.troop_stamina_config,
        armies_tick_in_seconds: rules.tick_config.armies_tick_in_seconds,
    };
    let mut explorer = crate::logic::army_slots::resolve(key, explorer, Some(refill));
    crate::logic::army_relics::combat_boosts(key, ref explorer.troops.boosts, timestamp);
    crate::logic::deep_armies::settle(key, explorer, game_context)
}

pub fn owned_structure(game_id: u32, entity_id: u64, actor: ContractAddress) -> Structure {
    let home = crate::logic::structures::structure(ResourceKey { game_id, entity_id }).expect('missing home structure');
    assert!(home.base.category != crate::taxonomy::DEEP_SITE_CATEGORY, "a Deep site is garrisoned by Transfer");
    assert!(home.owner == actor, "actor does not own structure");
    home
}

pub fn guarded_structure(game_id: u32, entity_id: u64, actor: ContractAddress) -> Structure {
    if crate::logic::deep_garrisons::is_site(game_id, entity_id) {
        return crate::logic::structures::structure(ResourceKey { game_id, entity_id }).expect('missing Deep site');
    }
    owned_structure(game_id, entity_id, actor)
}

pub fn authorized_explorer(
    key: ExplorerKey, actor: ContractAddress, timestamp: u64, game_context: crate::commands::ExecutionContext,
) -> ExplorerTroops {
    let explorer = active_explorer(key, timestamp, game_context);
    owned_structure(key.game_id, explorer.owner, actor);
    explorer
}
use starknet::storage::{StorageMapReadAccess, StoragePathEntry, StoragePointerReadAccess};
use crate::troops::{ExplorerKey, ExplorerTroops};

pub fn explorer(key: ExplorerKey) -> Option<ExplorerTroops> {
    let state = crate::state::read();
    if state.troops.explorers.entry((key.game_id, key.explorer_id)).owner.read() != 0 {
        let record = state.troops.explorers.read((key.game_id, key.explorer_id));
        Some(
            ExplorerTroops {
                owner: record.owner,
                troops: record.troops,
                coord: crate::logic::map::entity_coord(ResourceKey { game_id: key.game_id, entity_id: key.explorer_id })
                    .expect('missing explorer position'),
            },
        )
    } else {
        None
    }
}

// This bounded reverse index is private; ExplorerTroops.owner is the emitted membership fact.
pub fn home_armies(key: ResourceKey) -> Span<u64> {
    let state = crate::state::read();
    let mut armies = array![];
    for slot in 0..state.troops.home_counts.read((key.game_id, key.entity_id)) {
        armies.append(state.troops.home_armies.read((key.game_id, key.entity_id, slot)));
    }
    armies.span()
}

pub mod TroopState {
    use starknet::Event as EventTrait;
    use starknet::storage::{
        StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess,
        StoragePointerWriteAccess,
    };
    use crate::events::{RowDeleted, RowMemberSet, RowSet};
    use crate::troops::{ExplorerKey, ExplorerRecord, Troops};

    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: RowSet,
        RowMemberSet: RowMemberSet,
        RowDeleted: RowDeleted,
    }

    pub fn create(key: ExplorerKey, explorer: ExplorerRecord) {
        let state = crate::state::write();
        assert!(key.game_id != 0 && key.explorer_id != 0, "reserved explorer key");
        assert!(
            state.troops.explorers.entry((key.game_id, key.explorer_id)).owner.read() == 0, "explorer already exists",
        );
        assert!(explorer.owner != 0, "missing explorer owner");
        if let crate::troops::StaminaSource::Slot(_) = explorer.troops.stamina {
            crate::logic::army_combat::create(key);
        }
        write_home_membership(key, 0, explorer.owner);
        state.troops.explorers.write((key.game_id, key.explorer_id), explorer);

        let mut keys = array![];
        key.serialize(ref keys);
        let mut values = array![];
        explorer.serialize(ref values);
        emit(Event::RowSet(RowSet { version: 1, model: 'ExplorerTroops', keys: keys.span(), values: values.span() }));
        crate::logic::army_discovery::create(key);
    }
    pub fn save(key: ExplorerKey, mut explorer: ExplorerRecord) {
        let state = crate::state::write();
        let previous = state.troops.explorers.entry((key.game_id, key.explorer_id)).owner.read();
        assert!(previous != 0, "missing explorer");
        assert!(explorer.owner != 0, "missing explorer owner");
        let prior = state.troops.explorers.read((key.game_id, key.explorer_id));
        if let crate::troops::StaminaSource::Slot(_) = prior.troops.stamina {
            assert!(previous == explorer.owner, "slot army cannot change home");
        }
        explorer.troops = crate::logic::army_slots::persist(key, prior, explorer.troops);
        write_home_membership(key, previous, explorer.owner);
        state.troops.explorers.write((key.game_id, key.explorer_id), explorer);
        let mut keys = array![];
        key.serialize(ref keys);
        let mut values = array![];
        explorer.serialize(ref values);
        emit(Event::RowSet(RowSet { version: 1, model: 'ExplorerTroops', keys: keys.span(), values: values.span() }));
    }
    pub fn update_troops(key: ExplorerKey, troops: Troops) {
        let state = crate::state::write();
        assert!(state.troops.explorers.entry((key.game_id, key.explorer_id)).owner.read() != 0, "missing explorer");
        let troops = crate::logic::army_slots::persist(
            key, state.troops.explorers.read((key.game_id, key.explorer_id)), troops,
        );
        state.troops.explorers.entry((key.game_id, key.explorer_id)).troops.write(troops);
        let mut keys = array![];
        key.serialize(ref keys);
        let mut values = array![];
        troops.serialize(ref values);
        emit(
            Event::RowMemberSet(
                RowMemberSet {
                    version: 1, model: 'ExplorerTroops', member: 'troops', keys: keys.span(), values: values.span(),
                },
            ),
        );
    }
    pub fn destroy(key: ExplorerKey) {
        let state = crate::state::write();
        let previous = state.troops.explorers.entry((key.game_id, key.explorer_id)).owner.read();
        assert!(previous != 0, "missing explorer");
        write_home_membership(key, previous, 0);
        crate::logic::deep_armies::remove(key);
        crate::logic::army_days::remove(key);
        crate::logic::army_combat::remove(key);
        crate::logic::army_discovery::remove(key);

        // Owner zero marks absence; recreation overwrites the complete explorer.
        state.troops.explorers.entry((key.game_id, key.explorer_id)).owner.write(0);
        let mut keys = array![];
        key.serialize(ref keys);
        emit(Event::RowDeleted(RowDeleted { version: 1, model: 'ExplorerTroops', keys: keys.span() }));
    }

    fn write_home_membership(key: ExplorerKey, previous: u64, owner: u64) {
        if previous == owner {
            return;
        }
        let state = crate::state::write();
        if previous != 0 {
            let count = state.troops.home_counts.read((key.game_id, previous));
            let mut next = 0_u16;
            for slot in 0..count {
                let id = state.troops.home_armies.read((key.game_id, previous, slot));
                if id != key.explorer_id {
                    if next != slot {
                        state.troops.home_armies.write((key.game_id, previous, next), id);
                    }
                    next += 1;
                }
            }
            assert!(next + 1 == count, "missing home army index");
            state.troops.home_armies.write((key.game_id, previous, next), 0);
            state.troops.home_counts.write((key.game_id, previous), next);
        }
        if owner != 0 {
            let count = state.troops.home_counts.read((key.game_id, owner));
            state.troops.home_armies.write((key.game_id, owner, count), key.explorer_id);
            state.troops.home_counts.write((key.game_id, owner), count + 1);
        }
    }

    pub fn emit(event: Event) {
        let mut keys = array![selector!("TroopEvent")];
        let mut data = array![];
        event.append_keys_and_data(ref keys, ref data);
        starknet::syscalls::emit_event_syscall(keys.span(), data.span()).unwrap();
    }
}

#[starknet::contract]
pub mod TroopsLogic {
    use starknet::ContractAddress;
    use crate::commands::CreateExplorer;
    use crate::geometry::{neighbor, tile_key};
    use crate::logic::release::ReleaseState;
    use crate::logic::troops::TroopState;
    use crate::resources::{IResourceOperationsDispatcherTrait, ResourceKey};
    use crate::rules::{RESOURCE_PRECISION, SliceRules};
    use crate::stamina::StaminaSourceTrait;
    use crate::structures::Structure;
    use crate::troops::{Coord, ExplorerKey, ExplorerTroops, TroopTier, TroopType, Troops};
    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    impl LifeInternal = ReleaseState::InternalImpl<ContractState>;
    use super::troop_helpers::TroopHelpersTrait;
    impl Helpers = super::troop_helpers::TroopHelpers<ContractState>;
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        release: ReleaseState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        GuardEvent: crate::logic::guards::GuardState::Event,
        ReleaseEvent: ReleaseState::Event,
        TroopEvent: TroopState::Event,
        StoryEvent: crate::ownership::StoryEvent,
        OwnershipRow: crate::events::RowSet,
        OwnershipDeleted: crate::events::RowDeleted,
    }

    #[abi(embed_v0)]
    impl Guards of crate::guards::IGuards<ContractState> {
        fn guard(self: @ContractState, key: crate::guards::GuardKey) -> crate::guards::Guard {
            crate::logic::guards::guard(key)
        }
        fn add_starting_guard(
            ref self: ContractState,
            key: ResourceKey,
            category: TroopType,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ActionContext,
        ) {
            let game_context = crate::commands::execution_context(key.game_id, game_context);

            let home = crate::logic::structures::structure(key).expect('missing guard structure');
            let guard_key = crate::guards::GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot: 0 };
            let mut guard = crate::logic::guards::guard(guard_key);
            let rules = game_context.rules.unbox();
            self
                .add_guard_troops(
                    guard_key,
                    ref guard,
                    Troops { category, tier: TroopTier::T1, ..Default::default() },
                    amount,
                    home,
                    rules,
                    timestamp,
                    true,
                );
            crate::logic::guards::GuardState::save(guard_key, guard);
        }
    }

    #[abi(embed_v0)]
    impl Management of crate::troop_management::ITroopManagement<ContractState> {
        fn manage_troops(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::troop_management::ManageTroops,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(game_id, context);

            let rules = self.authorize(game_id, context);
            match command {
                crate::troop_management::ManageTroops::RecruitGuard(value) => self
                    .recruit_guard(game_id, actor, value, rules, context.timestamp, context),
                crate::troop_management::ManageTroops::RemoveGuard(value) => self
                    .remove_managed_guard(game_id, actor, value),
                crate::troop_management::ManageTroops::RecruitExplorer(value) => self
                    .recruit_explorer(game_id, actor, value, rules, context.timestamp, context),
                crate::troop_management::ManageTroops::RemoveExplorer(id) => self
                    .remove_managed_explorer(game_id, actor, id, context.timestamp, context),
                crate::troop_management::ManageTroops::Transfer(value) => self
                    .transfer_troops(game_id, actor, value, rules, context.timestamp, context),
            }
            let (entity_id, story) = crate::troop_management::management_story(command);
            self.emit_troop_story(game_id, actor, entity_id, story, context.timestamp);
            ()
        }
    }

    #[derive(Copy, Drop)]
    struct ManagedArmy {
        troops: Troops,
        home: u64,
        coord: Coord,
        level: u8,
    }
    #[generate_trait]
    impl ManagementInternal of ManagementInternalTrait {
        fn emit_troop_story(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            entity_id: u64,
            story: crate::ownership::Story,
            timestamp: u64,
        ) {
            self
                .emit(
                    crate::ownership::StoryEvent {
                        version: 2,
                        game_id,
                        owner: Some(actor),
                        entity_id: Some(entity_id),
                        tx_hash: starknet::get_tx_info().unbox().transaction_hash,
                        story,
                        timestamp,
                    },
                );
        }

        fn remove_managed_guard(
            ref self: ContractState, game_id: u32, actor: ContractAddress, slot: crate::troop_management::GuardSlot,
        ) {
            let home = crate::logic::troops::owned_structure(game_id, slot.structure_id, actor);
            assert!(slot.slot < home.base.troop_max_guard_count, "invalid guard slot");
            let key = crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot };
            let mut guard = crate::logic::guards::guard(key);
            assert!(guard.troops.count != 0, "guard is empty");
            guard.troops.count = 0;
            guard.troops.stamina.reset();
            crate::logic::guards::GuardState::save(key, guard);
        }
        fn remove_managed_explorer(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            id: u64,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            let key = ExplorerKey { game_id, explorer_id: id };
            let explorer = crate::logic::troops::authorized_explorer(key, actor, timestamp, game_context);
            assert!(explorer.troops.count != 0, "explorer is dead");
            self.destroy_explorer(key, explorer);
        }

        fn pay_troops(
            ref self: ContractState,
            game_id: u32,
            home: u64,
            category: TroopType,
            tier: TroopTier,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            crate::troop_management::assert_amount(amount);
            self
                .resources_dispatcher(game_id)
                .raise_troops(
                    ResourceKey { game_id, entity_id: home },
                    crate::troops::stock_resource(category, tier),
                    amount,
                    timestamp,
                    crate::commands::resource_context(game_context),
                );
        }
        fn recruit_guard(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::troop_management::RecruitGuard,
            rules: SliceRules,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            let home = crate::logic::troops::owned_structure(game_id, command.guard.structure_id, actor);
            self
                .pay_troops(
                    game_id,
                    command.guard.structure_id,
                    command.category,
                    command.tier,
                    command.amount,
                    timestamp,
                    game_context,
                );
            let key = crate::guards::GuardKey {
                game_id, structure_id: command.guard.structure_id, slot: command.guard.slot,
            };
            let mut guard = crate::logic::guards::guard(key);
            let incoming = Troops { category: command.category, tier: command.tier, ..Default::default() };
            self.add_guard_troops(key, ref guard, incoming, command.amount, home, rules, timestamp, true);
            crate::logic::guards::GuardState::save(key, guard);
        }
        fn recruit_explorer(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::troop_management::RecruitExplorer,
            rules: SliceRules,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            let key = ExplorerKey { game_id, explorer_id: command.explorer_id };
            let mut explorer = crate::logic::troops::authorized_explorer(key, actor, timestamp, game_context);
            let home = crate::logic::troops::owned_structure(game_id, explorer.owner, actor);
            assert!(
                crate::geometry::adjacent(
                    explorer.coord,
                    self
                        .reinforcement_origin(
                            ResourceKey { game_id, entity_id: explorer.owner }, command.supply_post, game_context,
                        ),
                ),
                "explorer not adjacent to supply",
            );
            self
                .pay_troops(
                    game_id,
                    explorer.owner,
                    explorer.troops.category,
                    explorer.troops.tier,
                    command.amount,
                    timestamp,
                    game_context,
                );
            explorer.troops.count += command.amount;
            crate::troop_management::refill(ref explorer.troops, rules, timestamp);
            crate::troop_management::assert_size(explorer.troops, home.base.level, rules);
            self
                .resources_dispatcher(game_id)
                .change_explorer_capacity(
                    ResourceKey { game_id, entity_id: command.explorer_id },
                    command.amount,
                    true,
                    crate::commands::resource_context(game_context),
                );
            crate::logic::troops::TroopState::update_troops(key, explorer.troops);
        }
        fn read_managed_army(
            self: @ContractState,
            game_id: u32,
            actor: ContractAddress,
            army: crate::troop_management::Army,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) -> ManagedArmy {
            match army {
                crate::troop_management::Army::Explorer(id) => {
                    let explorer = crate::logic::troops::authorized_explorer(
                        ExplorerKey { game_id, explorer_id: id }, actor, timestamp, game_context,
                    );
                    let home = crate::logic::troops::owned_structure(game_id, explorer.owner, actor);
                    ManagedArmy {
                        troops: explorer.troops, home: explorer.owner, coord: explorer.coord, level: home.base.level,
                    }
                },
                crate::troop_management::Army::Guard(slot) => {
                    let home = crate::logic::troops::guarded_structure(game_id, slot.structure_id, actor);
                    assert!(slot.slot < home.base.troop_max_guard_count, "invalid guard slot");
                    let guard = crate::logic::guards::guard(
                        crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot },
                    );
                    ManagedArmy {
                        troops: guard.troops,
                        home: slot.structure_id,
                        coord: crate::structures::structure_coord(
                            ResourceKey { game_id, entity_id: slot.structure_id },
                        ),
                        level: home.base.level,
                    }
                },
            }
        }
        fn transfer_troops(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::troop_management::TransferTroopsCommand,
            rules: SliceRules,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            crate::troop_management::assert_amount(command.amount);
            let mut source = self.read_managed_army(game_id, actor, command.source, timestamp, game_context);
            let mut target = self.read_managed_army(game_id, actor, command.target, timestamp, game_context);
            assert!(crate::geometry::adjacent(source.coord, target.coord), "armies are not adjacent");
            assert!(source.troops.count != 0, "transfer source has no troops");
            assert!(command.amount <= source.troops.count, "insufficient source troops");
            let target_is_explorer = match command.target {
                crate::troop_management::Army::Explorer(_) => {
                    assert!(target.troops.count != 0, "target explorer is dead");
                    true
                },
                crate::troop_management::Army::Guard(_) => {
                    assert!(
                        match command.source {
                            crate::troop_management::Army::Explorer(_) => true,
                            _ => false,
                        },
                        "guard to guard transfer is unsupported",
                    );
                    false
                },
            };
            let target_is_site = match command.target {
                crate::troop_management::Army::Guard(slot) => {
                    crate::logic::deep_garrisons::is_site(game_id, slot.structure_id)
                },
                _ => false,
            };
            let source_ends = source.troops.count == command.amount;
            let target_empty = target.troops.count == 0;
            self.assert_deep_transfer(game_id, command, source.home, source.troops, target.home, game_context);
            if source_ends != command.expected_source_ends {
                if source_ends {
                    panic!("transfer source now ends");
                }
                panic!("transfer source no longer ends");
            }
            if target_empty != command.expected_target_empty {
                if target_empty {
                    panic!("transfer slot is now empty");
                }
                panic!("transfer slot now holds troops");
            }
            if !target_empty {
                crate::troop_management::assert_matching(source.troops, target.troops);
            }
            assert!(
                command.expected_loadout == crate::logic::transfer_loadout::commitment(game_id, command, timestamp),
                "transfer loadout changed",
            );
            let seat_loadout = target_is_site && target_empty && source_ends;
            let copy_loadout = !target_is_explorer && (!target_is_site || seat_loadout);
            let (source_oaths, source_blade, source_ward) = if copy_loadout {
                guard_loadout(game_id, command.source, timestamp, game_context)
            } else {
                (0, (0, 0), (0, 0))
            };
            let antidote = if seat_loadout {
                give_up_oaths(game_id, command.source);
                guard_antidote(game_id, command.source, timestamp)
            } else {
                Default::default()
            };
            source.troops.count -= command.amount;
            crate::troop_management::merge_timers(ref source.troops, ref target.troops, rules, timestamp);
            self
                .apply_transfer_source(
                    game_id, command.source, source.troops, command.amount, target_is_explorer, game_context,
                );
            match command.target {
                crate::troop_management::Army::Explorer(id) => {
                    target.troops.count += command.amount;
                    crate::troop_management::assert_size(target.troops, target.level, rules);
                    self
                        .resources_dispatcher(game_id)
                        .change_explorer_capacity(
                            ResourceKey { game_id, entity_id: id },
                            command.amount,
                            true,
                            crate::commands::resource_context(game_context),
                        );
                    crate::logic::troops::TroopState::update_troops(
                        ExplorerKey { game_id, explorer_id: id }, target.troops,
                    );
                },
                crate::troop_management::Army::Guard(slot) => {
                    let key = crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot };
                    let mut guard = crate::guards::Guard { troops: target.troops, ..crate::logic::guards::guard(key) };
                    let empty = guard.troops.count == 0;
                    let mut home = crate::logic::troops::guarded_structure(game_id, slot.structure_id, actor);
                    if target_is_site {
                        home.base.level = source.level;
                        guard.destroyed_tick = 0;
                    }
                    self.add_guard_troops(key, ref guard, source.troops, command.amount, home, rules, timestamp, false);
                    if empty {
                        guard.oaths = source_oaths;
                        guard.antidote = antidote;
                        guard.troops.boosts = Default::default();
                    }
                    if copy_loadout {
                        merge_guard_boosts(ref guard.troops.boosts, source_blade, source_ward, timestamp);
                    }
                    crate::logic::guards::GuardState::save(key, guard);
                    if target_is_site {
                        crate::logic::deep_garrisons::record(key, source.home);
                    }
                },
            }
            if let crate::troop_management::Army::Guard(slot) = command.source {
                if crate::logic::deep_garrisons::is_site(game_id, slot.structure_id) {
                    crate::logic::deep_garrisons::record(
                        crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot },
                        target.home,
                    );
                }
            }
        }
        fn assert_deep_transfer(
            self: @ContractState,
            game_id: u32,
            command: crate::troop_management::TransferTroopsCommand,
            source_home: u64,
            source_troops: Troops,
            target_home: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            if let crate::troop_management::Army::Guard(slot) = command.target {
                if crate::logic::deep_garrisons::is_site(game_id, slot.structure_id) {
                    crate::logic::deep_garrisons::assert_garrison(
                        crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot },
                        source_home,
                        source_troops,
                        game_context,
                    );
                }
            }
            if let crate::troop_management::Army::Guard(slot) = command.source {
                if crate::logic::deep_garrisons::is_site(game_id, slot.structure_id) {
                    crate::logic::deep_garrisons::assert_withdraw(
                        crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot },
                        target_home,
                        game_context,
                    );
                }
            }
        }
        fn apply_transfer_source(
            ref self: ContractState,
            game_id: u32,
            source: crate::troop_management::Army,
            mut troops: Troops,
            amount: u128,
            check_weight: bool,
            game_context: crate::commands::ExecutionContext,
        ) {
            match source {
                crate::troop_management::Army::Explorer(id) => {
                    let key = ResourceKey { game_id, entity_id: id };
                    self
                        .resources_dispatcher(game_id)
                        .change_explorer_capacity(key, amount, false, crate::commands::resource_context(game_context));
                    if check_weight {
                        let weight = crate::logic::resources::weight(key);
                        assert!(weight.weight <= weight.capacity, "source explorer would be overweight");
                    }
                    let explorer_key = ExplorerKey { game_id, explorer_id: id };
                    if troops.count == 0 {
                        self
                            .destroy_explorer(
                                explorer_key,
                                ExplorerTroops { troops, ..crate::logic::troops::explorer(explorer_key).unwrap() },
                            );
                    } else {
                        crate::logic::troops::TroopState::update_troops(explorer_key, troops);
                    }
                },
                crate::troop_management::Army::Guard(slot) => {
                    let key = crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot };
                    let mut guard = crate::guards::Guard { troops, ..crate::logic::guards::guard(key) };
                    if guard.troops.count == 0 {
                        guard.troops.stamina.reset();
                        guard.troops.boosts = Default::default();
                        guard.oaths = 0;
                    }
                    crate::logic::guards::GuardState::save(key, guard);
                },
            }
        }
        fn add_guard_troops(
            self: @ContractState,
            key: crate::guards::GuardKey,
            ref guard: crate::guards::Guard,
            incoming: Troops,
            amount: u128,
            home: Structure,
            rules: SliceRules,
            timestamp: u64,
            reset_stamina: bool,
        ) {
            assert!(key.slot < home.base.troop_max_guard_count, "invalid guard slot");
            let empty = guard.troops.count == 0;
            let tick = timestamp / rules.tick_config.armies_tick_in_seconds;
            if empty {
                if guard.destroyed_tick != 0 {
                    let seconds: u64 = rules.troop_limit_config.guard_resurrection_delay.into();
                    let duration = rules.tick_config.armies_tick_in_seconds;
                    let delay = seconds / duration + if seconds % duration == 0 {
                        0
                    } else {
                        1
                    };
                    assert!(tick >= Into::<u32, u64>::into(guard.destroyed_tick) + delay, "guard resurrection delay");
                }
                guard.troops.category = incoming.category;
                guard.troops.tier = incoming.tier;
            } else {
                crate::troop_management::assert_matching(incoming, guard.troops);
            }
            crate::troop_management::refill(ref guard.troops, rules, timestamp);
            if empty {
                guard.troops.stamina.set_amount(0);
            }
            if reset_stamina {
                guard.troops.stamina.revert_initial_amount(rules.troop_stamina_config, timestamp);
            }
            guard.troops.count += amount;
            crate::troop_management::assert_size(guard.troops, home.base.level, rules);
        }
    }

    fn guard_loadout(
        game_id: u32, source: crate::troop_management::Army, timestamp: u64, context: crate::commands::ExecutionContext,
    ) -> (u16, (u16, u32), (u16, u32)) {
        let crate::troop_management::Army::Explorer(explorer_id) = source else {
            panic!("guard transfer requires a field army");
        };
        let key = ExplorerKey { game_id, explorer_id };
        (
            crate::logic::progression::held_oaths(key, context),
            crate::logic::army_relics::active_boost(key, crate::army_relics::RelicKind::Blade, timestamp),
            crate::logic::army_relics::active_boost(key, crate::army_relics::RelicKind::Ward, timestamp),
        )
    }

    fn give_up_oaths(game_id: u32, source: crate::troop_management::Army) {
        if let crate::troop_management::Army::Explorer(explorer_id) = source {
            crate::logic::progression::give_up_oaths(ExplorerKey { game_id, explorer_id });
        }
    }

    fn guard_antidote(
        game_id: u32, source: crate::troop_management::Army, timestamp: u64,
    ) -> crate::army_relics::ArmyRelicEffect {
        let crate::troop_management::Army::Explorer(explorer_id) = source else {
            panic!("guard transfer requires a field army");
        };
        let key = crate::army_relics::ArmyRelicEffectKey {
            game_id, explorer_id, kind: crate::army_relics::RelicKind::Antidote,
        };
        match crate::logic::army_relics::effect(key) {
            Some(active) => if timestamp < active.expires_at {
                active
            } else {
                Default::default()
            },
            None => Default::default(),
        }
    }

    fn merge_guard_boosts(ref boosts: crate::troops::TroopBoosts, blade: (u16, u32), ward: (u16, u32), timestamp: u64) {
        let (blade_bps, blade_end) = blade;
        let (ward_bps, ward_end) = ward;
        if boosts.incr_damage_dealt_end_at != 0
            && !crate::relics::bonus_active(boosts.incr_damage_dealt_end_at, timestamp) {
            boosts.incr_damage_dealt_percent_num = 0;
            boosts.incr_damage_dealt_end_at = 0;
        }
        if blade_bps > boosts.incr_damage_dealt_percent_num
            || (blade_bps != 0
                && blade_bps == boosts.incr_damage_dealt_percent_num
                && blade_end > boosts.incr_damage_dealt_end_at) {
            boosts.incr_damage_dealt_percent_num = blade_bps;
            boosts.incr_damage_dealt_end_at = blade_end;
        }
        if boosts.decr_damage_gotten_end_at != 0
            && !crate::relics::bonus_active(boosts.decr_damage_gotten_end_at, timestamp) {
            boosts.decr_damage_gotten_percent_num = 0;
            boosts.decr_damage_gotten_end_at = 0;
        }
        if ward_bps > boosts.decr_damage_gotten_percent_num
            || (ward_bps != 0
                && ward_bps == boosts.decr_damage_gotten_percent_num
                && ward_end > boosts.decr_damage_gotten_end_at) {
            boosts.decr_damage_gotten_percent_num = ward_bps;
            boosts.decr_damage_gotten_end_at = ward_end;
        }
    }

    #[abi(embed_v0)]
    impl Actions of crate::commands::ICreateExplorer<ContractState> {
        fn create_explorer(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: CreateExplorer,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(game_id, context);

            self.authorize(game_id, context);
            let home = crate::logic::troops::owned_structure(game_id, command.structure_id, actor);
            super::expire_home_armies(ResourceKey { game_id, entity_id: command.structure_id }, context);
            self
                .pay_troops(
                    game_id,
                    command.structure_id,
                    troop_type(command.category),
                    troop_tier(command.tier),
                    command.amount,
                    context.timestamp,
                    context,
                );
            let rules = context.rules.unbox();
            assert!(command.amount > 0, "empty army allocation");
            let category = troop_type(command.category);
            let tier = troop_tier(command.tier);
            let id = crate::entity_ids::allocate_home(game_id, command.structure_id);
            let origin = super::army_home(ResourceKey { game_id, entity_id: command.structure_id }, context);
            let coord = neighbor(origin, command.direction);
            super::open_deployment(game_id, origin, coord, context);
            assert!(
                command.amount <= crate::troops::max_army_size(rules.troop_limit_config, home.base.level, tier).into()
                    * RESOURCE_PRECISION,
                "army size limit",
            );
            let mut troops = initial_troops(category, tier, command.amount, rules, context.timestamp);
            troops
                .stamina =
                    super::deployed_stamina(ExplorerKey { game_id, explorer_id: id }, command, home, troops, context);
            crate::logic::map::MapState::occupy(
                tile_key(game_id, coord), id, crate::troops::troop_occupier(troops), false,
            );
            crate::logic::troops::TroopState::create(
                ExplorerKey { game_id, explorer_id: id },
                crate::troops::ExplorerRecord { owner: command.structure_id, troops },
            );
            self
                .resources_dispatcher(game_id)
                .initialize_explorer_resources(
                    ResourceKey { game_id, entity_id: id }, command.amount, crate::commands::resource_context(context),
                );
            crate::logic::quest_progress::deployed(
                ResourceKey { game_id, entity_id: command.structure_id }, home.base.category, context.timestamp,
            );
            self
                .emit_troop_story(
                    game_id,
                    actor,
                    id,
                    crate::ownership::Story::ExplorerCreateStory(
                        crate::troop_management::ExplorerCreated {
                            explorer_id: id,
                            structure_id: command.structure_id,
                            category,
                            tier,
                            amount: command.amount,
                            spawn_direction: command.direction.try_into().expect('invalid direction'),
                        },
                    ),
                    context.timestamp,
                );
        }
    }

    fn troop_type(value: u8) -> TroopType {
        match value {
            0 => TroopType::Knight,
            1 => TroopType::Paladin,
            2 => TroopType::Archer,
            _ => panic!("invalid troop type"),
        }
    }
    fn troop_tier(value: u8) -> TroopTier {
        match value {
            0 => TroopTier::T1,
            1 => TroopTier::T2,
            2 => TroopTier::T3,
            _ => panic!("invalid troop tier"),
        }
    }
    fn initial_troops(category: TroopType, tier: TroopTier, count: u128, rules: SliceRules, timestamp: u64) -> Troops {
        let mut troops = Troops { category, tier, count, ..Default::default() };
        troops
            .stamina
            .refill(
                ref troops.boosts,
                category,
                tier,
                rules.troop_stamina_config,
                rules.tick_config.armies_tick_in_seconds,
                timestamp,
            );
        troops
    }
    #[abi(embed_v0)]
    impl BattleResolution of crate::troops::IBattleResolution<ContractState> {
        fn spend_claim(
            ref self: ContractState,
            key: ExplorerKey,
            mut attacker: ExplorerTroops,
            destination: crate::troops::Coord,
            context: crate::commands::ActionContext,
        ) -> ExplorerTroops {
            let context = crate::commands::execution_context(key.game_id, context);
            assert!(crate::geometry::adjacent(attacker.coord, destination), "structure claim requires adjacency");
            let rules = context.rules.unbox();
            attacker
                .troops
                .stamina
                .spend(
                    ref attacker.troops.boosts,
                    attacker.troops.category,
                    attacker.troops.tier,
                    rules.troop_stamina_config,
                    crate::oaths::attack_stamina(
                        crate::logic::progression::held_oaths(key, context),
                        rules.troop_stamina_config.stamina_attack_req,
                    )
                        .into(),
                    rules.tick_config.armies_tick_in_seconds,
                    context.timestamp,
                    true,
                );
            crate::logic::troops::TroopState::save(key, crate::troops::ExplorerRecordTrait::into_record(attacker));
            attacker
        }
        fn expire_explorer(
            ref self: ContractState,
            key: ExplorerKey,
            explorer: ExplorerTroops,
            context: crate::commands::ActionContext,
        ) {
            let day = crate::logic::army_days::require(key);
            let context = crate::commands::execution_context(key.game_id, context);
            if let Some(survivors) = super::expire_explorer(key, explorer, context) {
                crate::logic::stores::send_troops_home(
                    ResourceKey { game_id: key.game_id, entity_id: explorer.owner }, day, array![survivors].span(),
                );
            }
        }
        fn expire_home_armies(ref self: ContractState, home: ResourceKey, context: crate::commands::ActionContext) {
            super::expire_home_armies(home, crate::commands::execution_context(home.game_id, context));
        }
        fn command_explorer(
            self: @ContractState,
            key: ExplorerKey,
            actor: Option<ContractAddress>,
            game_context: crate::commands::ActionContext,
        ) -> ExplorerTroops {
            let game_context = crate::commands::execution_context(key.game_id, game_context);
            match actor {
                Some(actor) => crate::logic::troops::authorized_explorer(
                    key, actor, game_context.timestamp, game_context,
                ),
                None => crate::logic::troops::active_explorer(key, game_context.timestamp, game_context),
            }
        }
        fn twins_companion(
            self: @ContractState,
            key: ExplorerKey,
            attacker: ExplorerTroops,
            game_context: crate::commands::ActionContext,
        ) -> Option<crate::troops::Troops> {
            crate::logic::troops::twins_companion(
                key, attacker, crate::commands::execution_context(key.game_id, game_context),
            )
        }
        fn finish_battle(
            ref self: ContractState,
            key: ExplorerKey,
            explorer: ExplorerTroops,
            before: u128,
            game_context: crate::commands::ActionContext,
        ) {
            if explorer.troops.count == 0 {
                self.destroy_explorer(key, explorer);
                return;
            }
            let game_context = crate::commands::execution_context(key.game_id, game_context);
            self
                .resources_dispatcher(key.game_id)
                .change_explorer_capacity(
                    ResourceKey { game_id: key.game_id, entity_id: key.explorer_id },
                    before - explorer.troops.count,
                    false,
                    crate::commands::resource_context(game_context),
                );
            crate::logic::troops::TroopState::save(key, crate::troops::ExplorerRecordTrait::into_record(explorer));
        }
    }
}

pub mod troop_helpers {
    use crate::commands::ExecutionContext;
    use crate::game::assert_playing;
    use crate::geometry::tile_key;
    use crate::logic::release::ReleaseState;
    use crate::map::{IMapLogicDispatcherTrait, IMapLogicLibraryDispatcher};
    use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};
    use crate::rules::{RESOURCE_PRECISION, SliceRules};
    use crate::structures::IStructureOperationsLibraryDispatcher;
    use crate::troops::{Coord, ExplorerKey, ExplorerTroops};
    #[generate_trait]
    pub impl TroopHelpers<
        TContractState, impl Release: ReleaseState::HasComponent<TContractState>, +Drop<TContractState>,
    > of TroopHelpersTrait<TContractState> {
        fn reinforcement_origin(
            self: @TContractState, home: ResourceKey, supply_post: Option<u64>, context: ExecutionContext,
        ) -> Coord {
            let Some(site_id) = supply_post else {
                return super::army_home(home, context);
            };
            let today = crate::logic::army_days::today(context.game.unbox(), context.timestamp);
            let key = crate::expeditions::ExpeditionDiscoveryKey {
                game_id: home.game_id, structure_id: home.entity_id, epoch: today,
            };
            assert!(crate::logic::veil_boss::outpost(key) == Some(site_id), "not today's Outpost");
            crate::expeditions::site(
                crate::logic::settlement::spacing(),
                crate::entity_ids::namespace(home.entity_id),
                today,
                crate::expeditions::VEIL,
            )
        }

        fn reveal_depth_arrival(
            ref self: TContractState, game_id: u32, coord: Coord, game_context: crate::commands::ExecutionContext,
        ) {
            let key = tile_key(game_id, coord);
            if crate::logic::map::tile(key).is_none() {
                crate::logic::map::MapState::reveal(
                    key, self.map_dispatcher(game_id).biome(key, crate::commands::biome_context(game_context)),
                );
            }
        }

        fn authorize(self: @TContractState, game_id: u32, context: ExecutionContext) -> SliceRules {
            assert_playing(context.game.unbox(), context.timestamp);
            context.rules.unbox()
        }
        fn resources_dispatcher(self: @TContractState, game_id: u32) -> IResourceOperationsLibraryDispatcher {
            IResourceOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(game_id, crate::slots::RESOURCES),
            }
        }
        fn structures_dispatcher(self: @TContractState, game_id: u32) -> IStructureOperationsLibraryDispatcher {
            IStructureOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(game_id, crate::slots::STRUCTURES),
            }
        }
        fn map_dispatcher(self: @TContractState, game_id: u32) -> IMapLogicLibraryDispatcher {
            IMapLogicLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::MAP) }
        }

        fn pay_movement(
            ref self: TContractState,
            game_id: u32,
            ref explorer: ExplorerTroops,
            rules: SliceRules,
            biome: crate::biome::Biome,
            exploring: bool,
            oaths: u16,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            crate::troops::spend_stamina(ref explorer, rules, biome, exploring, oaths, timestamp);
            self.pay_food(game_id, explorer, rules, exploring, timestamp, game_context);
        }
        fn pay_food(
            ref self: TContractState,
            game_id: u32,
            explorer: ExplorerTroops,
            rules: SliceRules,
            exploring: bool,
            timestamp: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            let stamina = rules.troop_stamina_config;
            let (wheat, fish) = if exploring {
                (stamina.stamina_explore_wheat_cost, stamina.stamina_explore_fish_cost)
            } else {
                (stamina.stamina_travel_wheat_cost, stamina.stamina_travel_fish_cost)
            };
            let units = explorer.troops.count / RESOURCE_PRECISION;
            self
                .resources_dispatcher(game_id)
                .spend_food(
                    ResourceKey { game_id, entity_id: explorer.owner },
                    wheat.into() * units,
                    fish.into() * units,
                    timestamp,
                    crate::commands::resource_context(game_context),
                );
        }

        fn destroy_explorer(ref self: TContractState, key: ExplorerKey, explorer: ExplorerTroops) {
            super::destroy_explorer(key, explorer);
        }
    }
}

fn army_home(home: ResourceKey, context: crate::commands::ExecutionContext) -> crate::troops::Coord {
    if crate::rules::DAYS_IN_PLAY {
        let today = crate::logic::army_days::today(context.game.unbox(), context.timestamp);
        crate::expeditions::site(
            crate::logic::settlement::spacing(), crate::entity_ids::namespace(home.entity_id), today, 0,
        )
    } else {
        crate::structures::structure_coord(home)
    }
}

#[inline(always)]
fn open_deployment(
    game_id: u32, origin: crate::troops::Coord, coord: crate::troops::Coord, context: crate::commands::ExecutionContext,
) {
    if crate::rules::DAYS_IN_PLAY {
        crate::logic::map::raise_expedition_home(
            crate::geometry::tile_key(game_id, origin), crate::commands::biome_context(context),
        );
    }
    assert_deployable(game_id, coord);
}

#[inline(always)]
fn assert_deployable(game_id: u32, coord: crate::troops::Coord) {
    let destination = crate::logic::map::tile(crate::geometry::tile_key(game_id, coord))
        .expect('deployment tile unexplored');
    let biome = destination.data / crate::map::BIOME_SCALE % crate::map::BYTE_RANGE;
    assert!(biome > 0 && biome <= 17, "deployment tile unexplored");
}

#[inline(always)]
fn deployed_stamina(
    key: ExplorerKey,
    command: crate::commands::CreateExplorer,
    home: Structure,
    troops: crate::troops::Troops,
    context: crate::commands::ExecutionContext,
) -> crate::troops::StaminaSource {
    let rules = context.rules.unbox();
    let allowance = if home.base.category == crate::taxonomy::REALM_CATEGORY {
        crate::logic::construction::army_allowance(
            ResourceKey { game_id: key.game_id, entity_id: command.structure_id }, home, troops.category, rules,
        )
    } else {
        0
    };
    crate::logic::army_slots::allocate(
        key,
        crate::troops::ArmySlotAllocation {
            slot: command.slot,
            home: command.structure_id,
            day: crate::logic::army_days::today(context.game.unbox(), context.timestamp),
            allowance,
            initial: crate::stamina::StaminaSourceTrait::inline(troops.stamina),
            category: troops.category,
            tier: troops.tier,
            stamina_config: rules.troop_stamina_config,
        },
    )
}

// Share the existing game-pinned authorization/stamina path across command domains.
pub fn command_explorer(
    key: ExplorerKey, actor: Option<ContractAddress>, timestamp: u64, context: crate::commands::ExecutionContext,
) -> ExplorerTroops {
    let state = crate::state::read();
    let release_id = state.game_releases.read(key.game_id);
    assert!(release_id != 0, "game has no release");
    crate::troops::IBattleResolutionDispatcherTrait::command_explorer(
        crate::troops::IBattleResolutionLibraryDispatcher {
            class_hash: crate::logic::release::release_class(release_id, crate::slots::TROOPS),
        },
        key,
        actor,
        crate::commands::ActionContext { timestamp, ..crate::commands::action_context(context) },
    )
}

#[inline(never)]
fn expire_home_armies(home: ResourceKey, context: crate::commands::ExecutionContext) {
    let today = crate::logic::army_days::today(context.game.unbox(), context.timestamp);
    let mut ended = today;
    let mut survivors = array![];
    for id in home_armies(home) {
        let key = ExplorerKey { game_id: home.game_id, explorer_id: *id };
        let army = explorer(key).expect('missing home army');
        let day = crate::logic::army_days::require(key);
        if day != today {
            ended = day;
            if let Some(troops) = expire_explorer(key, army, context) {
                survivors.append(troops);
            }
        } else if crate::logic::deep_armies::is_dead(key, army, context) {
            reap_deep_explorer(key, army, context);
        }
    }
    crate::logic::stores::send_troops_home(home, ended, survivors.span());
}

#[inline(never)]
fn expire_explorer(
    key: ExplorerKey, mut explorer: ExplorerTroops, context: crate::commands::ExecutionContext,
) -> Option<crate::resources::ResourceAmount> {
    let today = crate::logic::army_days::today(context.game.unbox(), context.timestamp);
    assert!(crate::logic::army_days::require(key) < today, "army has not expired");
    explorer = crate::logic::army_slots::resolve(key, explorer, None);
    explorer = crate::logic::deep_armies::settle(key, explorer, context);
    if explorer.troops.count == 0 {
        return None;
    }
    end_explorer(key, explorer, false);
    Some(
        crate::resources::ResourceAmount {
            resource_type: crate::troops::stock_resource(explorer.troops.category, explorer.troops.tier),
            amount: explorer.troops.count,
        },
    )
}

fn reap_deep_explorer(key: ExplorerKey, explorer: ExplorerTroops, context: crate::commands::ExecutionContext) {
    let resolved = crate::logic::army_slots::resolve(key, explorer, None);
    let settled = crate::logic::deep_armies::settle(key, resolved, context);
    assert!(settled.troops.count == 0, "living army cannot be reaped");
}

pub fn destroy_explorer(key: ExplorerKey, explorer: ExplorerTroops) {
    end_explorer(key, explorer, true);
}

fn end_explorer(key: ExplorerKey, explorer: ExplorerTroops, lost: bool) {
    crate::logic::army_slots::release(key, explorer, lost);
    IResourceOperationsLibraryDispatcher {
        class_hash: crate::logic::release::class_of(key.game_id, crate::slots::RESOURCES),
    }
        .destroy_resources(ResourceKey { game_id: key.game_id, entity_id: key.explorer_id });
    crate::logic::map::MapState::vacate(crate::geometry::tile_key(key.game_id, explorer.coord), key.explorer_id);
    crate::logic::troops::TroopState::destroy(key);
}

pub fn twins_companion(
    key: ExplorerKey, attacker: ExplorerTroops, context: crate::commands::ExecutionContext,
) -> Option<crate::troops::Troops> {
    let owner = crate::logic::combat::explorer_owner(key, attacker);
    let today = crate::logic::army_days::today(context.game.unbox(), context.timestamp);
    let mut largest: Option<crate::troops::Troops> = None;
    for direction in 0_u8..6 {
        let Some(coord) = crate::geometry::checked_neighbor_at_distance(attacker.coord, direction, 1) else {
            continue;
        };
        let Some(occupant) = crate::logic::map::occupancy(crate::geometry::tile_key(key.game_id, coord)) else {
            continue;
        };
        if occupant.is_structure || !crate::taxonomy::is_explorer(occupant.category) {
            continue;
        }
        let twin_key = ExplorerKey { game_id: key.game_id, explorer_id: occupant.entity_id };
        if crate::logic::army_days::require(twin_key) != today {
            continue;
        }
        let twin = active_explorer(twin_key, context.timestamp, context);
        if twin.troops.count == 0 || crate::logic::combat::explorer_owner(twin_key, twin) != owner {
            continue;
        }
        let larger = match largest {
            Some(troops) => troops.count < twin.troops.count,
            None => true,
        };
        if larger {
            largest = Some(twin.troops);
        }
    }
    largest
}
