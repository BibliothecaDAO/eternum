use snforge_std::{EventSpyTrait, EventsFilterTrait};
use starknet::storage::StorageMapWriteAccess;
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
                    structure_id: home.entity_id,
                    directions,
                    category: crate::research::FARM,
                    use_simple: true,
                    facing: 0,
                },
            ),
            FIXTURE_START + 40,
        );
    }
    for category in array![0_u8, crate::buildings::BOARD_CATEGORY_COUNT + 1] {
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

fn facing_rows(ref events: snforge_std::EventSpy, d: super::Deployment) -> Array<(BuildingKey, Option<u8>)> {
    let mut rows = array![];
    for (_, event) in events.get_events().emitted_by(d.games).events {
        let keys = event.keys.span();
        if keys.len() > 2 && *keys.at(0) == selector!("BuildingEvent") {
            let mut fields = keys.slice(2, keys.len() - 2);
            let mut data = event.data.span();
            if *keys.at(1) == selector!("RowSet") {
                let mut row: crate::events::RowSet = starknet::Event::deserialize(ref fields, ref data).unwrap();
                if row.model == 'BuildingFacing' {
                    let key = Serde::deserialize(ref row.keys).unwrap();
                    rows.append((key, Some(Serde::deserialize(ref row.values).unwrap())));
                }
            } else {
                let mut row: crate::events::RowDeleted = starknet::Event::deserialize(ref fields, ref data).unwrap();
                if row.model == 'BuildingFacing' {
                    rows.append((Serde::deserialize(ref row.keys).unwrap(), None));
                }
            }
        }
    }
    rows
}

#[test]
fn a_building_keeps_the_side_its_owner_turned_it_to_until_it_is_destroyed() {
    let (deployment, home) = research_world();
    let mut events = snforge_std::spy_events();
    assert!(execute(deployment, create_facing(home, crate::research::FARM, 5), FIXTURE_START + 40));
    assert!(execute(deployment, Command::DestroyBuilding(change(home)), FIXTURE_START + 50));
    assert!(execute(deployment, create(home, crate::research::FARM), FIXTURE_START + 60));
    assert!(execute(deployment, Command::DestroyBuilding(change(home)), FIXTURE_START + 70));
    assert_eq!(facing_rows(ref events, deployment), array![(east(home), Some(5)), (east(home), None)]);
}

#[test]
fn a_seventh_side_and_a_turned_place_of_nature_are_refused() {
    let (deployment, home) = research_world();
    let structures = IStructureOperationsDispatcher { contract_address: deployment.games };
    let before = resource_facts(deployment, home);
    assert_terminal_rejection(deployment, create_facing(home, crate::research::FARM, 6), FIXTURE_START + 40);
    for place in crate::research::POND..=crate::research::PASTURE {
        assert_terminal_rejection(deployment, create_facing(home, place, 1), FIXTURE_START + 40);
    }
    assert_eq!(resource_facts(deployment, home), before);
    assert!(structures.building(east(home)).is_none());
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
                facing: 0,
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
                    facing: 0,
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
                facing: 0,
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
fn a_settlement_learns_fields_with_no_farm_on_the_copy_ladder_in_essence_alone() {
    let (d, home) = building_world();
    super::resource_commands::grant(d, home, crate::resources::ESSENCE, 1000000 * crate::rules::RESOURCE_PRECISION);
    let fields = crate::research::FIELDS_RESEARCH;
    assert_eq!(realm_level(d, home), 0);
    let first = first_essence(realm_level(d, home));
    for level in 1_u16..8 {
        let step: u128 = (level - 1).into();
        assert_eq!(learn(d, home, fields), first * (1 + step * step));
        assert_eq!(research_level(d, home, fields), level);
    }
    assert_eq!(research_price(fields, 6), 26 * first);
}

#[test]
fn well_lore_opens_at_settlement_shrine_lore_after_it_at_city_and_spire_lore_at_kingdom() {
    let (d, home) = building_world();
    super::resource_commands::grant(d, home, crate::resources::ESSENCE, 1000000 * crate::rules::RESOURCE_PRECISION);
    let lore = crate::research::LORE_RESEARCH;
    assert_eq!(learn(d, home, lore), first_essence(realm_level(d, home)));
    assert_eq!(research_level(d, home, lore), crate::research::LORE_WELLS.into());
    for (castle, opened) in array![(1_u8, crate::research::LORE_SHRINES), (2, crate::research::LORE_SPIRES)] {
        assert_refused(d, home, lore, "research needs a higher realm level");
        assert_eq!(research_level(d, home, lore), (opened - 1).into());
        while realm_level(d, home) < castle {
            level_up(d, home, FIXTURE_START + 40);
        }
        assert_eq!(learn(d, home, lore), first_essence(castle));
        assert_eq!(research_level(d, home, lore), opened.into());
    }
    assert_refused(d, home, lore, "research row is complete");
}

#[test]
fn fields_add_their_step_to_every_farm_standing_or_future_and_tools_raise_workshops_alone() {
    let (d, home) = research_world();
    let wheat = 35_u8;
    assert!(execute(d, build_toward(home, crate::research::FARM, 0), FIXTURE_START + 40));
    assert!(execute(d, build_toward(home, crate::research::FARM, 1), FIXTURE_START + 40));
    let base = rate(d, home, wheat) / 2;
    for _ in 0_u8..3 {
        learn(d, home, crate::research::FIELDS_RESEARCH);
    }
    let fields = stepped(base, 3);
    assert_eq!(fields - base, 3 * base / 10);
    assert_eq!(rate(d, home, wheat), 2 * fields);
    assert!(execute(d, build_toward(home, crate::research::FARM, 2), FIXTURE_START + 40));
    assert_eq!(rate(d, home, wheat), 3 * fields);
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
    assert_eq!(rate(d, home, wheat), 2 * fields);
    let labor = crate::resources::LABOR;
    let castle = rate(d, home, labor);
    let workshop = crate::balance::structures::BOARD.workshop_rate;
    assert!(execute(d, build_toward(home, crate::research::WORKSHOP, 3), FIXTURE_START + 40));
    assert_eq!(rate(d, home, labor), castle + workshop);
    learn(d, home, crate::research::TOOLS_RESEARCH);
    assert_eq!(rate(d, home, labor), castle + stepped(workshop, 1));
    assert_eq!(rate(d, home, wheat), 2 * fields);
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
fn a_level_the_realm_cannot_pay_in_essence_is_refused_and_changes_nothing() {
    let (d, home) = building_world();
    let fields = crate::research::FIELDS_RESEARCH;
    let price = research_price(fields, 2);
    super::resource_commands::grant(d, home, crate::resources::ESSENCE, research_price(fields, 1) + price);
    learn(d, home, fields);
    let held = balance(d, home, crate::resources::ESSENCE);
    start_cheat_caller_address(d.games, d.games);
    crate::resources::IResourceOperationsDispatcherTrait::spend_resource(
        IResourceOperationsDispatcher { contract_address: d.games },
        home,
        crate::resources::ESSENCE,
        held - (price - 1),
        FIXTURE_START + 40,
        crate::commands::resource_context(
            crate::commands::ExecutionContext {
                timestamp: FIXTURE_START + 40, ..crate::tests::context(d.games, home.game_id),
            },
        ),
    );
    stop_cheat_caller_address(d.games);
    assert_eq!(balance(d, home, crate::resources::ESSENCE), price - 1);
    let before = resource_facts(d, home);
    assert_terminal_rejection(d, research(home, fields), FIXTURE_START + 40);
    assert_eq!(resource_facts(d, home), before);
    assert_eq!(research_level(d, home, fields), 1);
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
fn every_ladder_row_charges_its_castle_price_times_one_plus_the_square_of_the_levels_before() {
    for row in array![
        crate::research::FIELDS_RESEARCH, crate::research::TOOLS_RESEARCH, crate::research::CONSCRIPTION_RESEARCH,
        crate::research::STAMINA_RESEARCH, crate::research::RATIONS_RESEARCH, crate::research::ARCHITECTURE_RESEARCH,
        crate::research::PACK_LOAD_RESEARCH, crate::research::TROOP_CAPACITY_RESEARCH,
    ] {
        let (d, home) = research_world();
        let castle = crate::logic::research::row(row).opens_at;
        for level in 1_u16..6 {
            let step: u128 = (level - 1).into();
            assert_eq!(learn(d, home, row), first_essence(castle) * (1 + step * step));
            assert_eq!(research_level(d, home, row), level);
        }
    }
}

#[test]
fn lodges_produce_scouts_without_a_training_gate_and_each_copy_adds_its_rate() {
    let (d, home) = research_world();
    assert!(execute(d, build_toward(home, crate::research::SCOUTS_LODGE, 0), FIXTURE_START + 40));
    let expected = crate::logic::resources::rule(32).realm_rate;
    assert_eq!(rate(d, home, 32), expected);
    assert!(execute(d, build_toward(home, crate::research::SCOUTS_LODGE, 1), FIXTURE_START + 40));
    assert_eq!(rate(d, home, 32), 2 * expected);
}

#[test]
fn conscription_settles_and_adds_its_step_to_every_troop_building_standing_or_future() {
    let (d, home) = research_world();
    for (category, direction) in array![
        (crate::research::BARRACKS, 0_u8), (crate::research::RANGE, 1), (crate::research::SCOUTS_LODGE, 2),
    ] {
        assert!(execute(d, build_toward(home, category, direction), FIXTURE_START + 40));
    }
    let conscription = crate::research::CONSCRIPTION_RESEARCH;
    assert!(execute(d, research(home, conscription), FIXTURE_START + 100));
    for resource_type in array![26_u8, 29, 32] {
        let base = crate::logic::resources::rule(resource_type).realm_rate;
        assert_eq!(rate(d, home, resource_type), stepped(base, 1));
        assert_eq!(balance(d, home, resource_type), base.into() * 60);
    }
    assert!(execute(d, research(home, conscription), FIXTURE_START + 160));
    for resource_type in array![26_u8, 29, 32] {
        let base = crate::logic::resources::rule(resource_type).realm_rate;
        assert_eq!(stepped(base, 2) - base, 2 * base / 10);
        assert_eq!(rate(d, home, resource_type), stepped(base, 2));
        assert_eq!(balance(d, home, resource_type), base.into() * 60 + stepped(base, 1).into() * 60);
    }
    let archers = crate::logic::resources::rule(29).realm_rate;
    let held = balance(d, home, 29);
    assert!(execute(d, build_toward(home, crate::research::RANGE, 5), FIXTURE_START + 160));
    assert_eq!(rate(d, home, 29), 2 * stepped(archers, 2));
    assert!(
        execute(
            d,
            Command::DestroyBuilding(
                ChangeBuilding {
                    structure_id: home.entity_id,
                    coord: crate::geometry::neighbor(Coord { alt: false, x: 10, y: 10 }, 5),
                },
            ),
            FIXTURE_START + 190,
        ),
    );
    assert_eq!(rate(d, home, 29), stepped(archers, 2));
    assert_eq!(balance(d, home, 29), held + 2 * stepped(archers, 2).into() * 30);
}

#[test]
fn each_castle_opens_its_own_buildings_and_none_of_a_later_castle() {
    let (d, home) = building_world();
    for (category, direction) in array![
        (crate::research::FARM, 0_u8), (crate::research::WORKSHOP, 1), (crate::research::PASTURE, 2),
    ] {
        build_paid(d, home, category, direction);
    }
    assert_refused_below_its_castle(d, home, crate::research::POND);
    level_up(d, home, FIXTURE_START + 40);
    build_paid(d, home, crate::research::POND, 3);
    assert_refused_below_its_castle(d, home, crate::research::ARMORY);
    level_up(d, home, FIXTURE_START + 40);
    build_paid(d, home, crate::research::ARMORY, 4);
    level_up(d, home, FIXTURE_START + 40);
}

#[test]
fn the_meadow_the_orchard_and_the_grove_are_no_longer_offered() {
    let (d, home) = research_world();
    for category in array![crate::research::MEADOW, crate::research::ORCHARD, crate::research::GROVE] {
        assert_refused_below_its_castle(d, home, category);
    }
}

#[test]
fn retired_buildings_keep_their_plots_help_nothing_and_can_be_destroyed() {
    for category in array![45_u8, 46, 47, 49, crate::research::ORCHARD] {
        check_retired(category);
    }
}

fn check_retired(category: u8) {
    let (d, home) = research_world();
    let standing = output_rates(d, home);
    restore_east_plot(d, home, category);
    build_paid(d, home, crate::research::FARM, 1);
    assert_eq!(
        rate(d, home, crate::resources::WHEAT), crate::logic::resources::rule(crate::resources::WHEAT).realm_rate,
    );
    assert_terminal_rejection(d, build_toward(home, crate::research::POND, 0), FIXTURE_START + 40);
    let labor = balance(d, home, crate::resources::LABOR);
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
    assert_eq!(balance(d, home, crate::resources::LABOR), labor + 50);
    assert_eq!(rate(d, home, crate::resources::LABOR), *standing.at(1));
}

pub fn restore_east_plot(d: super::Deployment, home: ResourceKey, category: u8) {
    let building = crate::buildings::Building { category, paused: false, labor_paid: 100 };
    snforge_std::interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            state.buildings.buildings.write((home.game_id, home.entity_id, 11, 10), building);
            let mut counts = crate::logic::buildings::counts(home);
            crate::buildings::change_building_count(ref counts, category, true);
            state.buildings.structure_buildings.write((home.game_id, home.entity_id), counts.buildings);
            state.buildings.structure_buildings_more.write((home.game_id, home.entity_id), counts.more.packed_counts_4);
        },
    );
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
    let (city, city_home) = building_world();
    level_up(city, city_home, FIXTURE_START);
    assert_eq!(
        build_paid(city, city_home, crate::research::DONKEY_STABLE, 0),
        building_cost(crate::research::RANGE, crate::resources::LABOR),
    );
    let (d, home) = research_world();
    for castle in array![
        array![crate::research::FARM, crate::research::WORKSHOP, crate::research::BARRACKS, crate::research::PASTURE]
            .span(),
        array![crate::research::RANGE, crate::research::SCOUTS_LODGE, crate::research::TAVERN, crate::research::POND]
            .span(),
        array![crate::research::ARMORY].span(),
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
fn armory_copies_cost_the_first_price_times_one_plus_the_square_of_the_copies_before_them() {
    let (d, home) = research_world();
    let first = building_cost(crate::research::ARMORY, crate::resources::LABOR);
    let mut before: u128 = 0;
    for direction in 0_u8..5 {
        let multiple = 1 + before * before;
        assert_eq!(build_paid(d, home, crate::research::ARMORY, direction), first * multiple);
        before += 1;
    }
    assert!(execute(d, Command::DestroyBuilding(change(home)), FIXTURE_START + 40));
    let standing = before - 1;
    assert_eq!(build_paid(d, home, crate::research::ARMORY, 0), first * (1 + standing * standing));
}

#[test]
fn a_store_or_a_place_that_touches_only_the_castle_changes_no_output() {
    let (d, home) = research_world();
    let standing = output_rates(d, home);
    for category in array![
        crate::research::DONKEY_STABLE, crate::research::POND, crate::research::ARMORY, crate::research::PASTURE,
        crate::research::TAVERN,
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
fn oath_slot_two_opens_at_a_city_and_slot_three_at_a_kingdom_only_after_slot_two() {
    let (d, home) = building_world();
    super::resource_commands::grant(d, home, crate::resources::ESSENCE, 1000000 * crate::rules::RESOURCE_PRECISION);
    let slots = crate::research::OATH_SLOTS_RESEARCH;
    assert_refused(d, home, slots, "research needs a higher realm level");
    level_up(d, home, FIXTURE_START + 40);
    assert_eq!(learn(d, home, slots), first_essence(realm_level(d, home)));
    assert_eq!(crate::research::oath_slots(research_level(d, home, slots)), 2);
    assert_refused(d, home, slots, "research needs a higher realm level");
    level_up(d, home, FIXTURE_START + 40);
    assert_eq!(learn(d, home, slots), first_essence(realm_level(d, home)));
    assert_eq!(crate::research::oath_slots(research_level(d, home, slots)), 3);
    level_up(d, home, FIXTURE_START + 40);
    assert_refused(d, home, slots, "research row is complete");
}

fn first_essence(castle: u8) -> u128 {
    *crate::balance::structures::RESEARCH_FIRST_ESSENCE.span().at(castle.into())
}

fn research_price(row: u8, level: u16) -> u128 {
    crate::logic::research::essence_price(
        crate::logic::research::row(row), level, crate::balance::rules::BUILDING_CONFIG.base_cost_percent_increase,
    )
}

fn learn(d: super::Deployment, home: ResourceKey, row: u8) -> u128 {
    let essence = balance(d, home, crate::resources::ESSENCE);
    let labor = balance(d, home, crate::resources::LABOR);
    assert!(execute(d, research(home, row), FIXTURE_START + 40));
    assert_eq!(balance(d, home, crate::resources::LABOR), labor);
    essence - balance(d, home, crate::resources::ESSENCE)
}

fn assert_refused(d: super::Deployment, home: ResourceKey, row: u8, reason: ByteArray) {
    let mut refused = snforge_std::spy_events();
    assert!(!execute(d, research(home, row), FIXTURE_START + 40));
    assert_eq!(super::play_fixture::rejection(ref refused, d.games).reason, reason);
}
