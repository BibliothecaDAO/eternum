use starknet::storage::StorageMapReadAccess;

#[starknet::contract]
pub mod ConstructionLogic {
    use core::num::traits::Zero;
    use starknet::ContractAddress;
    use starknet::storage::StorageMapReadAccess;
    use crate::buildings::{Building, ChangeBuilding, StructureBuildings, change_count};
    use crate::commands::ExecutionContext;
    use crate::events::RowSet;
    use crate::logic::blitz::base::{PlaceBuildings, castle_for, raised_to, standing_buildings, standing_in_line};
    use crate::logic::buildings::{BuildingState, assert_building_command, emit_building_change};
    use crate::logic::release::ReleaseState;
    use crate::logic::resources::ResourceState;
    use crate::logic::structures::StructureState;
    use crate::map::TileKey;
    use crate::ownership::{BuildingChange, Story, StoryEvent};
    use crate::resources::{ResourceAmount, ResourceKey};
    use crate::structures::StructureBase;
    use crate::troops::Coord;
    component!(path: BuildingState, storage: buildings, event: BuildingEvent);
    impl BuildingInternal = BuildingState::InternalImpl<ContractState>;
    component!(path: ResourceState, storage: resources, event: ResourceEvent);
    impl ResourceInternal = ResourceState::InternalImpl<ContractState>;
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
        #[substorage(v0)]
        resources: ResourceState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        ReleaseEvent: ReleaseState::Event,
        StructureEvent: StructureState::Event,
        BuildingEvent: BuildingState::Event,
        ResourceEvent: ResourceState::Event,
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
            crate::logic::blitz::discovery::reveal(key, explorer_id, seed, context)
        }
    }
    #[abi(embed_v0)]
    impl BaseCommands of crate::logic::blitz::base::IBaseCommands<ContractState> {
        fn place_buildings(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: PlaceBuildings,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let realm = ResourceKey { game_id, entity_id: command.structure_id };
            let base = assert_realm_command(realm, actor, context);
            assert!(base.level >= castle_for(command.category), "the castle does not open this level");
            let mut counts = self.data.buildings.structure_buildings.read((game_id, command.structure_id));
            let standing = standing_copies(counts, command.category);
            self.pay_for_copies(realm, actor, command, standing, context);
            for coord in command.places {
                assert_open_place(base, *coord);
                let location = crate::logic::buildings::building_key(realm, *coord);
                assert!(self.buildings.building(location).is_none(), "building location occupied");
                self
                    .buildings
                    .write_building(location, Building { category: command.category, paused: false, labor_paid: 0 });
                change_count(ref counts, command.category, true);
            }
            self.buildings.write_counts(game_id, command.structure_id, counts);
            let output = output_of(realm, base.category, command.category);
            let placed = command.places.len().try_into().unwrap();
            self.start_output(crate::logic::stores::stock(game_id, actor), output, placed, context.timestamp);
        }
        fn raise_building(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: ChangeBuilding,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let realm = ResourceKey { game_id, entity_id: command.structure_id };
            let base = assert_realm_command(realm, actor, context);
            let location = crate::logic::buildings::building_key(realm, command.coord);
            let building = self.buildings.building(location).expect('missing building');
            let raised = raised_to(building.category);
            assert!(raised != 0, "building is at its highest level");
            assert!(base.level >= castle_for(raised), "the castle does not open this level");
            let price = self.rule_of(game_id, raised).complex_cost;
            self.pay(realm, actor, command.coord, raised, price, context);
            self.buildings.write_building(location, Building { category: raised, ..building });
            let mut counts = self.data.buildings.structure_buildings.read((game_id, command.structure_id));
            change_count(ref counts, building.category, false);
            change_count(ref counts, raised, true);
            self.buildings.write_counts(game_id, command.structure_id, counts);
            let stock = crate::logic::stores::stock(game_id, actor);
            self.stop_output(stock, output_of(realm, base.category, building.category), 1, context.timestamp);
            self.start_output(stock, output_of(realm, base.category, raised), 1, context.timestamp);
        }
        fn destroy_building(
            ref self: ContractState,
            game_id: u32,
            actor: ContractAddress,
            command: ChangeBuilding,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            let realm = ResourceKey { game_id, entity_id: command.structure_id };
            let base = assert_realm_command(realm, actor, context);
            assert!(command.coord != CASTLE, "cannot destroy the castle");
            let location = crate::logic::buildings::building_key(realm, command.coord);
            let building = self.buildings.building(location).expect('missing building');
            self.buildings.remove(location, building);
            let output = output_of(realm, base.category, building.category);
            self.stop_output(crate::logic::stores::stock(game_id, actor), output, 1, context.timestamp);
            emit_building_change(
                realm, actor, command.coord, building.category, BuildingChange::Destroyed, context.timestamp,
            );
        }
    }

    #[abi(embed_v0)]
    impl OutputTransfer of crate::logic::blitz::base::IOutputTransfer<ContractState> {
        fn move_output(
            ref self: ContractState, place: ResourceKey, from: ContractAddress, to: ContractAddress, timestamp: u64,
        ) {
            let category = crate::logic::structures::record(place).base.category;
            let counts = self.data.buildings.structure_buildings.read((place.game_id, place.entity_id));
            for standing in standing_buildings(counts) {
                let (building, count) = *standing;
                let output = output_of(place, category, building);
                if from.is_non_zero() {
                    self.stop_output(crate::logic::stores::stock(place.game_id, from), output, count, timestamp);
                }
                if to.is_non_zero() {
                    self.start_output(crate::logic::stores::stock(place.game_id, to), output, count, timestamp);
                }
            }
        }
    }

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
            crate::game::assert_playing(context.game.unbox(), context.timestamp);
            let key = ResourceKey { game_id, entity_id: structure_id };
            let record = crate::logic::structures::record(key);
            let next_level = crate::logic::upgrades::next_level(record, actor);
            crate::logic::upgrades::pay(key, next_level, context);
            StructureState::upgrade(key, record.base, context.rules.unbox().troop_limit_config);
            if record.base.category == crate::taxonomy::REALM_CATEGORY {
                raise_realm_tile(key, record.metadata.has_wonder, next_level);
            }
            crate::logic::upgrades::emit_level_up(key, actor, next_level, context.timestamp);
        }
    }

    #[derive(Copy, Drop)]
    struct Output {
        resource_type: u8,
        rate: u64,
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        fn pay_for_copies(
            ref self: ContractState,
            realm: ResourceKey,
            actor: ContractAddress,
            command: PlaceBuildings,
            standing: u8,
            context: ExecutionContext,
        ) {
            let price = self.rule_of(realm.game_id, command.category).simple_cost;
            assert!(!price.is_empty(), "building cannot be placed");
            assert!(!command.places.is_empty(), "no place chosen");
            let increase = context.rules.unbox().building_config.base_cost_percent_increase;
            let mut costs = array![];
            for cost in price {
                let amount = crate::logic::blitz::base::copies_price(
                    *cost.amount, standing.into(), command.places.len().into(), increase,
                );
                costs.append(ResourceAmount { resource_type: *cost.resource_type, amount });
            }
            self.pay(realm, actor, *command.places.at(0), command.category, costs.span(), context);
        }
        fn pay(
            ref self: ContractState,
            realm: ResourceKey,
            actor: ContractAddress,
            coord: Coord,
            category: u8,
            cost: Span<ResourceAmount>,
            context: ExecutionContext,
        ) {
            for part in cost {
                self
                    .resources
                    .spend_resource(
                        realm,
                        *part.resource_type,
                        *part.amount,
                        crate::logic::resources::rule(*part.resource_type).unit_weight,
                        context.timestamp.try_into().unwrap(),
                    );
            }
            crate::logic::stories::emit_entity_story(
                realm,
                actor,
                Story::BuildingPaymentStory(crate::ownership::BuildingPaymentStory { coord, category, cost }),
                context.timestamp,
            );
        }
        fn rule_of(self: @ContractState, game_id: u32, category: u8) -> crate::buildings::BuildingRule {
            self.buildings.rule(crate::buildings::BuildingRuleKey { game_id, category })
        }
        fn start_output(ref self: ContractState, stock: ResourceKey, output: Output, count: u8, timestamp: u64) {
            let weight = crate::logic::resources::rule(output.resource_type).unit_weight;
            self
                .resources
                .start_buildings(
                    stock,
                    output.resource_type,
                    output.rate,
                    count,
                    !crate::logic::blitz::base::made_by_order(output.resource_type),
                    weight,
                    timestamp.try_into().unwrap(),
                );
        }
        fn stop_output(ref self: ContractState, stock: ResourceKey, output: Output, count: u8, timestamp: u64) {
            let weight = crate::logic::resources::rule(output.resource_type).unit_weight;
            self
                .resources
                .stop_buildings(stock, output.resource_type, output.rate, count, weight, timestamp.try_into().unwrap());
        }
    }

    const CASTLE: Coord = Coord { alt: false, x: 10, y: 10 };

    fn assert_realm_command(realm: ResourceKey, actor: ContractAddress, context: ExecutionContext) -> StructureBase {
        let base = assert_building_command(realm, actor, context.timestamp, context);
        assert!(base.category == crate::taxonomy::REALM_CATEGORY, "buildings stand in a realm");
        base
    }

    fn assert_open_place(base: StructureBase, place: Coord) {
        assert!(!place.alt && place != CASTLE, "invalid building place");
        assert!(crate::geometry::distance(CASTLE, place) <= base.level.into() + 1, "building outside current level");
    }

    fn standing_copies(counts: StructureBuildings, category: u8) -> u8 {
        let castles = if category == crate::research::WORKSHOP {
            1
        } else {
            0
        };
        standing_in_line(counts, category) - castles
    }

    fn output_of(place: ResourceKey, structure_category: u8, building: u8) -> Output {
        let resource_type = crate::buildings::produced_resource(building);
        let rate = if structure_category == crate::taxonomy::REALM_CATEGORY {
            crate::logic::resources::rule(resource_type).realm_rate
        } else if structure_category == crate::taxonomy::MINE_CATEGORY {
            let kind = crate::logic::structures::record(place).metadata.mine_kind;
            (*crate::balance::resources::MINE_KINDS.span().at(kind.into() - 1)).production_rate
        } else {
            crate::balance::structures::CAMP_LABOR_RATE
        };
        assert!(rate != 0, "building makes nothing");
        Output { resource_type, rate }
    }

    fn raise_realm_tile(key: ResourceKey, wonder: bool, level: u8) {
        let coord = crate::structures::structure_coord(key);
        crate::logic::map::MapState::upgrade_realm(
            TileKey { game_id: key.game_id, alt: coord.alt, col: coord.x, row: coord.y }, key.entity_id, wonder, level,
        );
    }
}

pub fn army_allowance(
    home_key: crate::resources::ResourceKey,
    _home: crate::structures::Structure,
    category: crate::troops::TroopType,
    _rules: crate::rules::SliceRules,
) -> u8 {
    let buildings = crate::state::read().buildings.structure_buildings.read((home_key.game_id, home_key.entity_id));
    let limits = crate::balance::troops::ARMY_SLOTS;
    let first = crate::troops::troop_resource(category, 0);
    let mut built: u32 = limits.first.into();
    for building in 1..=crate::buildings::BUILDING_CATEGORY_COUNT {
        let made = crate::buildings::produced_resource(building);
        if made >= first && made <= first + 2 {
            built += crate::buildings::category_count(buildings, building).into();
        }
    }
    core::cmp::min(built, limits.most.into()).try_into().unwrap()
}
