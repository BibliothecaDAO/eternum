pub use world_test_support::tests::registrar::*;
use crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
const NOW: u64 = super::play_fixture::FIXTURE_START + 240;

#[test]
fn expedition_rollover_expires_armies_and_preserves_the_home_economy() {
    let d = setup();
    let (game_id, home, category) = expedition_home(d);
    let structures = IStructureOperationsDispatcher { contract_address: d.games };
    let home_id = home.entity_id;
    let home_before = structures.structure(home).unwrap();
    assert_eq!(home_before.owner, d.actor);
    let map = IMapLogicDispatcher { contract_address: d.games };
    assert!(structures.position(home).is_none());
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let labor = ResourceSlot { game_id, entity_id: home_id, resource_type: 23 };
    let capacity = resources.resource_weight(home).capacity;
    let muster = muster_command(home, category, 0, 0);
    let old_id = *structures.home_armies(home).at(0);
    let troops = GameState { contract_address: d.games };
    let old = ExplorerKey { game_id, explorer_id: old_id };
    let read_day = |
        id,
    | snforge_std::interact_with_state(d.games, || crate::state::read().troops.army_days.read((game_id, id)));
    assert_eq!(read_day(old_id), Some(0));
    let yesterday = troops.resolved_explorer(old).unwrap().coord;
    assert!(execute_in_game(d, game_id, Command::Explore(Explore { explorer_id: old_id, direction: 0 }), NOW));
    let after_explore = troops.resolved_explorer(old).unwrap().coord;
    let stored = resources.resource_balance(labor);
    let producer = resources.resource_production(labor);
    let old_tile = map.tile(crate::geometry::tile_key(game_id, crate::geometry::neighbor(yesterday, 0)));
    let tomorrow = day_start(d, game_id, 1);
    assert!(!execute_in_game(d, game_id, Command::Explore(Explore { explorer_id: old_id, direction: 1 }), tomorrow));
    assert_eq!(troops.resolved_explorer(old).unwrap().coord, after_explore);
    fund(d, home);
    assert!(execute_in_game(d, game_id, muster, tomorrow + 1));
    assert!(troops.resolved_explorer(old).is_none());
    assert_eq!(read_day(old_id), None);
    let new_id = *structures.home_armies(home).at(0);
    assert_eq!(read_day(new_id), Some(1));
    let today = troops.resolved_explorer(ExplorerKey { game_id, explorer_id: new_id }).unwrap().coord;
    super::state::assert_spatial_indexes(
        d.games,
        game_id,
        array![home.entity_id, old_id, new_id].span(),
        array![yesterday, crate::geometry::neighbor(yesterday, 0), today].span(),
    );
    assert_ne!(today.y / SETTLEMENT_SPACING_STEPS, yesterday.y / SETTLEMENT_SPACING_STEPS);
    assert_eq!(
        map.tile(crate::geometry::tile_key(game_id, crate::geometry::neighbor(yesterday, 0))).unwrap().data
            / 0x20000000000,
        old_tile.unwrap().data / 0x20000000000,
    );
    assert!(map.tile(crate::geometry::tile_key(game_id, crate::geometry::neighbor(today, 0))).is_none());
    assert!(structures.position(home).is_none());
    assert_eq!(resources.resource_weight(home).capacity, capacity);
    assert_eq!(resources.resource_balance(labor), stored);
    assert_eq!(resources.resource_production(labor), producer);
    start_cheat_caller_address(d.games, d.games);
    resources
        .grant_resource(
            home,
            23,
            0,
            tomorrow + 20,
            crate::commands::resource_context(
                crate::commands::ExecutionContext {
                    timestamp: tomorrow + 20, ..crate::tests::context(d.games, (home).game_id),
                },
            ),
        );
    stop_cheat_caller_address(d.games);
    let elapsed: u128 = (tomorrow + 20 - producer.last_settled_at.into()).into();
    let limit = snforge_std::interact_with_state(d.games, || crate::logic::stores::store_limit(home, 23).unwrap());
    assert_eq!(
        resources.resource_balance(labor), core::cmp::min(stored + elapsed * producer.production_rate.into(), limit),
    );
    assert_eq!(resources.resource_production(labor).production_rate, producer.production_rate);
    assert!(
        execute_in_game(d, game_id, Command::Explore(Explore { explorer_id: new_id, direction: 0 }), tomorrow + 20),
    );
    for cost in crate::logic::upgrades::recipe(1).costs {
        super::resource_commands::grant(d, home, *cost.resource_type, *cost.amount);
    }
    assert!(execute_in_game(d, game_id, Command::LevelUp(home_id), tomorrow + 30));
    assert_eq!(structures.structure(home).unwrap().base.level, 1);
    assert!(structures.position(home).is_none());
}

#[test]
fn expedition_regions_remain_disjoint_for_every_depth_through_a_season() {
    let mut regions: core::dict::Felt252Dict<u32> = Default::default();
    for day in 0_u64..105 {
        for depth in 0_u8..4 {
            for realm in array![1_u16, 2, 8000] {
                let site = crate::expeditions::site(SETTLEMENT_SPACING_STEPS, realm.into(), day, depth);
                let region: felt252 = Into::<u32, felt252>::into(site.x / SETTLEMENT_SPACING_STEPS) * 0x100000000
                    + Into::<u32, felt252>::into(site.y / SETTLEMENT_SPACING_STEPS);
                assert_eq!(regions.get(region), 0);
                regions.insert(region, 1);
                assert_eq!(crate::expeditions::region_day(site, SETTLEMENT_SPACING_STEPS), day);
            }
        }
    }
}

#[test]
#[should_panic(expected: ("outside expedition region",))]
fn an_expedition_cannot_move_into_yesterdays_region() {
    let yesterday = crate::expeditions::site(SETTLEMENT_SPACING_STEPS, 1, 0, 0);
    let today = crate::expeditions::site(SETTLEMENT_SPACING_STEPS, 1, 1, 0);
    crate::expeditions::assert_same_region(today, yesterday, SETTLEMENT_SPACING_STEPS);
}

#[test]
fn a_realm_deploys_two_armies_as_a_settlement_and_five_as_an_empire_without_guards_or_returning_troops() {
    let d = setup();
    let (game_id, home, category) = expedition_home(d);
    let structures = IStructureOperationsDispatcher { contract_address: d.games };
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let guards = IGuardsDispatcher { contract_address: d.games };
    assert_eq!(guards.guard(GuardKey { game_id, structure_id: home.entity_id, slot: 0 }).troops.count, 0);
    assert_eq!(
        crate::troops::max_army_size(crate::balance::rules::TROOP_LIMIT_CONFIG, 0, crate::troops::TroopTier::T1), 3000,
    );
    assert_eq!(structures.home_armies(home).len(), 2);
    fund(d, home);
    let mut spy = snforge_std::spy_events();
    assert!(!execute_in_game(d, game_id, muster_command(home, category, 2, 2), NOW));
    assert_eq!(super::play_fixture::rejection(ref spy, d.games).reason, "army slot beyond allowance");
    for level in 1_u8..4 {
        super::building_commands::level_up(d, home, NOW);
        assert_eq!(structures.structure(home).unwrap().base.troop_max_guard_count, 0);
        fund(d, home);
        assert!(execute_in_game(d, game_id, muster_command(home, category, level + 1, level + 1), NOW));
    }
    assert_eq!(structures.home_armies(home).len(), 5);
    fund(d, home);
    let mut spy = snforge_std::spy_events();
    assert!(!execute_in_game(d, game_id, muster_command(home, category, 5, 5), NOW));
    assert_eq!(super::play_fixture::rejection(ref spy, d.games).reason, "army slot beyond allowance");
    let id = *structures.home_armies(home).at(0);
    let slot = ResourceSlot {
        game_id, entity_id: home.entity_id, resource_type: crate::troops::troop_resource(held_troop(d, home), 0),
    };
    let before = resources.resource_balance(slot);
    let to_guard = crate::troop_management::ManageTroops::Transfer(
        crate::troop_management::TransferTroopsCommand {
            source: crate::troop_management::Army::Explorer(id),
            target: crate::troop_management::Army::Guard(
                crate::troop_management::GuardSlot { structure_id: home.entity_id, slot: 0 },
            ),
            amount: RESOURCE_PRECISION,
            expected_source_ends: false,
            expected_target_empty: true,
            expected_loadout: 0,
        },
    );
    assert!(!execute_in_game(d, game_id, Command::ManageTroops(to_guard), NOW));
    let remove = crate::troop_management::ManageTroops::RemoveExplorer(id);
    assert!(execute_in_game(d, game_id, Command::ManageTroops(remove), NOW));
    assert_eq!(resources.resource_balance(slot), before);
}

#[test]
fn surface_sites_pay_initial_guards_once_without_rift_production() {
    assert_capture_at(false, None);
}

#[test]
fn an_empty_surface_tile_pays_one_percent_of_the_army_in_labor_and_the_veil_and_the_hollow_pay_nothing() {
    for (layer, ring, tier, labor) in array![
        (0_u8, 1_u8, crate::troops::TroopTier::T1, 100_u128), (0, 1, crate::troops::TroopTier::T2, 100),
        (0, 3, crate::troops::TroopTier::T1, 100), (0, 4, crate::troops::TroopTier::T1, 100),
        (1, 1, crate::troops::TroopTier::T1, 0), (2, 1, crate::troops::TroopTier::T1, 0),
    ] {
        let (d, game_id, key) = setup_frontier_relics();
        stand_in_ring(d, key, layer, ring);
        let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
        army.troops.count = 10_000 * RESOURCE_PRECISION;
        army.troops.tier = tier;
        super::resource_commands::set_explorer_fixture(d.games, key, army);
        let home = ResourceKey { game_id, entity_id: army.owner };
        super::frontier_economy::drain(d, home, crate::resources::LABOR, NOW + 1);
        let resources = IResourceOperationsDispatcher { contract_address: d.games };
        let essence = ResourceSlot { game_id, entity_id: army.owner, resource_type: crate::resources::ESSENCE };
        let essence_before = resources.resource_balance(essence);
        let root = discovery_root(game_id, next_finds(d, key), 0, crate::discovery::Discovery::None);
        assert!(explore_with_root(d, game_id, key.explorer_id, root, NOW + 1));
        assert_eq!(
            resources.resource_balance(ResourceSlot { resource_type: crate::resources::LABOR, ..essence }),
            labor * RESOURCE_PRECISION,
        );
        assert_eq!(resources.resource_balance(essence), essence_before);
    }
}

#[test]
fn sites_pay_the_same_initial_guard_in_a_days_last_minute_as_in_its_first() {
    assert_capture_at(true, None);
}

#[test]
fn a_clear_records_its_whole_labor_whatever_the_store_has_room_for() {
    for room in array![0_u128, 1_u128] {
        assert_capture_at(false, Some(room));
    }
}

#[test]
fn a_herd_clear_pays_wheat_once_and_removes_its_blocker() {
    beast_clear_payout(false, false, 0, 1);
}

#[test]
fn a_herd_clear_past_the_store_leaves_its_wheat_on_the_cart() {
    beast_clear_payout(true, false, 0, 1);
}

#[test]
fn an_oathsworn_beaten_in_each_ring_that_holds_one_offers_oaths_and_pays_no_resources() {
    beast_clear_payout(false, true, 0, 2);
    beast_clear_payout(false, true, 0, 3);
}

#[test]
fn a_herd_in_the_surface_dark_pays_more_than_its_guard_had() {
    beast_clear_payout(false, false, 0, crate::expeditions::DARK);
}

#[test]
fn a_herd_of_the_hollow_frees_a_pet_from_the_third_ring_on() {
    beast_clear_payout(false, false, crate::expeditions::HOLLOW, 3);
}

#[test]
fn a_herd_in_the_veil_or_the_hollow_pays_nothing() {
    for layer in 1_u8..3 {
        beast_clear_payout(false, false, layer, 1);
    }
}

fn kinds_freed(d: crate::tests::Deployment, home: ResourceKey) -> u64 {
    snforge_std::interact_with_state(d.games, || crate::logic::construction::pets::freed(home).kinds)
}

fn freed_by(d: crate::tests::Deployment, site: ResourceKey, coord: crate::troops::Coord, band: bool, layer: u8) -> u64 {
    let ring = snforge_std::interact_with_state(d.games, || crate::logic::expeditions::ring_at(coord));
    if layer == crate::expeditions::HOLLOW {
        return if ring == 3 {
            crate::pets::kind_bit(crate::pets::BANSHEE)
        } else {
            0
        };
    }
    let kind = snforge_std::interact_with_state(
        d.games,
        || if layer == crate::expeditions::VEIL {
            crate::pets::boss_pet(crate::logic::veil_boss::kind_at(site.game_id, coord))
        } else {
            crate::pets::surface_pet(if band {
                crate::pets::BAND_PET
            } else {
                crate::pets::HERD_PET
            }, ring)
        },
    );
    crate::pets::kind_bit(kind)
}

fn beast_clear_payout(full: bool, band: bool, layer: u8, ring: u8) {
    let discovery = if band {
        crate::discovery::Discovery::BeastBand
    } else {
        crate::discovery::Discovery::Beasts
    };
    let (d, game_id, key) = setup_frontier_relics();
    strong_frontier_army(d, game_id, key);
    stand_in_ring(d, key, layer, ring);
    let army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let odds = next_finds(d, key);
    assert!(if band {
        odds.band_bps
    } else {
        odds.herd_bps
    } != 0, "this ring holds no such beast");
    let seed = 7;
    let coord = crate::geometry::neighbor(army.coord, 0);
    let context = crate::commands::ExecutionContext { timestamp: NOW, ..crate::tests::context(d.games, game_id) };
    start_cheat_caller_address(d.games, d.games);
    let structures = IStructureOperationsDispatcher { contract_address: d.games };
    let id = structures
        .create_discovery(game_id, army.owner, coord, discovery, seed, NOW, crate::commands::action_context(context));
    stop_cheat_caller_address(d.games);
    let site_key = ResourceKey { game_id, entity_id: id };
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let home = ResourceKey { game_id, entity_id: army.owner };
    if layer != 0 {
        raise_guardian(d, home, crate::expeditions::region_center(coord, SETTLEMENT_SPACING_STEPS), NOW);
    }
    let wheat = ResourceSlot { game_id, entity_id: army.owner, resource_type: crate::resources::WHEAT };
    let cap = super::building_commands::store_limit(d, home, crate::resources::WHEAT);
    if full {
        super::resource_commands::grant(d, home, crate::resources::WHEAT, cap);
    } else {
        super::frontier_economy::spend(d, home, crate::resources::WHEAT, resources.resource_balance(wheat), NOW + 1);
    }
    let before = resources.resource_balance(wheat);
    assert_eq!(before, if full {
        cap
    } else {
        0
    });
    let attack = Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: id });
    assert!(execute_in_game(d, game_id, attack, NOW + 1));
    let site = snforge_std::interact_with_state(
        d.games, || crate::logic::expeditions::expedition_site(site_key).unwrap(),
    );
    let progress = snforge_std::interact_with_state(d.games, || crate::logic::progression::require(key));
    assert_eq!(progress.oath_pick != 0, band);
    assert_eq!(kinds_freed(d, home), freed_by(d, site_key, coord, band, layer));
    let pay_percent = ring_rules_at(d, coord).pay_percent;
    let amount = if band {
        0
    } else {
        site.initial_guard_count * pay_percent.into() / 100
    };
    let fits = core::cmp::min(amount, cap - before);
    assert_eq!(
        site.clear,
        Some(
            crate::expeditions::SiteClear {
                explorer_id: key.explorer_id,
                home_id: army.owner,
                reward: if band || pay_percent == 0 {
                    None
                } else {
                    Some(crate::resources::ResourceAmount { resource_type: crate::resources::WHEAT, amount })
                },
            },
        ),
    );
    assert_eq!(resources.resource_balance(wheat) - before, fits);
    let cart = snforge_std::interact_with_state(d.games, || crate::logic::stores::cart(home, NOW + 1));
    assert_eq!((cart.wheat, cart.labor), (amount - fits, 0));
    assert_site_removed(d, site_key);
    let (beaten, next) = snforge_std::interact_with_state(
        d.games,
        || (
            crate::logic::guards::guard(crate::guards::GuardKey { game_id, structure_id: id, slot: 0 }),
            crate::logic::guards::GuardState::next(site_key, 4),
        ),
    );
    assert_eq!(beaten.troops.count, 0);
    let side = if layer == crate::expeditions::VEIL {
        let boss = snforge_std::interact_with_state(d.games, || crate::logic::veil_boss::kind_at(game_id, coord));
        crate::veil_boss::troop_of(boss)
    } else if layer == crate::expeditions::HOLLOW {
        crate::expeditions::straggler(ring, seed)
    } else if band {
        crate::troops::TroopType::Archer
    } else {
        crate::troops::TroopType::Knight
    };
    assert_eq!(beaten.troops.category, side);
    assert!(beaten.destroyed_tick != 0);
    assert!(next.is_none());
    assert!(
        snforge_std::interact_with_state(
            d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)),
        )
            .is_none(),
    );
    assert!(!execute_in_game(d, game_id, attack, NOW + 2));
    assert_eq!(resources.resource_balance(wheat), before + fits);
}

#[test]
fn expedition_deploy_fills_the_free_slot_beside_the_starting_armies_and_a_removed_army_leaves_it_at_zero() {
    let d = setup();
    let (game_id, home, category) = expedition_home(d);
    let free: u8 = 2;
    raise_army_cap(d, home, (free + 1).into());
    let key = crate::troops::RealmSlotKey { game_id, structure_id: home.entity_id, slot: free };
    let read_slot = |key| snforge_std::interact_with_state(d.games, || crate::logic::slot_rows::read(key));
    let troops = GameState { contract_address: d.games };
    let structures = IStructureOperationsDispatcher { contract_address: d.games };
    assert_eq!(structures.home_armies(home).len(), 2);
    assert!(read_slot(key).is_none());
    fund(d, home);
    assert!(execute_in_game(d, game_id, muster_command(home, category, free, free), NOW));
    let fresh = read_slot(key).unwrap();
    let explorer = ExplorerKey { game_id, explorer_id: fresh.explorer_id };
    let army = troops.explorer(explorer).unwrap();
    assert_eq!(army.troops.stamina, crate::troops::StaminaSource::Slot(free));
    assert_eq!(fresh.stamina.amount, starting_bar(army.troops));
    let before = structures.home_armies(home);
    let beyond = free + 1;
    fund(d, home);
    assert!(!execute_in_game(d, game_id, muster_command(home, category, 3, 0), NOW));
    assert!(!execute_in_game(d, game_id, muster_command(home, category, 3, beyond), NOW));
    assert_eq!(structures.home_armies(home), before);
    assert_eq!(read_slot(key).unwrap(), fresh);
    assert!(read_slot(crate::troops::RealmSlotKey { slot: beyond, ..key }).is_none());
    let mut tired = troops.resolved_explorer(explorer).unwrap();
    tired.troops.stamina.set_amount(7);
    tired.troops.stamina.set_settled_at(NOW);
    super::resource_commands::set_explorer_fixture(d.games, explorer, tired);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(explorer.explorer_id)),
            NOW,
        ),
    );
    assert!(execute_in_game(d, game_id, muster_command(home, category, free, free), NOW));
    let reused = read_slot(key).unwrap();
    assert!(reused.explorer_id != fresh.explorer_id);
    assert_eq!(reused.stamina.amount, 0);
}

#[test]
fn expedition_slot_left_at_zero_starts_full_the_next_day() {
    let d = setup();
    let (game_id, home, category) = expedition_home(d);
    let (first, second) = expedition_armies(d, home);
    let slot_key = crate::troops::RealmSlotKey { game_id, structure_id: home.entity_id, slot: 0 };
    let read_slot = |key| snforge_std::interact_with_state(d.games, || crate::logic::slot_rows::read(key));
    let troops = GameState { contract_address: d.games };
    assert_eq!(troops.explorer(first).unwrap().troops.stamina, crate::troops::StaminaSource::Slot(0));
    assert_eq!(troops.explorer(second).unwrap().troops.stamina, crate::troops::StaminaSource::Slot(1));
    assert_eq!(read_slot(slot_key).unwrap().explorer_id, first.explorer_id);
    assert!(read_slot(crate::troops::RealmSlotKey { slot: 2, ..slot_key }).is_none());
    let mut tired = troops.resolved_explorer(first).unwrap();
    tired.troops.stamina.set_amount(7);
    tired.troops.stamina.set_settled_at(NOW);
    super::resource_commands::set_explorer_fixture(d.games, first, tired);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(first.explorer_id)),
            NOW,
        ),
    );
    let lost = read_slot(slot_key).unwrap();
    assert_eq!(lost.explorer_id, 0);
    assert_eq!(lost.stamina.amount, 0);
    fund(d, home);
    assert!(execute_in_game(d, game_id, muster_command(home, category, 0, 0), NOW));
    let replacement = read_slot(slot_key).unwrap().explorer_id;
    assert!(replacement != first.explorer_id && replacement != 0);
    assert_eq!(read_slot(slot_key).unwrap().stamina, lost.stamina);
    assert_eq!(read_slot(crate::troops::RealmSlotKey { slot: 1, ..slot_key }).unwrap().explorer_id, second.explorer_id);
    let tomorrow = day_start(d, game_id, 1);
    fund(d, home);
    assert!(execute_in_game(d, game_id, muster_command(home, category, 0, 0), tomorrow));
    let next = read_slot(slot_key).unwrap();
    assert!(next.explorer_id != replacement && next.explorer_id != 0);
    let army = troops.explorer(ExplorerKey { game_id, explorer_id: next.explorer_id }).unwrap();
    assert_eq!(next.stamina.amount, starting_bar(army.troops));
    assert_eq!(Into::<u32, u64>::into(next.stamina.settled_at), tomorrow);
    assert!(troops.explorer(ExplorerKey { game_id, explorer_id: replacement }).is_none());
}

#[test]
fn expedition_death_leaves_the_slot_at_zero() {
    let d = setup();
    let (game_id, home, category) = expedition_home(d);
    let (first, _) = expedition_armies(d, home);
    let key = crate::troops::RealmSlotKey { game_id, structure_id: home.entity_id, slot: 0 };
    let troops = GameState { contract_address: d.games };
    snforge_std::interact_with_state(d.games, || crate::logic::army_discovery::write(first, 4));
    let mut defeated = troops.resolved_explorer(first).unwrap();
    let before = defeated.troops.count;
    defeated.troops.count = 0;
    defeated.troops.stamina.set_amount(2);
    let defeated = defeated;
    let context = crate::commands::action_context(
        crate::commands::ExecutionContext { raw_root: 1, timestamp: NOW, ..crate::tests::context(d.games, game_id) },
    );
    let class_hash = super::declare_logic("TroopsLogic");
    snforge_std::interact_with_state(
        d.games,
        || {
            IBattleResolutionLibraryDispatcher { class_hash }.finish_battle(first, defeated, before, context);
        },
    );
    let vacant = snforge_std::interact_with_state(d.games, || crate::logic::slot_rows::read(key)).unwrap();
    assert_eq!(vacant.explorer_id, 0);
    assert_eq!(vacant.stamina.amount, 0);
    assert!(troops.explorer(first).is_none());
    assert_eq!(army_discovery(d, first), None);
    fund(d, home);
    assert!(execute_in_game(d, game_id, muster_command(home, category, 0, 0), NOW + 1));
    let reused = snforge_std::interact_with_state(d.games, || crate::logic::slot_rows::read(key)).unwrap();
    assert!(reused.explorer_id != first.explorer_id && reused.explorer_id != 0);
    assert_eq!(reused.stamina, vacant.stamina);
}

#[test]
fn frontier_floor_is_per_army_across_layers_and_a_remuster_starts_at_zero() {
    let d = setup();
    let (game_id, home, category) = expedition_home(d);
    let (first, second) = expedition_armies(d, home);
    assert_eq!(army_discovery(d, first), Some(0));
    assert_eq!(army_discovery(d, second), Some(0));
    let tomorrow = day_start(d, game_id, 1);
    for index in 0_u8..9 {
        let key = if index == 7 {
            second
        } else {
            first
        };
        let depth = index % 3;
        let count = if index == 7 {
            0
        } else {
            core::cmp::min(index, 7)
        };
        let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
        let centre = crate::expeditions::site(
            SETTLEMENT_SPACING_STEPS, crate::entity_ids::namespace(home.entity_id), 0, depth,
        );
        army.coord = crate::troops::Coord { x: centre.x + 5 + Into::<u8, u32>::into(index), ..centre };
        while !is_open(d, game_id, army.coord) || !is_open(d, game_id, crate::geometry::neighbor(army.coord, 0)) {
            army.coord.x += 16;
        }
        let location = crate::geometry::tile_key(game_id, army.coord);
        snforge_std::interact_with_state(d.games, || crate::logic::map::MapState::reveal(location, 1));
        super::resource_commands::set_explorer_fixture(d.games, key, army);
        assert_eq!(army_discovery(d, key), Some(count));

        let expected = if count == 7 {
            crate::discovery::Discovery::Beasts
        } else {
            crate::discovery::Discovery::None
        };
        let root = discovery_root(game_id, next_finds(d, key), count, expected);
        let time = NOW + 1 + Into::<u8, u64>::into(index);
        assert!(time < tomorrow);
        assert!(explore_with_root(d, game_id, key.explorer_id, root, time));
        if count == 7 {
            let tile = crate::geometry::tile_key(game_id, crate::geometry::neighbor(army.coord, 0));
            let occupied = snforge_std::interact_with_state(d.games, || crate::logic::map::occupancy(tile).unwrap());
            assert!(occupied.is_structure);
            assert_eq!(army_discovery(d, key), Some(0));
        } else {
            assert_eq!(army_discovery(d, key), Some(count + 1));
        }
        if index < 7 {
            assert_eq!(army_discovery(d, second), Some(0));
        } else {
            assert_eq!(army_discovery(d, second), Some(1));
        }
    }
    fund(d, home);
    assert!(execute_in_game(d, game_id, muster_command(home, category, 0, 0), tomorrow));
    let third = snforge_std::interact_with_state(
        d.games,
        || crate::logic::slot_rows::read(
            crate::troops::RealmSlotKey { game_id, structure_id: home.entity_id, slot: 0 },
        ),
    )
        .unwrap()
        .explorer_id;
    assert!(third != first.explorer_id && third != second.explorer_id);
    assert_eq!(army_discovery(d, first), None);
    assert_eq!(army_discovery(d, second), None);
    assert_eq!(army_discovery(d, crate::troops::ExplorerKey { game_id, explorer_id: third }), Some(0));
}

fn army_discovery(d: crate::tests::Deployment, key: crate::troops::ExplorerKey) -> Option<u8> {
    snforge_std::interact_with_state(d.games, || crate::logic::army_discovery::read(key))
}

#[test]
fn frontier_sites_persist_the_seeded_guard_and_initial_count() {
    let d = setup();
    let (game_id, home, _) = expedition_home(d);
    let context = crate::commands::ExecutionContext { timestamp: NOW, ..crate::tests::context(d.games, game_id) };
    start_cheat_caller_address(d.games, d.games);
    for depth_index in 0_u32..3 {
        for (discovery, category, offset) in array![
            (crate::discovery::Discovery::Camp, crate::taxonomy::CAMP_CATEGORY, 0_u32),
            (crate::discovery::Discovery::Rift, crate::taxonomy::RIFT_CATEGORY, 1),
            (crate::discovery::Discovery::Beasts, crate::taxonomy::BEASTS_CATEGORY, 3),
            (crate::discovery::Discovery::BeastBand, crate::taxonomy::BEASTS_CATEGORY, 4),
        ] {
            let coord = crate::troops::Coord {
                alt: false, x: 100 + offset, y: depth_index * SETTLEMENT_SPACING_STEPS + SETTLEMENT_SPACING_STEPS / 2,
            };
            let seed = 123 + Into::<u32, u256>::into(offset);
            let id = IStructureOperationsDispatcher { contract_address: d.games }
                .create_discovery(
                    game_id, home.entity_id, coord, discovery, seed, NOW, crate::commands::action_context(context),
                );
            let guard = IGuardsDispatcher { contract_address: d.games }
                .guard(GuardKey { game_id, structure_id: id, slot: 0 });
            let expected = snforge_std::interact_with_state(
                d.games,
                || crate::logic::expeditions::site_guard(
                    game_id,
                    coord,
                    category,
                    discovery == crate::discovery::Discovery::BeastBand,
                    seed,
                    context.rules.unbox(),
                    NOW,
                ),
            );
            assert_eq!(guard.troops, expected);
            if category == crate::taxonomy::BEASTS_CATEGORY {
                assert_eq!(
                    guard.troops.category,
                    if depth_index == crate::expeditions::VEIL.into() {
                        snforge_std::interact_with_state(
                            d.games, || crate::veil_boss::troop_of(crate::logic::veil_boss::kind_at(game_id, coord)),
                        )
                    } else if depth_index == crate::expeditions::HOLLOW.into() {
                        expected.category
                    } else if discovery == crate::discovery::Discovery::BeastBand {
                        crate::troops::TroopType::Archer
                    } else {
                        crate::troops::TroopType::Knight
                    },
                );
                assert_eq!(guard.troops.tier, crate::troops::TroopTier::T1);
            }
            let site = snforge_std::interact_with_state(
                d.games,
                || {
                    crate::logic::expeditions::expedition_site(ResourceKey { game_id, entity_id: id }).unwrap()
                },
            );
            assert_eq!(site.initial_guard_count, expected.count);
            let structure = IStructureOperationsDispatcher { contract_address: d.games }
                .structure(ResourceKey { game_id, entity_id: id })
                .unwrap();
            assert_eq!(structure.base.category, category);
            assert_eq!(structure.base.troop_max_explorer_count, 0);
        }
    }
}


#[test]
fn frontier_discovery_reads_home_knowledge_and_leaves_each_found_shrine_or_well_standing() {
    let d = setup();
    let (game_id, home, _) = expedition_home(d);
    let (key, _) = expedition_armies(d, home);
    let army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let center = crate::expeditions::region_center(army.coord, SETTLEMENT_SPACING_STEPS);
    let rules = crate::logic::expedition_rules::ring_rules(0, 2).discovery;
    let discovery = crate::discovery::IExpeditionRevealLibraryDispatcher {
        class_hash: super::declare_logic("ConstructionLogic"),
    };
    for (expected, lore) in array![
        (crate::discovery::Discovery::Shrine, crate::research::LORE_SHRINES),
        (crate::discovery::Discovery::Well, crate::research::LORE_WELLS),
    ] {
        let enabled = crate::expeditions::FrontierDiscoveryRules {
            shrine_bps: if lore == crate::research::LORE_SHRINES {
                rules.shrine_bps
            } else {
                0
            },
            well_bps: if lore == crate::research::LORE_WELLS {
                rules.well_bps
            } else {
                0
            },
            ..rules,
        };
        let mut chosen = None;
        for sample in 0_u64..10000 {
            let seed: u256 = sample.into();
            if crate::logic::discovery::frontier(enabled, 0, seed) == expected {
                chosen = Some(seed);
                break;
            }
        }
        let seed = chosen.expect('MISSING_SITE_ROOT');
        let direction = if lore == crate::research::LORE_SHRINES {
            0
        } else {
            1
        };
        let coord = crate::geometry::neighbor_at_distance(center, direction, 6);
        let tile = crate::geometry::tile_key(game_id, coord);
        let context = crate::commands::action_context(
            crate::commands::ExecutionContext {
                raw_root: 0, timestamp: NOW, ..crate::tests::context(d.games, game_id),
            },
        );
        start_cheat_caller_address(d.games, d.games);
        let locked = snforge_std::interact_with_state(
            d.games,
            || crate::discovery::IExpeditionRevealDispatcherTrait::reveal_expedition_tile(
                discovery, tile, key.explorer_id, seed, context,
            ),
        );
        assert!(locked != crate::discovery::Discovery::Shrine && locked != crate::discovery::Discovery::Well);
        snforge_std::interact_with_state(
            d.games,
            || {
                crate::logic::research::write(home, crate::research::LORE_RESEARCH, lore.into());
                crate::logic::army_discovery::write(key, 0);
            },
        );
        let tile = crate::geometry::tile_key(game_id, crate::geometry::neighbor_at_distance(center, direction, 7));
        let found = snforge_std::interact_with_state(
            d.games,
            || crate::discovery::IExpeditionRevealDispatcherTrait::reveal_expedition_tile(
                discovery, tile, key.explorer_id, seed, context,
            ),
        );
        assert_eq!(found, expected);
        stop_cheat_caller_address(d.games);
        let site = snforge_std::interact_with_state(d.games, || crate::logic::map::occupancy(tile)).unwrap();
        let standing = if lore == crate::research::LORE_SHRINES {
            crate::taxonomy::SHRINE_OCCUPIER
        } else {
            crate::taxonomy::WELL_OCCUPIER
        };
        assert_eq!(site.category, standing);
        assert!(!site.is_structure);
        snforge_std::interact_with_state(
            d.games, || crate::logic::research::write(home, crate::research::LORE_RESEARCH, 0),
        );
    }
}

#[test]
fn open_frontier_settlement_uses_only_each_players_home_and_entry() {
    let (d, game_id) = setup_open_frontier();
    let before = next_setup_entity(d, game_id);
    let views = ISettlementViewsDispatcher { contract_address: d.games };
    let progress = views.settlement_progress(game_id);
    let other = super::second_player(d);
    let command = Command::SettleSeason(
        crate::realms::SettleSeason { selected_realm: None, order: Some(aspect_order(1)) },
    );
    assert!(execute_in_game(d, game_id, command, NOW));
    assert!(execute_in_game(other, game_id, command, NOW));
    let first = snforge_std::interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, d.actor));
    let second = snforge_std::interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, other.actor));
    assert_ne!(first, second);
    assert_eq!(views.settlement_progress(game_id), progress);
    assert_eq!(next_setup_entity(d, game_id), before);
    snforge_std::interact_with_state(
        d.games,
        || {
            for actor in array![d.actor, other.actor] {
                let home = crate::entity_ids::home_for_actor(game_id, actor);
                let record = crate::logic::structures::record(ResourceKey { game_id, entity_id: home });
                assert_eq!(record.owner, actor);
                assert_eq!(
                    crate::state::read().realms.reverse_indices.read((game_id, record.metadata.realm_id.into())), 0,
                );
            }
        },
    );
}


#[test]
fn a_frontier_camp_clear_pays_once_without_lords_or_a_capture() {
    let (d, game_id, key) = setup_frontier_relics();
    let army = strong_frontier_army(d, game_id, key);
    let coord = crate::geometry::neighbor(army.coord, 0);
    let site_key = place_camp(d, ResourceKey { game_id, entity_id: army.owner }, coord, 123, NOW);
    let site = site_key.entity_id;
    let structures = IStructureOperationsDispatcher { contract_address: d.games };
    assert_eq!(structures.structure(site_key).unwrap().base.category, crate::taxonomy::CAMP_CATEGORY);
    // The card and the clear read the one row stored at discovery.
    let initial = snforge_std::interact_with_state(
        d.games, || crate::logic::expeditions::expedition_site(site_key).unwrap(),
    );
    assert_eq!(structures.structure(site_key).unwrap().base.category, crate::taxonomy::CAMP_CATEGORY);
    assert_ring_guard(d, coord, initial.initial_guard_count);
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let lords = ResourceSlot { game_id, entity_id: army.owner, resource_type: crate::resources::LORDS };
    let before = resources.resource_balance(lords);
    let mut spy = snforge_std::spy_events();
    let captured = execute_in_game(
        d,
        game_id,
        Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: site }),
        NOW + 1,
    );
    assert!(captured, "camp clear failed");
    assert_eq!(resources.resource_balance(lords), before);
    assert_site_removed(d, site_key);
    let receipt = snforge_std::interact_with_state(
        d.games, || crate::logic::expeditions::expedition_site(site_key).unwrap().clear.unwrap(),
    );
    assert_eq!(receipt.explorer_id, key.explorer_id);
    assert_eq!(receipt.home_id, army.owner);
    assert_eq!(receipt.reward.unwrap().resource_type, crate::resources::LABOR);
    let mut payouts = 0;
    for (_, event) in spy.get_events().emitted_by(d.games).events.span() {
        if *event.keys.at(0) == selector!("StoryEvent") {
            let mut keys = event.keys.span().slice(1, event.keys.len() - 1);
            let mut data = event.data.span();
            let story: crate::ownership::StoryEvent = starknet::Event::deserialize(ref keys, ref data).unwrap();
            if let crate::ownership::Story::StructureCapturedStory(_) = story.story {
                panic!("clear is not a capture");
            }
            if let crate::ownership::Story::SitePayout(payout) = story.story {
                payouts += 1;
                assert_eq!(payout.category, crate::taxonomy::CAMP_CATEGORY);
                assert_eq!(payout.reward, receipt.reward);
            }
        }
    }
    assert_eq!(payouts, 1);
}

#[test]
fn two_camps_at_the_same_depth_clear_without_closing_the_other_or_paying_lords() {
    let (d, game_id, key) = setup_frontier_relics();
    let army = strong_frontier_army(d, game_id, key);
    let first_coord = crate::geometry::neighbor(army.coord, 0);
    let second_coord = crate::geometry::neighbor(army.coord, 1);
    let home = ResourceKey { game_id, entity_id: army.owner };
    let first = place_camp(d, home, first_coord, 123, NOW);
    let second = place_camp(d, home, second_coord, 123, NOW);
    let before = snforge_std::interact_with_state(
        d.games, || crate::logic::resources::balance(home, crate::resources::LORDS),
    );
    let structures = IStructureOperationsDispatcher { contract_address: d.games };
    let mut timestamp = NOW + 1;
    for target in array![first, second] {
        assert!(
            execute_in_game(
                d,
                game_id,
                Command::BattleGuard(
                    crate::commands::Battle { attacker_id: key.explorer_id, defender_id: target.entity_id },
                ),
                timestamp,
            ),
        );
        let after = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
        timestamp = core::cmp::max(timestamp + 1, Into::<u32, u64>::into(after.troops.battle_cooldown_end) + 1);
        assert_site_removed(d, target);
        snforge_std::interact_with_state(
            d.games,
            || {
                let receipt = crate::logic::expeditions::expedition_site(target).unwrap().clear.unwrap();
                assert_eq!(receipt.home_id, home.entity_id);
                assert_eq!(receipt.explorer_id, key.explorer_id);
                assert_eq!(receipt.reward.unwrap().resource_type, crate::resources::LABOR);
                assert_eq!(crate::logic::resources::balance(home, crate::resources::LORDS), before);
                if target == first {
                    assert!(crate::logic::map::occupancy(crate::geometry::tile_key(game_id, second_coord)).is_some());
                }
            },
        );
        if target == first {
            assert!(structures.structure(second).is_some());
        }
    }
    snforge_std::interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::logic::expeditions::depth_at(game_id, first_coord),
                crate::logic::expeditions::depth_at(game_id, second_coord),
            );
        },
    );
}

fn starting_bar(troops: crate::troops::Troops) -> u64 {
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    core::cmp::min(
        rules.stamina_initial.into(), crate::progression::stamina_max(0, 0, troops.category, troops.tier, rules),
    )
}

fn is_open(d: super::Deployment, game_id: u32, coord: crate::troops::Coord) -> bool {
    snforge_std::interact_with_state(
        d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)),
    )
        .is_none()
}

fn fund(d: super::Deployment, home: ResourceKey) {
    super::resource_commands::fund_troops(
        d, home, crate::troops::troop_resource(held_troop(d, home), 0), RESOURCE_PRECISION,
    );
}
