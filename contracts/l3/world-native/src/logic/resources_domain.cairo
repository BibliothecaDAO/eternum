#[starknet::contract]
pub mod ResourcesLogic {
    use crate::events::RowSet;
    use crate::logic::arrivals::ArrivalState;
    use crate::logic::production::ProductionState;
    use crate::logic::release::ReleaseState;
    use crate::logic::resources::ResourceState;
    use crate::ownership::StoryEvent;
    use crate::resources::{ResourceAmount, ResourceKey};
    use crate::troops::ExplorerKey;

    component!(path: crate::logic::mines::MineState, storage: mines, event: MineEvent);
    impl MineInternal = crate::logic::mines::MineState::InternalImpl<ContractState>;
    component!(path: ReleaseState, storage: release, event: ReleaseEvent);
    component!(path: ResourceState, storage: resources, event: ResourceEvent);
    component!(path: ArrivalState, storage: arrivals, event: ArrivalEvent);
    component!(path: ProductionState, storage: production, event: ProductionEvent);
    impl LifeInternal = ReleaseState::InternalImpl<ContractState>;
    impl ResourceInternal = ResourceState::InternalImpl<ContractState>;
    impl ArrivalInternal = ArrivalState::InternalImpl<ContractState>;
    impl ProductionInternal = ProductionState::InternalImpl<ContractState>;

    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    struct Storage {
        #[substorage(v0)]
        release: ReleaseState::Storage,
        #[substorage(v0)]
        resources: ResourceState::Storage,
        #[substorage(v0)]
        arrivals: ArrivalState::Storage,
        #[substorage(v0)]
        production: ProductionState::Storage,
        #[substorage(v0)]
        mines: crate::logic::mines::MineState::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    enum Event {
        MineEvent: crate::logic::mines::MineState::Event,
        ReleaseEvent: ReleaseState::Event,
        ResourceEvent: ResourceState::Event,
        ArrivalEvent: ArrivalState::Event,
        ProductionEvent: ProductionState::Event,
        RowSet: RowSet,
        StoryEvent: StoryEvent,
    }
    #[abi(embed_v0)]
    impl SiteRewards of crate::expeditions::ISiteRewards<ContractState> {
        fn pay_expedition_site(
            ref self: ContractState,
            key: ResourceKey,
            explorer: ExplorerKey,
            home_id: u64,
            clean: bool,
            context: crate::commands::ActionContext,
        ) -> () {
            let context = crate::commands::execution_context(key.game_id, context);
            if crate::rules::DEEP_IN_PLAY && home_id == 0 {
                crate::logic::combat::clear_for_nobody(key, crate::logic::boss_powers::tick_of(context));
                return;
            }
            let site = crate::logic::expeditions::expedition_site(key).expect('missing expedition site');
            assert!(site.clear.is_none(), "site already cleared");
            let category = site.category;
            let coord = crate::troops::Coord { alt: site.alt, x: site.col, y: site.row };
            let depth = crate::logic::expeditions::depth_at(key.game_id, coord);
            let pay_percent = crate::logic::expeditions::ring_rules_at(key.game_id, coord).pay_percent;
            let band = crate::logic::expeditions::is_band(key);
            let reward = crate::expeditions::site_reward(category, site, band, pay_percent);
            let home = ResourceKey { game_id: key.game_id, entity_id: home_id };
            let hunter: u128 = if depth == crate::expeditions::SURFACE {
                let day = crate::expeditions::region_day(coord, crate::logic::settlement::spacing());
                crate::logic::boon_effects::home_percent(home, day, crate::boons::BoonKind::Hunter).into()
            } else {
                100
            };
            let reward = if let Some(reward) = reward {
                let amount = crate::oaths::site_pay(
                    crate::logic::progression::held_oaths(explorer, context), reward.amount * hunter / 100, clean,
                );
                let reward = crate::resources::ResourceAmount { amount, ..reward };
                let amount = self.credit_with_cart(home, reward, context.timestamp);
                Some(crate::resources::ResourceAmount { amount, ..reward })
            } else {
                None
            };
            self.resources.destroy(key);
            crate::logic::expeditions::clear_site(
                key,
                crate::expeditions::SiteClear { explorer_id: explorer.explorer_id, home_id, reward },
                crate::logic::boss_powers::tick_of(context),
            );
            if depth == crate::expeditions::VEIL {
                crate::logic::veil_boss::guard_beaten(home, site, coord, context);
            }
            crate::logic::quest_progress::guard_beaten(home, context.timestamp);
            if category != crate::taxonomy::VEIL_BOSS_CATEGORY && category != crate::taxonomy::DEEP_SHADOW_CATEGORY {
                crate::logic::achievements::guard_beaten(home, depth, site.initial_guard_count);
            }
            let actor = crate::logic::structures::structure(home).expect('missing home structure').owner;
            crate::logic::stories::emit_entity_story(
                key,
                actor,
                crate::ownership::Story::SitePayout(
                    crate::expeditions::SitePayout {
                        structure_id: home_id,
                        explorer_id: explorer.explorer_id,
                        site_id: key.entity_id,
                        category,
                        reward,
                    },
                ),
                context.timestamp,
            );
            ()
        }
    }
    #[abi(embed_v0)]
    impl Resources of crate::resources::IResourceOperations<ContractState> {
        fn initialize_explorer_resources(
            ref self: ContractState, key: ResourceKey, amount: u128, game_context: crate::commands::ResourceContext,
        ) {
            self.resources.initialize(key, game_context.troop_capacity.into() * amount);
        }
        fn change_explorer_capacity(
            ref self: ContractState,
            key: ResourceKey,
            amount: u128,
            increase: bool,
            game_context: crate::commands::ResourceContext,
        ) {
            self.resources.change_capacity(key, game_context.troop_capacity.into() * amount, increase);
        }
        fn spend_food(
            ref self: ContractState,
            key: ResourceKey,
            wheat: u128,
            fish: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self.resources.spend(key, 35, wheat, timestamp, game_context);
            self.resources.spend(key, 36, fish, timestamp, game_context);
        }
        fn spend_spire_fee(
            ref self: ContractState, key: ResourceKey, timestamp: u64, game_context: crate::commands::ResourceContext,
        ) {
            if game_context.spire_fee != 0 {
                self.resources.spend(key, 38, game_context.spire_fee, timestamp, game_context);
            }
        }

        fn initialize_resources(ref self: ContractState, key: ResourceKey, capacity: u128) {
            self.resources.initialize(key, capacity);
        }
        fn destroy_resources(ref self: ContractState, key: ResourceKey) {
            self.resources.destroy(key);
        }
        fn grant_resource(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) -> u128 {
            self.credit_store(key, ResourceAmount { resource_type, amount }, timestamp)
        }
        fn spend_resource(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self.resources.spend(key, resource_type, amount, timestamp, game_context);
        }
        fn raise_troops(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self.resources.spend(key, resource_type, amount, timestamp, game_context);
            self.pay_troop_recipe(key, resource_type, amount, timestamp, game_context);
        }
        fn restart_troop_clocks(ref self: ContractState, key: ResourceKey, resource_type: u8, at: u64) {
            let at: u32 = at.try_into().unwrap();
            self.resources.restart_clock(key, resource_type, at);
            let recipe = self.production.recipe(crate::production::RecipeKey { game_id: key.game_id, resource_type });
            let store = crate::logic::stores::store_key(key);
            for input in recipe.simple_inputs {
                self.resources.restart_clock(store, *input.resource_type, at);
            }
        }
        fn set_production(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            rate: u64,
            buildings: u8,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self
                .resources
                .set_production(
                    key,
                    resource_type,
                    rate,
                    buildings,
                    crate::logic::resources::rule(resource_type).unit_weight,
                    timestamp.try_into().unwrap(),
                );
        }
        fn settle_production(
            ref self: ContractState, key: ResourceKey, timestamp: u64, game_context: crate::commands::ResourceContext,
        ) {
            self.resources.settle_production(key, timestamp.try_into().unwrap());
        }
        fn assert_loot_available(
            ref self: ContractState,
            from: ResourceKey,
            resources: Span<crate::resources::ResourceAmount>,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            if resources.is_empty() {
                return;
            }
            self.resources.settle_production(from, timestamp.try_into().unwrap());
            for resource in resources {
                assert!(
                    crate::logic::resources::balance(from, *resource.resource_type) >= *resource.amount,
                    "insufficient requested loot",
                );
            }
        }
        fn take_loot(
            ref self: ContractState,
            from: ResourceKey,
            to: ResourceKey,
            resources: Span<crate::resources::ResourceAmount>,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            for resource in resources {
                let amount = *resource.amount;
                if amount != 0 {
                    let rule = crate::logic::resources::rule(*resource.resource_type);
                    self.resources.spend(from, *resource.resource_type, amount, timestamp, game_context);
                    self
                        .resources
                        .grant_resource(
                            to, *resource.resource_type, amount, rule.unit_weight, timestamp.try_into().unwrap(),
                        );
                }
            }
        }
        fn change_structure_capacity(
            ref self: ContractState,
            key: ResourceKey,
            amount: u128,
            adding: bool,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self.resources.change_structure_capacity(key, amount, adding, timestamp.try_into().unwrap());
        }
        fn start_production(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            rate: u64,
            output: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            let rule = crate::logic::resources::rule(resource_type);
            self
                .resources
                .start_production(key, resource_type, rate, output, rule.unit_weight, timestamp.try_into().unwrap());
        }
    }
    #[abi(embed_v0)]
    impl EconomyDelivery of crate::resources::IResourceDelivery<ContractState> {
        fn queue_resource_delivery(
            ref self: ContractState,
            key: ResourceKey,
            resource: crate::resources::ResourceAmount,
            travel_time: u64,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            let _ = crate::logic::resources::rule(resource.resource_type);

            let arrival = crate::arrivals::arrival_key(
                key.game_id, key.entity_id, game_context.delivery_tick, timestamp, travel_time,
            );
            self.arrivals.enqueue(arrival, array![resource].span());
        }
    }

    #[abi(embed_v0)]
    impl ExplorationGrant of crate::exploration_rewards::IExplorationGrant<ContractState> {
        fn grant_exploration_reward(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            self.credit_with_cart(key, ResourceAmount { resource_type, amount }, timestamp);
        }
    }
    #[cfg(not(feature: "blitz"))]
    #[abi(embed_v0)]
    impl RealmStores of crate::resources::IRealmStores<ContractState> {
        fn credit_with_cart(ref self: ContractState, key: ResourceKey, haul: ResourceAmount, timestamp: u64) -> u128 {
            let stored = self.credit_store(key, haul, timestamp);
            crate::logic::stores::bring_home(key, haul, stored, timestamp)
        }
        fn unload_cart(ref self: ContractState, key: ResourceKey, timestamp: u64) {
            self.resources.unload_cart(key, timestamp.try_into().unwrap());
        }
        fn bring_troops_home(
            ref self: ContractState, home: ResourceKey, day: u64, survivors: Span<crate::resources::ReturningArmy>,
        ) {
            let level = crate::logic::research::level(home, crate::research::HOMECOMING_RESEARCH);
            if level == 0 {
                return;
            }
            let nightfall = crate::logic::army_days::nightfall(crate::logic::game::game(home.game_id), day);
            let before = crate::logic::stores::homecoming(home, day);
            let mut returned = before;
            let mut from_deep = 0;
            for army in survivors {
                let troop = *army.troops.resource_type;
                let coming = crate::resources::troops_coming_home(
                    *army.troops.amount, level, crate::balance::structures::HOMECOMING_STEP_BPS,
                );
                let stored = self
                    .resources
                    .grant_resource(
                        home,
                        troop,
                        coming,
                        crate::logic::resources::rule(troop).unit_weight,
                        nightfall.try_into().unwrap(),
                    );
                returned = crate::resources::RealmHomecomingTrait::joined_by(returned, troop, stored);
                if *army.from_deep {
                    from_deep += stored;
                }
            }
            crate::logic::deep_shadow::came_home(home, day, from_deep);
            if returned != before {
                crate::logic::stores::write_homecoming(home, returned);
            }
        }
    }

    #[generate_trait]
    impl Internal of InternalTrait {
        #[cfg(feature: "blitz")]
        fn credit_with_cart(ref self: ContractState, key: ResourceKey, haul: ResourceAmount, timestamp: u64) -> u128 {
            self.credit_store(key, haul, timestamp)
        }
        fn credit_store(ref self: ContractState, key: ResourceKey, haul: ResourceAmount, timestamp: u64) -> u128 {
            let rule = crate::logic::resources::rule(haul.resource_type);
            self
                .resources
                .grant_resource(key, haul.resource_type, haul.amount, rule.unit_weight, timestamp.try_into().unwrap())
        }

        fn pay_troop_recipe(
            ref self: ContractState,
            key: ResourceKey,
            resource_type: u8,
            troops: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            let recipe = self.production.recipe(crate::production::RecipeKey { game_id: key.game_id, resource_type });
            let store = crate::logic::stores::store_key(key);
            let per_troops: u128 = recipe.simple_output.into();
            let denominator = per_troops * crate::rules::RESOURCE_PRECISION;
            let now: u32 = timestamp.try_into().unwrap();
            let rations = crate::logic::research::ration_discount(key, per_troops);
            for input in recipe.simple_inputs {
                let unit_weight = crate::logic::resources::rule(*input.resource_type).unit_weight;
                let discount = if *input.resource_type == crate::resources::WHEAT {
                    rations
                } else {
                    0
                };
                let amount = *input.amount * crate::rules::RESOURCE_PRECISION;
                let amount = amount - core::cmp::min(amount, discount);
                // A realm never underpays a fraction of a recipe.
                let cost = (amount * troops + denominator - 1) / denominator;
                let (previous, stock) = self.resources.load_settled(store, *input.resource_type, unit_weight, now);
                assert!(stock.balance >= cost, "realm cannot pay to raise troops");
                self.resources.pay(store, *input.resource_type, previous, stock, cost, unit_weight, now);
            }
        }
    }
}
