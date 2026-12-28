pub mod building_output;
pub mod fishing;
pub mod pets;

fn opens_at(category: u8) -> u8 {
    assert!(category > 0 && category <= crate::buildings::BOARD_CATEGORY_COUNT, "invalid building category");
    *crate::balance::structures::OPENS_AT_LEVELS.span().at(category.into() - 1)
}

#[starknet::contract]
pub mod ConstructionLogic {
    use starknet::ContractAddress;
    use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
    use crate::buildings::{Building, BuildingKey};
    use crate::events::RowSet;
    use crate::game::assert_playing;
    use crate::logic::buildings::BuildingState;
    use crate::logic::construction::building_output::{
        Board, CASTLE_PLOT, board_output, category_at, gardens, is_nature_place, production_percent, read_board,
        realm_output, standing_buildings,
    };
    use crate::logic::release::ReleaseState;
    use crate::logic::structures::StructureState;
    use crate::map::TileKey;
    use crate::ownership::StoryEvent;
    use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};
    use crate::structures::StructureBase;
    use crate::troops::Coord;
    component!(path: BuildingState, storage: buildings, event: BuildingEvent);
    impl BuildingInternal = BuildingState::InternalImpl<ContractState>;
    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    impl LifeInternal = ReleaseState::InternalImpl<ContractState>;

    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[flat]
        pub data: crate::state::Storage,
        #[substorage(v0)]
        release: ReleaseState::Storage,
        #[substorage(v0)]
        buildings: BuildingState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        ReleaseEvent: ReleaseState::Event,
        StructureEvent: StructureState::Event,
        BuildingEvent: BuildingState::Event,
        StoryEvent: StoryEvent,
        RowSet: RowSet,
    }

    #[abi(embed_v0)]
    impl BuildingRules of crate::buildings::IBuildingRules<ContractState> {
        #[cfg(feature: "test_support")]
        fn building_rule(
            self: @ContractState, key: crate::buildings::BuildingRuleKey,
        ) -> crate::buildings::BuildingRule {
            self.buildings.rule(key)
        }
    }

    #[abi(embed_v0)]
    impl FrontierDiscovery of crate::expeditions::IFrontierDiscovery<ContractState> {
        fn expedition_discovery(
            self: @ContractState, key: crate::expeditions::ExpeditionDiscoveryKey,
        ) -> Option<crate::expeditions::ExpeditionDiscovery> {
            crate::logic::expeditions::discovery(key)
        }
    }
    #[abi(embed_v0)]
    impl ExpeditionReveal of crate::discovery::IExpeditionReveal<ContractState> {
        fn reveal_expedition_tile(
            ref self: ContractState,
            key: TileKey,
            explorer_id: u64,
            seed: u256,
            context: crate::commands::ActionContext,
        ) -> crate::discovery::Discovery {
            crate::logic::discovery::reveal(key, explorer_id, seed, context)
        }
    }
    #[abi(embed_v0)]
    impl LayerGuardians of crate::discovery::ILayerGuardians<ContractState> {
        fn raise_guardian(
            ref self: ContractState, home: ResourceKey, center: Coord, context: crate::commands::ActionContext,
        ) {
            crate::logic::discovery::raise_guardian(home, center, context);
        }
    }
    #[abi(embed_v0)]
    impl BuildingCommands of crate::buildings::IBuildingCommands<ContractState> {
        fn create_building(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::buildings::CreateBuilding,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(game_id, context);

            let key = ResourceKey { game_id, entity_id: command.structure_id };
            let base = crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            let coord = crate::logic::buildings::resolve_building_coord(base, command.directions);
            let location = crate::logic::buildings::building_key(key, coord);
            let rule = self.buildings.rule(crate::buildings::BuildingRuleKey { game_id, category: command.category });
            self.assert_board_category(key, command.category);
            assert_facing(command.category, command.facing);
            self.settle_before_store_change(key, command.category, context);
            self.erect_building(key, actor, location, coord, command.category, context.timestamp);
            let board = self.refresh_board(key, base, context);
            let count = self.standing(key, command.category);
            let labor_paid = crate::logic::buildings::pay_building_costs(
                key,
                actor,
                coord,
                command.category,
                count,
                rule.simple_cost,
                context.rules.unbox().building_config.base_cost_percent_increase,
                context.timestamp,
                context,
            );
            let building = self.buildings.building(location).unwrap();
            self.buildings.write_building(location, Building { labor_paid, ..building });
            self.buildings.turn(location, command.facing);
            if crate::logic::stores::is_store_building(command.category) {
                self.unload_cart(key, context);
            }
            if base.category == crate::taxonomy::REALM_CATEGORY {
                record_board(key, board);
            }
            crate::logic::quest_progress::upgraded(key, base.category, context.timestamp);
            ()
        }
        fn destroy_building(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::buildings::ChangeBuilding,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(game_id, context);

            let key = ResourceKey { game_id, entity_id: command.structure_id };
            let base = crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            let coord = Coord { alt: false, ..command.coord };
            let location = crate::logic::buildings::building_key(key, coord);
            let building = self.buildings.building(location).expect('missing building');
            assert!(building.category != 25 || coord != CASTLE_PLOT, "cannot destroy labor building");
            self.settle_before_store_change(key, building.category, context);
            if building.category == crate::research::PASTURE {
                super::pets::empty_pasture(key, coord);
            } else if building.category == crate::research::POND {
                super::fishing::empty_pond(key, coord);
            }
            self.buildings.remove(location, building);
            let board = crate::logic::buildings::board();
            self.refresh_board(key, base, context);
            let refund = crate::math::PercentageImpl::get(building.labor_paid, board.demolition_refund_bps.into());
            self
                .resources_dispatcher(game_id)
                .grant_resource(key, 23, refund, context.timestamp, crate::commands::resource_context(context));
            crate::logic::buildings::emit_building_change(
                key, actor, coord, building.category, crate::ownership::BuildingChange::Destroyed, context.timestamp,
            );
            ()
        }
        fn pause_building_production(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::buildings::ChangeBuilding,
            context: crate::commands::ActionContext,
        ) -> () {
            self.refuse_pause(game_id, actor, command, context)
        }
        fn resume_building_production(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::buildings::ChangeBuilding,
            context: crate::commands::ActionContext,
        ) -> () {
            self.refuse_pause(game_id, actor, command, context)
        }
    }

    #[abi(embed_v0)]
    impl Pets of crate::pets::IPets<ContractState> {
        fn house_pet(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::pets::HousePet,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let key = ResourceKey { game_id, entity_id: command.structure_id };
            let base = crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            super::pets::house(key, command.pet_id, command.pasture);
            self.refresh_board(key, base, context);
        }
        fn free_beast(
            ref self: ContractState,
            site: ResourceKey,
            explorer_id: u64,
            home_id: u64,
            beast: crate::pets::Beast,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(site.game_id, context);
            let home = ResourceKey { game_id: site.game_id, entity_id: home_id };
            let base = crate::logic::structures::record(home).base;
            if base.category != crate::taxonomy::REALM_CATEGORY {
                return;
            }
            let mut raw_root = context.raw_root;
            let seed = crate::random::game_root(ref raw_root, site.game_id);
            if super::pets::free_beast(site, explorer_id, home, beast, seed, context.timestamp) {
                self.refresh_board(home, base, context);
            }
        }
    }

    #[abi(embed_v0)]
    impl Fishing of crate::fishing::IFishing<ContractState> {
        fn catch_fish(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::fishing::CatchFish,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let key = ResourceKey { game_id, entity_id: command.structure_id };
            let base = crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            let coord = pond_at(key, command.pond);
            let mut raw_root = context.raw_root;
            let seed = crate::random::game_root(ref raw_root, game_id);
            let tiles = super::building_output::joined_tiles(key, base.level, coord);
            if super::fishing::catch_fish(key, coord, tiles, seed, context.timestamp) {
                self.refresh_board(key, base, context);
            }
        }
        fn keep_fish(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::fishing::KeepFish,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let key = ResourceKey { game_id, entity_id: command.structure_id };
            let base = crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            super::fishing::keep_fish(key, pond_at(key, command.pond), command.room);
            self.refresh_board(key, base, context);
        }
    }

    fn pond_at(key: ResourceKey, coord: Coord) -> Coord {
        let coord = Coord { alt: false, ..coord };
        assert!(super::building_output::category_at(key, coord) == crate::research::POND, "no pond stands here");
        coord
    }

    #[abi(embed_v0)]
    impl ResearchCommands of crate::research::IResearch<ContractState> {
        fn research(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::research::Research,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let key = ResourceKey { game_id, entity_id: command.structure_id };
            let base = crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            assert!(base.category == crate::taxonomy::REALM_CATEGORY, "research requires a realm board");
            crate::research::assert_troop_choice(command.row, command.troop);
            crate::logic::army_days::end_home_armies(key, context);
            let row = crate::logic::research::row(command.row);
            let level = crate::logic::research::level(key, command.row) + 1;
            crate::research::assert_learnable(row, level, base.level);
            let increase = context.rules.unbox().building_config.base_cost_percent_increase;
            self.pay_research(key, crate::logic::research::essence_price(row, level, increase), context);
            crate::logic::achievements::record(key, crate::achievements::SCHOLAR, 1);
            if command.row == crate::research::DOCTRINE_RESEARCH {
                self.follow_doctrine(key, command.troop, level, context);
            } else {
                crate::logic::research::write(key, command.row, level);
            }
            self.refresh_board(key, base, context);
            crate::logic::quest_progress::upgraded(key, base.category, context.timestamp);
        }
    }

    #[inline(never)]
    #[abi(embed_v0)]
    impl Upgrades of crate::upgrades::IStructureUpgrades<ContractState> {
        fn level_up(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            structure_id: u64,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(game_id, context);

            assert_playing(context.game.unbox(), context.timestamp);
            let key = ResourceKey { game_id, entity_id: structure_id };
            let record = crate::logic::structures::record(key);
            let next_level = crate::logic::upgrades::next_level(record, actor);
            self.settle_production(key, context);
            crate::logic::upgrades::pay(key, next_level, context);
            crate::logic::structures::StructureState::upgrade(
                key, record.base, context.rules.unbox().troop_limit_config,
            );
            if record.base.category == crate::taxonomy::REALM_CATEGORY {
                self.refresh_board(key, StructureBase { level: next_level, ..record.base }, context);
                crate::logic::achievements::record_best(key, crate::achievements::CROWN, next_level.into());
            }
            self.unload_cart(key, context);
            crate::logic::upgrades::emit_level_up(key, actor, next_level, context.timestamp);
            ()
        }
    }
    fn assert_facing(category: u8, facing: u8) {
        assert!(facing < crate::buildings::FACINGS, "building faces one of six sides");
        assert!(facing == 0 || !is_nature_place(category), "a place of nature is never turned");
    }
    fn record_board(key: ResourceKey, board: Board) {
        crate::logic::achievements::record_best(key, crate::achievements::BUILDER, standing_buildings(key));
        crate::logic::achievements::record_best(key, crate::achievements::GARDENER, gardens(board));
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn settle_before_store_change(
            ref self: ContractState, key: ResourceKey, category: u8, context: crate::commands::ExecutionContext,
        ) {
            if crate::logic::stores::is_store_building(category) {
                self.settle_production(key, context);
            }
        }
        fn settle_production(ref self: ContractState, key: ResourceKey, context: crate::commands::ExecutionContext) {
            self
                .resources_dispatcher(key.game_id)
                .settle_production(key, context.timestamp, crate::commands::resource_context(context));
        }
        fn unload_cart(ref self: ContractState, key: ResourceKey, context: crate::commands::ExecutionContext) {
            crate::resources::IRealmStoresDispatcherTrait::unload_cart(
                crate::resources::IRealmStoresLibraryDispatcher {
                    class_hash: crate::logic::release::class_of(key.game_id, crate::slots::RESOURCES),
                },
                key,
                context.timestamp,
            );
        }
        fn erect_building(
            ref self: ContractState,
            key: ResourceKey,
            actor: ContractAddress,
            location: BuildingKey,
            coord: Coord,
            category: u8,
            timestamp: u64,
        ) {
            let building = Building { category, paused: false, labor_paid: 0 };
            self.buildings.create(location, building);
            self.assert_structure_produces(key, building.category);
            crate::logic::buildings::emit_building_change(
                key, actor, coord, building.category, crate::ownership::BuildingChange::Created, timestamp,
            );
        }
        fn assert_structure_produces(self: @ContractState, key: ResourceKey, category: u8) {
            if category == 25 {
                return;
            }
            let resources = self.data.structures.structures.entry((key.game_id, key.entity_id)).resources_packed.read();
            assert!(crate::buildings::can_produce(category, resources), "structure cannot produce building resource");
        }
        fn assert_board_category(self: @ContractState, key: ResourceKey, category: u8) {
            let level = self.data.structures.structures.entry((key.game_id, key.entity_id)).base.read().level;
            assert!(level >= super::opens_at(category), "building needs a higher realm level");
        }
        // The buildings of a type standing on a realm board; the castle's own labor producer is not a workshop.
        fn standing(self: @ContractState, key: ResourceKey, category: u8) -> u8 {
            let count = crate::buildings::building_count(crate::logic::buildings::counts(key), category);
            if category == crate::research::WORKSHOP {
                count - 1
            } else {
                count
            }
        }
        fn pay_research(
            ref self: ContractState, key: ResourceKey, essence: u128, game_context: crate::commands::ExecutionContext,
        ) {
            let context = crate::commands::resource_context(game_context);
            self.spend(key, crate::resources::ESSENCE, essence, game_context.timestamp, context);
        }
        fn follow_doctrine(
            ref self: ContractState,
            key: ResourceKey,
            kind: u8,
            level: u16,
            game_context: crate::commands::ExecutionContext,
        ) {
            self.settle_production(key, game_context);
            crate::logic::research::write(key, crate::research::DOCTRINE_RESEARCH, level);
            if crate::logic::research::level(key, crate::research::DOCTRINE_KIND) != kind.into() {
                crate::logic::research::write(key, crate::research::DOCTRINE_KIND, kind.into());
            }
        }
        fn refresh_board(
            ref self: ContractState,
            key: ResourceKey,
            base: StructureBase,
            game_context: crate::commands::ExecutionContext,
        ) -> Board {
            let board = read_board(key, base.level);
            for category in crate::research::PRODUCERS.span() {
                self.refresh_output(key, base, board, *category, game_context);
            }
            board
        }
        fn refresh_output(
            ref self: ContractState,
            key: ResourceKey,
            base: StructureBase,
            board: Board,
            category: u8,
            game_context: crate::commands::ExecutionContext,
        ) {
            let resource_type = crate::buildings::produced_resource(category);
            let (made, mut buildings) = board_output(key, base, board, category);
            let mut rate = realm_output(made, production_percent(key, resource_type));
            if category == crate::research::WORKSHOP && self.has_castle(key) {
                rate += crate::logic::resources::level_labor_rate(base.level);
                buildings += 1;
            }
            self
                .resources_dispatcher(key.game_id)
                .set_production(
                    key,
                    resource_type,
                    rate,
                    buildings,
                    game_context.timestamp,
                    crate::commands::resource_context(game_context),
                );
        }

        fn refuse_pause(
            self: @ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: crate::buildings::ChangeBuilding,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let key = ResourceKey { game_id, entity_id: command.structure_id };
            crate::logic::buildings::assert_building_command(key, actor, context.timestamp, context);
            panic!("board buildings cannot pause")
        }
        fn resources_dispatcher(self: @ContractState, game_id: u32) -> IResourceOperationsLibraryDispatcher {
            IResourceOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(game_id, crate::slots::RESOURCES),
            }
        }
        fn spend(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self.resources_dispatcher(key.game_id).spend_resource(key, resource_type, amount, timestamp, game_context);
        }
        fn has_castle(self: @ContractState, key: ResourceKey) -> bool {
            category_at(key, CASTLE_PLOT) == crate::research::WORKSHOP
        }
    }
}

pub fn army_allowance(
    _home_key: crate::resources::ResourceKey,
    home: crate::structures::Structure,
    _category: crate::troops::TroopType,
    rules: crate::rules::SliceRules,
) -> u8 {
    crate::troops::armies_at_level(rules.troop_limit_config, home.base.level).try_into().unwrap()
}
