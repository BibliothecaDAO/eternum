pub use world_test_support::tests::progression::*;
use super::play_fixture::FIXTURE_START;

fn stamina_step() -> u64 {
    crate::rules::RESEARCH_STEP_STAMINA.into()
}

#[test]
fn each_stamina_level_adds_its_step_to_the_bar_with_no_last_level() {
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let base: u64 = rules.stamina_knight_max.into();
    for level in array![0_u16, 1, 2, 6, 20, 100] {
        assert_eq!(
            crate::progression::stamina_max(
                level, 0, crate::troops::TroopType::Knight, crate::troops::TroopTier::T1, rules,
            ),
            base + level.into() * stamina_step(),
        );
    }
}

#[test]
fn each_troop_level_raises_the_bar_by_the_games_tier_rule() {
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let tiers = crate::balance::troops::STAMINA_TIERS;
    for kind in array![
        crate::troops::TroopType::Knight, crate::troops::TroopType::Paladin, crate::troops::TroopType::Archer,
    ] {
        let first = crate::progression::stamina_max(0, 0, kind, crate::troops::TroopTier::T1, rules);
        assert_eq!(
            crate::progression::stamina_max(0, 0, kind, crate::troops::TroopTier::T2, rules),
            first + tiers.t2_max_bonus.into(),
        );
        assert_eq!(
            crate::progression::stamina_max(0, 0, kind, crate::troops::TroopTier::T3, rules),
            first + tiers.t3_max_bonus.into(),
        );
    }
}

#[test]
fn added_stamina_stops_at_the_armys_own_maximum() {
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let base: u64 = rules.stamina_knight_max.into();
    let maximum = crate::progression::stamina_max(
        3, 0, crate::troops::TroopType::Knight, crate::troops::TroopTier::T1, rules,
    );
    assert_eq!(maximum, base + 3 * stamina_step());
    let mut boosts: crate::troops::TroopBoosts = Default::default();
    let mut bar = crate::troops::Stamina { amount: base - 10, settled_at: 5, remainder: 0 };
    bar.add(ref boosts, maximum, rules, 25, 120, 5);
    assert_eq!(bar.amount, base + 15);
    bar.add(ref boosts, maximum, rules, 100, 120, 5);
    assert_eq!(bar.amount, maximum);
}

#[test]
fn an_armys_own_maximum_reads_its_stamina_level_and_a_troops_without_progress() {
    let d = super::registrar::setup();
    let (game_id, home, _) = super::registrar::expedition_home(d);
    let (key, _) = super::registrar::expedition_armies(d, home);
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    write_stamina_level(d, key, 3);
    let (troops, own, other) = snforge_std::interact_with_state(
        d.games,
        || {
            let troops = crate::logic::troops::explorer(key).unwrap().troops;
            let other = crate::troops::ExplorerKey { game_id, explorer_id: 9999 };
            (
                troops,
                crate::logic::progression::stamina_max(key, troops.category, troops.tier, rules),
                crate::logic::progression::stamina_max(other, troops.category, troops.tier, rules),
            )
        },
    );
    assert_eq!(
        own,
        crate::stamina::StaminaImpl::max(troops.category, crate::troops::TroopTier::T1, rules) + 3 * stamina_step(),
    );
    assert_eq!(other, crate::stamina::StaminaImpl::max(troops.category, troops.tier, rules));
}

#[test]
fn stamina_research_reaches_only_armies_deployed_after_it_and_raises_their_maximum_over_the_slots_bar() {
    let d = super::registrar::setup();
    let (game_id, home, category) = super::registrar::expedition_home(d);
    snforge_std::start_cheat_caller_address(d.games, d.games);
    crate::resources::IResourceOperationsDispatcher { contract_address: d.games }
        .grant_resource(
            home,
            26,
            1000 * crate::rules::RESOURCE_PRECISION,
            FIXTURE_START + 1,
            crate::commands::resource_context(
                crate::commands::ExecutionContext {
                    timestamp: FIXTURE_START + 1, ..crate::tests::context(d.games, game_id),
                },
            ),
        );
    snforge_std::stop_cheat_caller_address(d.games);
    let untrained = deploy(d, home, category, 2, FIXTURE_START + 1);
    assert_eq!(read_progress(d, untrained), Default::default());
    assert_eq!(stamina_level(d, untrained), 0);

    super::building_commands::set_research_level(d, home, crate::research::STAMINA_RESEARCH, 1);
    assert_eq!(stamina_level(d, untrained), 0);
    let trained = deploy(d, home, category, 2, super::registrar::day_start(d, game_id, 1) + 1);
    assert_eq!(read_progress(d, trained), Default::default());
    assert_eq!(stamina_level(d, trained), 1);
    assert!(snforge_std::interact_with_state(d.games, || crate::logic::progression::read(untrained)).is_none());
    assert_eq!(stamina_level(d, untrained), 0);
    let troops = super::state::GameState { contract_address: d.games }.resolved_explorer(trained).unwrap().troops;
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let untrained_max = crate::progression::stamina_max(0, 0, troops.category, troops.tier, rules);
    let trained_max = snforge_std::interact_with_state(
        d.games, || crate::logic::progression::stamina_max(trained, troops.category, troops.tier, rules),
    );
    assert_eq!(trained_max, untrained_max + stamina_step());
    assert_eq!(troops.stamina.inline().amount, untrained_max);
}

#[test]
fn a_scout_reveals_for_ten_stamina() {
    let discovery = world_test_support::tests::frontier_discovery::rules();
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    let mut army = super::state::GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    army.troops.category = crate::troops::TroopType::Paladin;
    super::resource_commands::set_explorer_fixture(d.games, key, army);
    place_army_at_depth(d, key, 0);
    set_bar(d, key, 10, FIXTURE_START + 10);
    let target = exploration_destination(d, key);
    let root = super::registrar::discovery_root(
        game_id,
        discovery,
        100,
        0,
        Some(world_test_support::tests::registrar::any_relic()),
        crate::discovery::Discovery::Camp,
    );
    explore(d, key, root, FIXTURE_START + 10);
    assert_eq!(bar(d, key, game_id), 0);
    let map = crate::map::IMapLogicDispatcher { contract_address: d.games };
    assert!(map.tile(crate::geometry::tile_key(game_id, target)).is_some());
}

#[test]
fn an_oath_slot_level_reaches_every_army_deployed_after_it_and_none_already_out() {
    let (d, game_id, home) = empire_home();
    let old = deploy(d, home, 0, 2, FIXTURE_START + 1);
    assert_eq!(read_progress(d, old).oath_slots, crate::research::OATH_SLOTS_FIRST);
    learn(d, home, crate::research::OATH_SLOTS_RESEARCH);
    assert_eq!(read_progress(d, old).oath_slots, crate::research::OATH_SLOTS_FIRST);
    let next_day = super::registrar::day_start(d, game_id, 1) + 1;
    for (category, slot) in array![(0_u8, 2_u8), (1, 3), (2, 4)] {
        let army = deploy(d, home, category, slot, next_day);
        assert_eq!(read_progress(d, army).oath_slots, crate::research::OATH_SLOTS_FIRST + 1);
    }
}

#[test]
fn six_stamina_levels_raise_a_later_armys_bar_by_six_steps() {
    let (d, game_id, home) = empire_home();
    for _ in 0_u8..6 {
        learn(d, home, crate::research::STAMINA_RESEARCH);
    }
    let army = deploy(d, home, 0, 2, super::registrar::day_start(d, game_id, 1) + 1);
    assert_eq!(stamina_level(d, army), 6);
    let troops = super::state::GameState { contract_address: d.games }.resolved_explorer(army).unwrap().troops;
    let rules = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let maximum = snforge_std::interact_with_state(
        d.games, || crate::logic::progression::stamina_max(army, troops.category, troops.tier, rules),
    );
    assert_eq!(maximum, crate::stamina::StaminaImpl::max(troops.category, troops.tier, rules) + 6 * stamina_step());
}

fn empire_home() -> (super::Deployment, u32, crate::resources::ResourceKey) {
    let d = super::registrar::setup();
    let (game_id, home, _) = super::registrar::expedition_home(d);
    snforge_std::interact_with_state(
        d.games,
        || {
            for _ in 0..crate::balance::structures::REALM_UPGRADE_MAX {
                let base = crate::logic::structures::structure(home).unwrap().base;
                crate::logic::structures::StructureState::upgrade(
                    home, base, crate::balance::rules::TROOP_LIMIT_CONFIG,
                );
            }
        },
    );
    for resource in array![1_u8, 35, crate::resources::LABOR, crate::resources::ESSENCE] {
        super::resource_commands::grant(d, home, resource, 1000000 * crate::rules::RESOURCE_PRECISION);
    }
    for troop in crate::resources::TROOP_STORE_KINDS.span() {
        super::resource_commands::grant(d, home, *troop, 100 * crate::rules::RESOURCE_PRECISION);
    }
    (d, game_id, home)
}

fn learn(d: super::Deployment, home: crate::resources::ResourceKey, row: u8) {
    assert!(
        super::resource_commands::execute_in_game(
            d, home.game_id, super::building_commands::research(home, row), FIXTURE_START + 1,
        ),
    );
}
