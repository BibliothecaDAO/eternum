pub use world_test_support::tests::building_commands::*;
use super::play_fixture::FIXTURE_START;
fn stepped(rate: u64, steps: u64) -> u64 {
    rate * (10000 + steps * crate::balance::structures::BOARD.output_step_bps.into()) / 10000
}

fn building_cost(category: u8, resource_type: u8) -> u128 {
    let building = *crate::balance::structures::BUILDINGS.span().at(category.into() - 1);
    let mut amount = 0_u128;
    for cost in crate::balance::structures::BUILDING_COSTS.span().slice(building.first_cost, building.simple_count) {
        if *cost.resource_type == resource_type {
            amount = *cost.amount;
        }
    }
    amount
}

#[test]
fn building_commands_match_replay_views() {
    replay_buildings(false);
}

#[test]
#[ignore]
fn record_spatial_replay_buildings() {
    replay_buildings(true);
}

#[test]
fn failed_building_payment_rolls_back_placement_rate_and_resources() {
    let (deployment, home) = building_world();
    let structures = IStructureOperationsDispatcher { contract_address: deployment.games };
    let resources = IResourceOperationsDispatcher { contract_address: deployment.games };
    let labor = ResourceSlot {
        game_id: home.game_id, entity_id: home.entity_id, resource_type: crate::resources::LABOR,
    };
    start_cheat_caller_address(deployment.games, deployment.games);
    crate::resources::IResourceOperationsDispatcherTrait::spend_resource(
        resources,
        home,
        crate::resources::LABOR,
        resources.resource_balance(labor),
        FIXTURE_START + 40,
        crate::commands::resource_context(
            crate::commands::ExecutionContext {
                timestamp: FIXTURE_START + 40, ..crate::tests::context(deployment.games, home.game_id),
            },
        ),
    );
    stop_cheat_caller_address(deployment.games);
    let before = resource_facts(deployment, home);
    let counts = structures.structure_buildings(home);
    assert_terminal_rejection(deployment, create(home, crate::research::FARM), FIXTURE_START + 40);
    assert_eq!(resource_facts(deployment, home), before);
    assert_eq!(structures.structure_buildings(home), counts);
    assert!(structures.building(east(home)).is_none());
    assert_terminal_rejection(deployment, create(home, 3), FIXTURE_START + 40);
    assert_eq!(resource_facts(deployment, home), before);
    assert!(structures.building(east(home)).is_none());
}

#[test]
fn building_placement_rejects_invalid_paths_categories_and_occupied_tiles() {
    let (deployment, home) = research_world();
    let structures = IStructureOperationsDispatcher { contract_address: deployment.games };
    let before = resource_facts(deployment, home);
    let counts = structures.structure_buildings(home);
    for directions in array![array![].span(), array![6_u8].span(), array![0_u8, 0, 0, 0, 0].span()] {
        assert_terminal_rejection(
            deployment,
            Command::CreateBuilding(
                CreateBuilding {
                    structure_id: home.entity_id, directions, category: crate::research::FARM, use_simple: true,
                },
            ),
            FIXTURE_START + 40,
        );
    }
    for category in array![0_u8, crate::buildings::BUILDING_CATEGORY_COUNT + 1] {
        assert_terminal_rejection(deployment, create(home, category), FIXTURE_START + 40);
    }
    assert_eq!(resource_facts(deployment, home), before);
    assert_eq!(structures.structure_buildings(home), counts);
    assert!(structures.building(east(home)).is_none());
    assert!(execute(deployment, create(home, crate::research::FARM), FIXTURE_START + 40));
    let before = resource_facts(deployment, home);
    let counts = structures.structure_buildings(home);
    assert_terminal_rejection(deployment, create(home, crate::research::FARM), FIXTURE_START + 40);
    assert_eq!(resource_facts(deployment, home), before);
    assert_eq!(structures.structure_buildings(home), counts);
}

#[test]
fn building_actions_require_ownership_and_the_game_window() {
    let (deployment, home) = building_world();
    let structures = IStructureOperationsDispatcher { contract_address: deployment.games };
    let before = resource_facts(deployment, home);
    for timestamp in array![19_u64] {
        for command in array![create(home, 37), Command::DestroyBuilding(change(home))] {
            assert_terminal_rejection(deployment, command, timestamp);
        }
    }
    let structure = structures.structure(home).unwrap();
    set_fixture(
        deployment.games,
        selector!("structures"),
        selector!("structures"),
        array![3, home.entity_id.into()].span(),
        crate::structures::StructureRecord {
            owner: 0x999.try_into().unwrap(),
            base: structure.base,
            metadata: structure.metadata,
            resources_packed: structure.resources_packed,
        },
    );
    for command in array![create(home, 37), Command::DestroyBuilding(change(home))] {
        assert_terminal_rejection(deployment, command, FIXTURE_START + 60);
    }
    set_fixture(
        deployment.games,
        selector!("structures"),
        selector!("structures"),
        array![3, home.entity_id.into()].span(),
        crate::structures::StructureRecord {
            owner: structure.owner,
            base: structure.base,
            metadata: structure.metadata,
            resources_packed: structure.resources_packed,
        },
    );
    for command in array![create(home, 37), Command::DestroyBuilding(change(home))] {
        assert_terminal_rejection(deployment, command, FIXTURE_START + super::play_fixture::FIXTURE_SEASON_SECONDS + 1);
    }
    assert_eq!(resource_facts(deployment, home), before);
    assert!(structures.building(east(home)).is_none());
}

#[test]
fn the_castle_cannot_be_destroyed() {
    let (deployment, home) = research_world();
    let structures = IStructureOperationsDispatcher { contract_address: deployment.games };
    let castle = ChangeBuilding { structure_id: home.entity_id, coord: Coord { alt: false, x: 10, y: 10 } };
    assert_terminal_rejection(deployment, Command::DestroyBuilding(castle), FIXTURE_START + 50);
    assert!(structures.building(BuildingKey { inner_col: 10, ..east(home) }).is_some());
}

#[test]
fn a_settlement_fills_its_six_plots_and_no_seventh() {
    let (d, home) = building_world();
    super::unlimited_production::settle(d, home, crate::resources::LABOR, FIXTURE_START + 40);
    for (direction, category) in array![
        (0_u8, crate::research::FARM), (1, crate::research::FARM), (2, crate::research::BARRACKS),
        (3, crate::research::BARRACKS), (4, crate::research::WORKSHOP), (5, crate::research::WORKSHOP),
    ] {
        super::resource_commands::grant(d, home, crate::resources::LABOR, 1000 * crate::rules::RESOURCE_PRECISION);
        assert!(execute(d, build_toward(home, category, direction), FIXTURE_START + 40));
    }
    super::resource_commands::grant(d, home, crate::resources::LABOR, 1000 * crate::rules::RESOURCE_PRECISION);
    let before = resource_facts(d, home);
    assert_terminal_rejection(
        d,
        Command::CreateBuilding(
            CreateBuilding {
                structure_id: home.entity_id,
                directions: array![0_u8, 0].span(),
                category: crate::research::FARM,
                use_simple: true,
            },
        ),
        FIXTURE_START + 40,
    );
    assert_eq!(resource_facts(d, home), before);
}

#[test]
fn castle_ring_limit_accepts_four_and_rejects_five() {
    let (deployment, home) = research_world();
    let structures = IStructureOperationsDispatcher { contract_address: deployment.games };
    assert_eq!(structures.structure(home).unwrap().base.level, crate::balance::structures::REALM_UPGRADE_MAX);
    assert!(
        execute(
            deployment,
            Command::CreateBuilding(
                CreateBuilding {
                    structure_id: home.entity_id,
                    directions: array![0_u8, 0, 0, 0].span(),
                    category: crate::research::FARM,
                    use_simple: true,
                },
            ),
            FIXTURE_START + 40,
        ),
    );
    let before = resource_facts(deployment, home);
    assert_terminal_rejection(
        deployment,
        Command::CreateBuilding(
            CreateBuilding {
                structure_id: home.entity_id,
                directions: array![0_u8, 0, 0, 0, 0].span(),
                category: crate::research::FARM,
                use_simple: true,
            },
        ),
        FIXTURE_START + 40,
    );
    assert_eq!(resource_facts(deployment, home), before);
    assert!(
        structures
            .building(BuildingKey { game_id: home.game_id, structure_id: home.entity_id, inner_col: 15, inner_row: 10 })
            .is_none(),
    );
}

#[test]
fn realm_knowledge_packs_each_row_tier_where_the_client_reads_them() {
    let mut learned = 0;
    learned = crate::research::learn(learned, crate::research::ROW_FARM);
    learned = crate::research::learn(learned, crate::research::ROW_WORKSHOP);
    learned = crate::research::learn(learned, crate::research::ROW_LORE);
    learned = crate::research::learn(learned, crate::research::ROW_LORE);
    assert_eq!(learned, 562949953421441);
    let mut full = 0;
    for row_ref in crate::research::ROWS.span() {
        let row = *row_ref;
        for _ in 0..crate::research::max_tier(row) {
            full = crate::research::learn(full, row);
        }
    }
    for row_ref in crate::research::ROWS.span() {
        let row = *row_ref;
        assert_eq!(crate::research::tier(full, row), crate::research::max_tier(row));
    }
}

#[test]
fn a_row_opens_with_its_first_building_and_sells_each_tier_once_in_order_at_its_price() {
    let (d, home) = research_world();
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let essence = ResourceSlot {
        game_id: home.game_id, entity_id: home.entity_id, resource_type: crate::resources::ESSENCE,
    };
    let labor = ResourceSlot { resource_type: crate::resources::LABOR, ..essence };
    // No farm stands, and the castle's own labor building is not a workshop.
    assert_terminal_rejection(d, research(home, crate::research::ROW_FARM), FIXTURE_START + 40);
    assert_terminal_rejection(d, research(home, crate::research::ROW_WORKSHOP), FIXTURE_START + 40);
    assert!(execute(d, build_toward(home, crate::research::FARM, 0), FIXTURE_START + 40));
    {
        for tier in 1_u8..6 {
            let price = crate::logic::research::price(crate::research::ROW_FARM, tier);
            assert!(price.essence > 0 && price.labor > 0);
            let (essence_before, labor_before) = (
                resources.resource_balance(essence), resources.resource_balance(labor),
            );
            assert!(execute(d, research(home, crate::research::ROW_FARM), FIXTURE_START + 40));
            assert_eq!(essence_before - resources.resource_balance(essence), price.essence);
            assert_eq!(labor_before - resources.resource_balance(labor), price.labor);
            assert_eq!(crate::research::tier(learned(d, home), crate::research::ROW_FARM), tier);
        }
        assert_terminal_rejection(d, research(home, crate::research::ROW_FARM), FIXTURE_START + 40);
    }
    // The castle rows need no building and charge Essence alone.
    let before = resources.resource_balance(labor);
    for _ in 0..crate::research::LORE_SPIRES {
        assert!(execute(d, research(home, crate::research::ROW_LORE), FIXTURE_START + 40));
    }
    assert_eq!(resources.resource_balance(labor), before);
    assert_terminal_rejection(d, research(home, crate::research::ROW_LORE), FIXTURE_START + 40);
}

#[test]
fn well_lore_opens_at_settlement_shrine_lore_at_city_and_spire_lore_at_kingdom() {
    let (d, home) = building_world();
    super::resource_commands::grant(d, home, crate::resources::ESSENCE, 10000000 * crate::rules::RESOURCE_PRECISION);
    assert!(execute(d, research(home, crate::research::ROW_LORE), FIXTURE_START + 40));
    assert_eq!(crate::research::tier(learned(d, home), crate::research::ROW_LORE), crate::research::LORE_WELLS);
    for (level, tier) in array![
        (crate::research::SHRINE_LORE_LEVEL, crate::research::LORE_SHRINES),
        (crate::research::SPIRE_LORE_LEVEL, crate::research::LORE_SPIRES),
    ] {
        let mut refused = snforge_std::spy_events();
        assert!(!execute(d, research(home, crate::research::ROW_LORE), FIXTURE_START + 40));
        assert_eq!(super::play_fixture::rejection(ref refused, d.games).reason, "lore tier needs a higher realm level");
        assert_eq!(crate::research::tier(learned(d, home), crate::research::ROW_LORE), tier - 1);
        while realm_level(d, home) < level {
            level_up(d, home, FIXTURE_START + 40);
        }
        assert!(execute(d, research(home, crate::research::ROW_LORE), FIXTURE_START + 40));
        assert_eq!(crate::research::tier(learned(d, home), crate::research::ROW_LORE), tier);
    }
}

#[test]
fn a_make_pick_adds_a_fifth_of_the_base_to_every_building_of_the_type_standing_or_future() {
    let (d, home) = research_world();
    let wheat = 35_u8;
    assert!(execute(d, build_toward(home, crate::research::FARM, 0), FIXTURE_START + 40));
    assert!(execute(d, build_toward(home, crate::research::FARM, 1), FIXTURE_START + 40));
    let base = rate(d, home, wheat) / 2;
    let fields = stepped(base, 1);
    assert!(execute(d, research(home, crate::research::ROW_FARM), FIXTURE_START + 40));
    assert_eq!(rate(d, home, wheat), 2 * fields);
    assert!(execute(d, build_toward(home, crate::research::FARM, 2), FIXTURE_START + 40));
    assert_eq!(rate(d, home, wheat), 3 * fields);
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
    assert_eq!(rate(d, home, wheat), 2 * fields);
    // Tools raise workshops and leave the castle's own labor alone.
    let labor = crate::resources::LABOR;
    let castle = rate(d, home, labor);
    let workshop = crate::balance::structures::BOARD.workshop_rate;
    assert!(execute(d, build_toward(home, crate::research::WORKSHOP, 3), FIXTURE_START + 40));
    assert_eq!(rate(d, home, labor), castle + workshop);
    assert!(execute(d, research(home, crate::research::ROW_WORKSHOP), FIXTURE_START + 40));
    assert_eq!(rate(d, home, labor), castle + stepped(workshop, 1));
}

#[test]
fn a_barracks_produces_only_knights_at_the_ruled_rate() {
    let (d, home) = research_world();
    let knights = crate::logic::resources::rule(26).realm_rate;
    assert!(execute(d, build_toward(home, crate::research::BARRACKS, 0), FIXTURE_START + 40));
    assert_eq!(rate(d, home, 26), knights);
    assert_eq!(rate(d, home, 27), 0);
    assert_eq!(rate(d, home, 28), 0);
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let knight = ResourceSlot { game_id: home.game_id, entity_id: home.entity_id, resource_type: 26 };
    let before = resources.resource_balance(knight);
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 100));
    assert_eq!(resources.resource_balance(knight), before + knights.into() * 60);
    for resource_type in array![27_u8, 28] {
        assert_eq!(resources.resource_balance(ResourceSlot { resource_type, ..knight }), 0);
    }
}

#[test]
fn a_tier_the_realm_cannot_pay_in_labor_is_refused_and_changes_nothing() {
    let (d, home) = research_world();
    assert!(execute(d, build_toward(home, crate::research::FARM, 0), FIXTURE_START + 40));
    for _ in 0..3_u8 {
        assert!(execute(d, research(home, crate::research::ROW_FARM), FIXTURE_START + 40));
    }
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let labor = ResourceSlot {
        game_id: home.game_id, entity_id: home.entity_id, resource_type: crate::resources::LABOR,
    };
    let legendary = crate::logic::research::price(crate::research::ROW_FARM, 4).labor;
    let held = resources.resource_balance(labor);
    start_cheat_caller_address(d.games, d.games);
    crate::resources::IResourceOperationsDispatcherTrait::spend_resource(
        resources,
        home,
        crate::resources::LABOR,
        held - (legendary - 1),
        FIXTURE_START + 40,
        crate::commands::resource_context(
            crate::commands::ExecutionContext {
                timestamp: FIXTURE_START + 40, ..crate::tests::context(d.games, home.game_id),
            },
        ),
    );
    stop_cheat_caller_address(d.games);
    let before = resource_facts(d, home);
    let knowledge = learned(d, home);
    assert_terminal_rejection(d, research(home, crate::research::ROW_FARM), FIXTURE_START + 40);
    assert_eq!(resource_facts(d, home), before);
    assert_eq!(learned(d, home), knowledge);
}

#[test]
fn a_copy_costs_its_base_times_one_plus_the_square_of_the_copies_before_it() {
    let (d, home) = building_world();
    let farm = *crate::balance::structures::BUILDINGS.span().at(crate::research::FARM.into() - 1);
    assert_eq!(farm.simple_count, 1);
    let cost = *crate::balance::structures::BUILDING_COSTS.span().at(farm.first_cost);
    assert_eq!(cost.resource_type, crate::resources::LABOR);
    super::unlimited_production::settle(d, home, crate::resources::LABOR, FIXTURE_START + 40);
    for (direction, multiple) in array![(0_u8, 1_u128), (1, 2), (2, 5), (3, 10)] {
        super::resource_commands::grant(d, home, crate::resources::LABOR, cost.amount * multiple);
        let before = balance(d, home, crate::resources::LABOR);
        assert!(execute(d, build_toward(home, crate::research::FARM, direction), FIXTURE_START + 40));
        assert_eq!(before - balance(d, home, crate::resources::LABOR), cost.amount * multiple);
    }
}

#[test]
fn frontier_storage_grants_clip_at_the_empire_stores_at_every_level_without_changing_troops() {
    let (d, home) = building_world();
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    for level in 0_u32..4 {
        {
            let board = crate::balance::structures::BOARD;
            let wheat_store: u128 = board.empire_resource_cap.into();
            let labor_store: u128 = (*crate::balance::structures::LABOR_STORES.span().at(3)).into();
            let troop_cap: u128 = Into::<
                u32, u128,
            >::into(crate::balance::rules::TROOP_LIMIT_CONFIG.empire_deployment_cap)
                * board.troop_store_deploys.into();
            for resource_type in array![crate::resources::WHEAT, crate::resources::LABOR, 26_u8] {
                let store = if resource_type == crate::resources::WHEAT {
                    wheat_store
                } else {
                    labor_store
                };
                let cap = if resource_type == 26 {
                    troop_cap
                } else {
                    store
                };
                // Clear prior stock before testing each grant, so larger stores cannot mask clipping.
                set_fixture(
                    d.games,
                    selector!("resources"),
                    selector!("balances"),
                    array![home.game_id.into(), home.entity_id.into(), resource_type.into()].span(),
                    0_u128,
                );
                super::resource_commands::grant(d, home, resource_type, 10000000 * crate::rules::RESOURCE_PRECISION);
                assert_eq!(
                    resources
                        .resource_balance(
                            ResourceSlot { game_id: home.game_id, entity_id: home.entity_id, resource_type },
                        ),
                    cap * crate::rules::RESOURCE_PRECISION,
                );
            }
        }
        if level < 3 {
            snforge_std::interact_with_state(
                d.games,
                || {
                    let base = crate::logic::structures::structure(home).unwrap().base;
                    crate::logic::structures::StructureState::upgrade(
                        home, base, crate::balance::rules::TROOP_LIMIT_CONFIG,
                    );
                },
            );
        }
    }
}

#[test]
fn workshop_tiers_follow_their_exact_ladder() {
    let ladders = array![(crate::research::ROW_WORKSHOP, crate::research::WORKSHOP)];
    for (row, category) in ladders {
        let (d, home) = research_world();
        let resources = IResourceOperationsDispatcher { contract_address: d.games };
        let essence = ResourceSlot {
            game_id: home.game_id, entity_id: home.entity_id, resource_type: crate::resources::ESSENCE,
        };
        let labor = ResourceSlot { resource_type: crate::resources::LABOR, ..essence };
        assert!(execute(d, build_toward(home, category, 0), FIXTURE_START + 40));
        {
            for at in 0_u32..5 {
                let tier: u8 = at.try_into().unwrap() + 1_u8;
                let price = crate::logic::research::price(row, tier);
                assert!(price.essence > 0 && price.labor > 0);
                start_cheat_caller_address(d.games, d.games);
                crate::resources::IResourceOperationsDispatcherTrait::grant_resource(
                    resources,
                    home,
                    crate::resources::LABOR,
                    10000000 * crate::rules::RESOURCE_PRECISION,
                    FIXTURE_START + 40,
                    crate::commands::resource_context(super::context(d.games, home.game_id)),
                );
                stop_cheat_caller_address(d.games);
                let before_e = resources.resource_balance(essence);
                let before_l = resources.resource_balance(labor);
                assert!(execute(d, research(home, row), FIXTURE_START + 40));
                assert_eq!(before_e - resources.resource_balance(essence), price.essence);
                assert_eq!(before_l - resources.resource_balance(labor), price.labor);
                assert_eq!(crate::research::tier(learned(d, home), row), tier);
            }
            assert_terminal_rejection(d, research(home, row), FIXTURE_START + 40);
        }
    }
}

#[test]
fn lodges_produce_scouts_without_a_training_gate_and_each_copy_adds_its_rate() {
    let (d, home) = research_world();
    assert_eq!(learned(d, home), 0);
    assert!(execute(d, build_toward(home, crate::research::SCOUTS_LODGE, 0), FIXTURE_START + 40));
    let expected = crate::logic::resources::rule(32).realm_rate;
    assert_eq!(rate(d, home, 32), expected);
    assert!(execute(d, build_toward(home, crate::research::SCOUTS_LODGE, 1), FIXTURE_START + 40));
    assert_eq!(rate(d, home, 32), 2 * expected);
}

#[test]
fn each_castle_opens_its_own_buildings_and_none_of_a_later_castle() {
    let (d, home) = building_world();
    for (category, direction) in array![
        (crate::research::FARM, 0_u8), (crate::research::WORKSHOP, 1), (crate::research::BARRACKS, 2),
    ] {
        build_paid(d, home, category, direction);
    }
    assert_refused_below_its_castle(d, home, crate::research::RANGE);
    level_up(d, home, FIXTURE_START + 40);
    build_paid(d, home, crate::research::LABOR_STORE, 3);
    level_up(d, home, FIXTURE_START + 40);
    build_paid(d, home, crate::research::POND, 4);
    assert_refused_below_its_castle(d, home, crate::research::GROVE);
    level_up(d, home, FIXTURE_START + 40);
    build_paid(d, home, crate::research::GROVE, 5);
}

#[test]
fn the_four_one_per_realm_buildings_are_not_on_the_board() {
    let (d, home) = research_world();
    for category in array![
        crate::research::STOREROOM, crate::research::CONSCRIPTION_CAMP, crate::research::RATIONS_DEPOT,
        crate::research::SUPPLY_YARD,
    ] {
        let before = resource_facts(d, home);
        assert_terminal_rejection(d, build_toward(home, category, 0), FIXTURE_START + 40);
        assert_eq!(resource_facts(d, home), before);
    }
}

#[test]
fn a_first_copy_costs_the_labor_price_of_the_castle_that_opens_it() {
    let (d, home) = research_world();
    for castle in array![
        array![crate::research::FARM, crate::research::WORKSHOP, crate::research::BARRACKS].span(),
        array![crate::research::RANGE, crate::research::SCOUTS_LODGE, crate::research::LABOR_STORE].span(),
        array![crate::research::WHEAT_STORE, crate::research::POND, crate::research::GARDEN, crate::research::MEADOW]
            .span(),
        array![crate::research::TROOP_STORE, crate::research::ORCHARD, crate::research::GROVE, crate::research::PASTURE]
            .span(),
    ] {
        let price = building_cost(*castle.at(0), crate::resources::LABOR);
        assert!(price > 0);
        for category in castle {
            assert_eq!(build_paid(d, home, *category, 0), price);
            assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
        }
    }
}

#[test]
fn garden_copies_cost_the_first_price_times_one_plus_the_square_of_the_copies_before_them() {
    let (d, home) = research_world();
    let first = building_cost(crate::research::GARDEN, crate::resources::LABOR);
    let mut before: u128 = 0;
    for direction in 0_u8..5 {
        let multiple = 1 + before * before;
        assert_eq!(build_paid(d, home, crate::research::GARDEN, direction), first * multiple);
        before += 1;
    }
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
    let standing = before - 1;
    assert_eq!(build_paid(d, home, crate::research::GARDEN, 0), first * (1 + standing * standing));
}

#[test]
fn building_or_demolishing_a_new_kind_changes_no_output() {
    let (d, home) = research_world();
    let standing = output_rates(d, home);
    for category in array![
        crate::research::LABOR_STORE, crate::research::WHEAT_STORE, crate::research::TROOP_STORE, crate::research::POND,
        crate::research::GARDEN, crate::research::MEADOW, crate::research::ORCHARD, crate::research::GROVE,
        crate::research::PASTURE,
    ] {
        build_paid(d, home, category, 0);
        assert_eq!(output_rates(d, home), standing);
        assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
        assert_eq!(output_rates(d, home), standing);
    }
}

fn output_rates(d: super::Deployment, home: ResourceKey) -> Array<u64> {
    let mut rates = array![];
    for resource_type in array![crate::resources::WHEAT, crate::resources::LABOR, 26_u8, 29, 32] {
        rates.append(rate(d, home, resource_type));
    }
    rates
}

fn build_paid(d: super::Deployment, home: ResourceKey, category: u8, direction: u8) -> u128 {
    super::unlimited_production::settle(d, home, crate::resources::LABOR, FIXTURE_START + 40);
    super::resource_commands::grant(d, home, crate::resources::LABOR, 100000 * crate::rules::RESOURCE_PRECISION);
    let before = balance(d, home, crate::resources::LABOR);
    assert!(execute(d, build_toward(home, category, direction), FIXTURE_START + 40));
    before - balance(d, home, crate::resources::LABOR)
}

fn assert_refused_below_its_castle(d: super::Deployment, home: ResourceKey, category: u8) {
    super::resource_commands::grant(d, home, crate::resources::LABOR, 100000 * crate::rules::RESOURCE_PRECISION);
    let mut refused = snforge_std::spy_events();
    assert!(!execute(d, build_toward(home, category, 5), FIXTURE_START + 40));
    assert_eq!(super::play_fixture::rejection(ref refused, d.games).reason, "building needs a higher realm level");
}

#[test]
fn knights_buy_three_oath_slots_at_the_barracks_for_the_exact_price() {
    buys_three_oath_slots(
        crate::research::ROW_KNIGHT_OATHS, crate::research::BARRACKS, crate::troops::TroopType::Knight,
    );
}

#[test]
fn paladins_buy_three_oath_slots_at_the_scouts_lodge_for_the_exact_price() {
    buys_three_oath_slots(
        crate::research::ROW_SCOUT_OATHS, crate::research::SCOUTS_LODGE, crate::troops::TroopType::Paladin,
    );
}

#[test]
fn archers_buy_three_oath_slots_at_the_range_for_the_exact_price() {
    buys_three_oath_slots(crate::research::ROW_ARCHER_OATHS, crate::research::RANGE, crate::troops::TroopType::Archer);
}

fn buys_three_oath_slots(row: u8, category: u8, troop: crate::troops::TroopType) {
    let (d, home) = research_world();
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let essence = ResourceSlot {
        game_id: home.game_id, entity_id: home.entity_id, resource_type: crate::resources::ESSENCE,
    };
    let labor = ResourceSlot { resource_type: crate::resources::LABOR, ..essence };
    assert_eq!(crate::research::oath_slots(learned(d, home), troop), 2);
    assert_terminal_rejection(d, research(home, row), FIXTURE_START + 40);
    assert!(execute(d, build_toward(home, category, 0), FIXTURE_START + 40));
    assert_eq!(crate::research::oath_slots(learned(d, home), troop), 2);
    for at in 0_u32..3 {
        let tier: u8 = at.try_into().unwrap() + 1_u8;
        let price = crate::logic::research::price(row, tier);
        assert!(price.essence > 0 && price.labor > 0);
        let before_e = resources.resource_balance(essence);
        let before_l = resources.resource_balance(labor);
        assert!(execute(d, research(home, row), FIXTURE_START + 40));
        assert_eq!(before_e - resources.resource_balance(essence), price.essence);
        assert_eq!(before_l - resources.resource_balance(labor), price.labor);
        assert_eq!(crate::research::oath_slots(learned(d, home), troop), tier + 2_u8);
        for other in array![
            crate::troops::TroopType::Knight, crate::troops::TroopType::Paladin, crate::troops::TroopType::Archer,
        ] {
            if other != troop {
                assert_eq!(crate::research::oath_slots(learned(d, home), other), 2);
            }
        }
    }
    assert_terminal_rejection(d, research(home, row), FIXTURE_START + 40);
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
    assert!(execute(d, build_toward(home, category, 0), FIXTURE_START + 40));
    assert_eq!(crate::research::oath_slots(learned(d, home), troop), 5);
}

