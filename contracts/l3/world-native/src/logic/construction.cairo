pub mod building_output;

fn opens_at(category: u8) -> u8 {
    assert!(category > 0 && category <= crate::buildings::BOARD_CATEGORY_COUNT, "invalid building category");
    *crate::balance::structures::OPENS_AT_LEVELS.span().at(category.into() - 1)
}

#[starknet::contract]
pub mod ConstructionLogic {
    use starknet::ContractAddress;
    use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess};
    use crate::buildings::{Building, BuildingKey};
    use crate::events::RowSet;
    use crate::game::assert_playing;
    use crate::logic::buildings::BuildingState;
    use crate::logic::construction::building_output::{
        CASTLE_PLOT, category_at, gardens, holds, is_nature_place, is_troop_output, nature_gain, output, output_level,
        places_touching, production_percent, realm_output, standing_buildings, touches_garden,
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
            let board = crate::logic::buildings::board();
            self.assert_board_category(key, command.category);
            assert_facing(command.category, command.facing);
            self.settle_before_store_change(key, command.category, context);
            self.erect_building(key, actor, location, coord, command.category, context.timestamp);
            self.change_board_building(key, base, coord, command.category, board, true, context);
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
                record_board(key, base.level, coord);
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
            self.buildings.remove(location, building);
            let board = crate::logic::buildings::board();
            self.change_board_building(key, base, coord, building.category, board, false, context);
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
            let before = crate::logic::research::level(key, command.row);
            let level = before + 1;
            crate::research::assert_learnable(row, level, base.level);
            let increase = context.rules.unbox().building_config.base_cost_percent_increase;
            self.pay_research(key, crate::logic::research::essence_price(row, level, increase), context);
            crate::logic::achievements::record(key, crate::achievements::SCHOLAR, 1);
            if command.row == crate::research::DOCTRINE_RESEARCH {
                self.follow_doctrine(key, command.troop, level, context);
            } else {
                crate::logic::research::write(key, command.row, level);
                self.apply_research(key, base, command.row, crate::logic::buildings::board(), before, level, context);
            }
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
            self
                .resources_dispatcher(game_id)
                .settle_production(key, context.timestamp, crate::commands::resource_context(context));
            crate::logic::upgrades::pay(key, next_level, context);
            crate::logic::structures::StructureState::upgrade(
                key, record.base, context.rules.unbox().troop_limit_config,
            );
            if record.base.category == crate::taxonomy::REALM_CATEGORY {
                if self.has_castle(key) {
                    self.raise_castle_labor(key, record.base.level, next_level, context);
                }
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
    fn record_board(key: ResourceKey, level: u8, built: Coord) {
        crate::logic::achievements::record_best(key, crate::achievements::BUILDER, standing_buildings(key));
        if touches_garden(key, built) {
            crate::logic::achievements::record_best(key, crate::achievements::GARDENER, gardens(key, level));
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn settle_before_store_change(
            ref self: ContractState, key: ResourceKey, category: u8, context: crate::commands::ExecutionContext,
        ) {
            if crate::logic::stores::is_store_building(category) {
                self
                    .resources_dispatcher(key.game_id)
                    .settle_production(key, context.timestamp, crate::commands::resource_context(context));
            }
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
            let previous: u8 = crate::logic::research::level(key, crate::research::DOCTRINE_KIND).try_into().unwrap();
            let mut changed = array![crate::research::doctrine_resource(kind)];
            if previous != 0 && previous != kind {
                changed.append(crate::research::doctrine_resource(previous));
            }
            for resource_type in changed.span() {
                self.switch_troop_output(key, *resource_type, false, game_context);
            }
            crate::logic::research::write(key, crate::research::DOCTRINE_RESEARCH, level);
            if previous != kind {
                crate::logic::research::write(key, crate::research::DOCTRINE_KIND, kind.into());
            }
            for resource_type in changed.span() {
                self.switch_troop_output(key, *resource_type, true, game_context);
            }
        }
        fn switch_troop_output(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            starting: bool,
            game_context: crate::commands::ExecutionContext,
        ) {
            let sum = self.data.buildings.troop_output.read((key.game_id, key.entity_id, resource_type));
            let rate = realm_output(sum, production_percent(key, resource_type));
            self.change_running_rate(key, resource_type, rate, starting, game_context);
        }
        fn change_troop_sum(
            ref self: ContractState, key: ResourceKey, resource_type: u8, rate: u64, adding: bool,
        ) -> u64 {
            let place = (key.game_id, key.entity_id, resource_type);
            let before = self.data.buildings.troop_output.read(place);
            let after = if adding {
                before + rate
            } else {
                before - rate
            };
            self.data.buildings.troop_output.write(place, after);
            let percent = production_percent(key, resource_type);
            if adding {
                realm_output(after, percent) - realm_output(before, percent)
            } else {
                realm_output(before, percent) - realm_output(after, percent)
            }
        }
        fn apply_research(
            ref self: ContractState,
            key: ResourceKey,
            base: StructureBase,
            row: u8,
            board: crate::buildings::BoardRules,
            before: u16,
            after: u16,
            game_context: crate::commands::ExecutionContext,
        ) {
            for category in 1..=crate::buildings::BOARD_CATEGORY_COUNT {
                if crate::research::output_research(category) == Some(row) {
                    self.change_researched_output(key, base, category, board, before, after, game_context);
                }
            }
        }
        fn change_researched_output(
            ref self: ContractState,
            key: ResourceKey,
            base: StructureBase,
            category: u8,
            board: crate::buildings::BoardRules,
            before: u16,
            after: u16,
            game_context: crate::commands::ExecutionContext,
        ) {
            let count: u64 = self.standing(key, category).into();
            if count == 0 {
                return;
            }
            let none = array![].span();
            let (resource_type, old_rate) = output(base, category, board, before, none);
            let (_, new_rate) = output(base, category, board, after, none);
            self.move_board_output(key, resource_type, old_rate * count, new_rate * count, game_context);
        }
        fn change_board_building(
            ref self: ContractState,
            key: ResourceKey,
            base: StructureBase,
            coord: Coord,
            category: u8,
            board: crate::buildings::BoardRules,
            adding: bool,
            game_context: crate::commands::ExecutionContext,
        ) {
            if is_nature_place(category) {
                self.change_touched_buildings(key, base, coord, category, board, adding, game_context);
                return;
            }
            let places = places_touching(key, coord, coord).span();
            let (resource_type, rate) = output(base, category, board, output_level(key, category), places);
            self.change_board_output(key, resource_type, rate, adding, game_context);
        }
        fn change_touched_buildings(
            ref self: ContractState,
            key: ResourceKey,
            base: StructureBase,
            coord: Coord,
            place: u8,
            board: crate::buildings::BoardRules,
            adding: bool,
            game_context: crate::commands::ExecutionContext,
        ) {
            for direction in 0_u8..6 {
                let touched = crate::geometry::neighbor(coord, direction);
                if touched == CASTLE_PLOT {
                    continue;
                }
                let category = category_at(key, touched);
                if nature_gain(place, category) == 0 {
                    continue;
                }
                let mut places = places_touching(key, touched, coord);
                if holds(places.span(), place) {
                    continue;
                }
                let level = output_level(key, category);
                let (resource_type, without) = output(base, category, board, level, places.span());
                places.append(place);
                let (_, with) = output(base, category, board, level, places.span());
                if adding {
                    self.move_board_output(key, resource_type, without, with, game_context);
                } else {
                    self.move_board_output(key, resource_type, with, without, game_context);
                }
            }
        }
        fn move_board_output(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            before: u64,
            after: u64,
            game_context: crate::commands::ExecutionContext,
        ) {
            if before != after {
                self.change_board_output(key, resource_type, before, false, game_context);
                self.change_board_output(key, resource_type, after, true, game_context);
            }
        }
        fn change_board_output(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            rate: u64,
            adding: bool,
            game_context: crate::commands::ExecutionContext,
        ) {
            if rate == 0 {
                return;
            }
            let change = if is_troop_output(resource_type) {
                self.change_troop_sum(key, resource_type, rate, adding)
            } else {
                rate
            };
            self.change_running_rate(key, resource_type, change, adding, game_context);
        }
        fn change_running_rate(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            rate: u64,
            adding: bool,
            game_context: crate::commands::ExecutionContext,
        ) {
            if rate == 0 {
                return;
            }
            let resources = self.resources_dispatcher(key.game_id);
            let context = crate::commands::resource_context(game_context);
            if adding {
                resources
                    .start_production(
                        key, resource_type, rate, crate::resources::UNLIMITED_OUTPUT, game_context.timestamp, context,
                    );
            } else {
                resources.stop_production(key, resource_type, rate, game_context.timestamp, context);
            }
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
        fn raise_castle_labor(
            ref self: ContractState,
            key: ResourceKey,
            level: u8,
            next_level: u8,
            context: crate::commands::ExecutionContext,
        ) {
            let resources = self.resources_dispatcher(key.game_id);
            let resource_context = crate::commands::resource_context(context);
            resources
                .stop_production(
                    key,
                    crate::resources::LABOR,
                    crate::logic::resources::level_labor_rate(level),
                    context.timestamp,
                    resource_context,
                );
            resources
                .start_production(
                    key,
                    crate::resources::LABOR,
                    crate::logic::resources::level_labor_rate(next_level),
                    crate::resources::UNLIMITED_OUTPUT,
                    context.timestamp,
                    resource_context,
                );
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
