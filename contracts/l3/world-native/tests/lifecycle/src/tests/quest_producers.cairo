use snforge_std::{interact_with_state, spy_events};
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::{
    day_start, discovery_root, explore_with_root, next_finds, stand_in_ring, strong_frontier_army,
};
use world_test_support::tests::resource_commands::{execute_in_game, fund_troops, grant};
use crate::commands::Command;
use crate::discovery::Discovery;
use crate::resources::ResourceKey;
use crate::troops::{ExplorerKey, RealmSlotKey};
use super::army_activity::{army, found, kill, muster, slot_army};
use super::banes::given_world_bane;
use super::deep_sites::applied;

fn setup(kind: u8) -> (Deployment, ExplorerKey) {
    setup_on(kind, 0)
}

fn setup_on(kind: u8, day: u64) -> (Deployment, ExplorerKey) {
    let mut seed = 1_u64;
    while crate::quests::daily_quest(seed.into(), day) != kind {
        seed += 1;
        assert!(seed < 1000, "missing quest seed");
    }
    let (d, game_id) = super::aspects::setup_aspects(seed.into());
    let home = found(d, game_id, 1);
    grant(
        d, ResourceKey { game_id, entity_id: home }, crate::resources::WHEAT, 10000 * crate::rules::RESOURCE_PRECISION,
    );
    let key = ExplorerKey { game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home, slot: 0 }) };
    (d, key)
}

fn apply(d: Deployment, game_id: u32, command: Command) {
    let mut events = spy_events();
    if !execute_in_game(d, game_id, command, FIXTURE_START) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
}

fn progress(d: Deployment, home: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::quests::read(home, 0).progress)
}

fn calm_until(d: Deployment, game_id: u32, last: u64) -> u64 {
    for day in 1..last + 1 {
        given_world_bane(d, game_id, day, 0);
    }
    day_start(d, game_id, last)
}

fn raise_castle(d: Deployment, home: ResourceKey, castle: u8) {
    let armies = crate::troops::armies_at_level(crate::balance::rules::TROOP_LIMIT_CONFIG, castle - 1);
    world_test_support::tests::play_fixture::raise_army_cap(d, home, armies);
}

fn quest(d: Deployment, home: ResourceKey, day: u64) -> crate::quests::QuestProgress {
    interact_with_state(d.games, || crate::logic::quests::read(home, day))
}

fn target(kind: u8, castle: u8) -> u128 {
    crate::logic::banes::target(kind, castle)
}

fn claims(d: Deployment, home: ResourceKey, day: u64, at: u64) -> bool {
    execute_in_game(
        d, home.game_id, Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day }), at,
    )
}

fn build(d: Deployment, home: ResourceKey, at: u64) {
    grant(d, home, crate::resources::LABOR, 10000 * crate::rules::RESOURCE_PRECISION);
    applied(d, home.game_id, world_test_support::tests::building_commands::create(home, crate::research::BARRACKS), at);
}

fn redeploy(d: Deployment, home: ResourceKey, slot: u8, at: u64) -> ExplorerKey {
    let key = RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot };
    applied(
        d,
        home.game_id,
        Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(slot_army(d, key))),
        at,
    );
    deploy(d, home, slot, at)
}

fn deploy(d: Deployment, home: ResourceKey, slot: u8, at: u64) -> ExplorerKey {
    let knights = crate::troops::troop_resource(crate::troops::TroopType::Knight, 0);
    fund_troops(d, home, knights, crate::rules::RESOURCE_PRECISION);
    applied(d, home.game_id, muster(home.entity_id, slot, slot, 1), at);
    ExplorerKey {
        game_id: home.game_id,
        explorer_id: slot_army(d, RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot }),
    }
}

fn open_empty_tile(d: Deployment, key: ExplorerKey, at: u64) {
    let root = discovery_root(key.game_id, next_finds(d, key), 100, 0, Discovery::None);
    let mut events = spy_events();
    if !explore_with_root(d, key.game_id, key.explorer_id, root, at) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
}

fn home(d: Deployment, key: ExplorerKey) -> ResourceKey {
    ResourceKey { game_id: key.game_id, entity_id: army(d, key).owner }
}

fn discover(d: Deployment, key: ExplorerKey, expected: Discovery, at: u64) -> ResourceKey {
    let destination = crate::geometry::neighbor(army(d, key).coord, 0);
    let root = discovery_root(key.game_id, next_finds(d, key), 100, 0, expected);
    let mut events = spy_events();
    if !explore_with_root(d, key.game_id, key.explorer_id, root, at) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
    let occupied = interact_with_state(
        d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(key.game_id, destination)).unwrap(),
    );
    ResourceKey { game_id: key.game_id, entity_id: occupied.entity_id }
}

#[test]
fn map_counts_new_tiles_and_neither_refused_nor_repeated_moves() {
    let (d, key) = setup(crate::quests::MAP);
    let home = home(d, key);
    assert_eq!(progress(d, home), 0);
    assert!(
        !execute_in_game(
            d,
            key.game_id,
            Command::Explore(crate::commands::Explore { explorer_id: key.explorer_id, direction: 6 }),
            FIXTURE_START,
        ),
    );
    assert_eq!(progress(d, home), 0);
    let root = discovery_root(key.game_id, next_finds(d, key), 100, 0, Discovery::None);
    assert!(explore_with_root(d, key.game_id, key.explorer_id, root, FIXTURE_START));
    assert_eq!(progress(d, home), 1);
    apply(d, key.game_id, Command::Explore(crate::commands::Explore { explorer_id: key.explorer_id, direction: 3 }));
    assert_eq!(progress(d, home), 1);
}

#[test]
fn a_real_clear_completes_the_daily_hunt_and_two_claims_pay_once() {
    let (d, key) = setup(crate::quests::HUNT);
    let home = home(d, key);
    let claim = Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 });
    assert!(!execute_in_game(d, key.game_id, claim, FIXTURE_START));
    world_test_support::tests::registrar::strong_frontier_army(d, key.game_id, key);
    let site = discover(d, key, Discovery::Beasts, FIXTURE_START);
    apply(
        d,
        key.game_id,
        Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: site.entity_id }),
    );
    let hunts = interact_with_state(d.games, || crate::logic::banes::target(crate::quests::HUNT, 1));
    let (labor, essence) = crate::quests::reward(
        crate::balance::quests::LABOR_AMOUNT, crate::balance::quests::ESSENCE_AMOUNT, 100, 1,
    );
    let essence = essence * crate::rules::RESOURCE_PRECISION;
    world_test_support::tests::frontier_economy::drain(d, home, crate::resources::LABOR, FIXTURE_START);
    let labor = interact_with_state(
        d.games,
        || core::cmp::min(
            labor * crate::rules::RESOURCE_PRECISION,
            crate::logic::stores::store_limit(home, crate::resources::LABOR).unwrap(),
        ),
    );
    let (labor_before, essence_before) = interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::logic::quests::read(home, 0),
                crate::quests::QuestProgress { progress: hunts, completed_level: 1 },
            );
            (
                crate::logic::resources::balance(home, crate::resources::LABOR),
                crate::logic::resources::balance(home, crate::resources::ESSENCE),
            )
        },
    );
    for _ in 0_u8..2 {
        assert!(execute_in_game(d, key.game_id, claim, FIXTURE_START));
        interact_with_state(
            d.games,
            || {
                assert_eq!(crate::logic::resources::balance(home, crate::resources::LABOR), labor_before + labor);
                assert_eq!(crate::logic::resources::balance(home, crate::resources::ESSENCE), essence_before + essence);
                assert_eq!(
                    crate::state::read().entry.home_labor_grants.read((key.game_id, home.entity_id, 0)),
                    Some((d.actor, labor, essence)),
                );
            },
        );
    }
}

#[test]
fn every_kind_of_site_guard_counts_once_and_only_when_beaten() {
    for site in array![Discovery::Beasts, Discovery::Camp, Discovery::Rift] {
        let (d, key) = setup(crate::quests::HUNT);
        let home = home(d, key);
        raise_castle(d, home, 4);
        if site == Discovery::Rift {
            stand_in_ring(d, key, 0, 2);
        }
        let site = discover(d, key, site, FIXTURE_START);
        assert_eq!(progress(d, home), 0);
        strong_frontier_army(d, key.game_id, key);
        let clear = Command::BattleGuard(
            crate::commands::Battle { attacker_id: key.explorer_id, defender_id: site.entity_id },
        );
        apply(d, key.game_id, clear);
        assert_eq!(progress(d, home), 1);
        let _ = execute_in_game(d, key.game_id, clear, FIXTURE_START);
        assert_eq!(progress(d, home), 1);
    }
}

fn act(d: Deployment, key: ExplorerKey, home: ResourceKey, site: ResourceKey, kind: u8, at: u64) {
    let place = RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot: 1 };
    if kind == crate::quests::DEPLOY {
        redeploy(d, home, 1, at);
    } else if kind == crate::quests::MAP {
        open_empty_tile(d, ExplorerKey { game_id: home.game_id, explorer_id: slot_army(d, place) }, at);
    } else if kind == crate::quests::HUNT {
        applied(d, home.game_id, super::deep_sites::fight(key, site), at);
    } else {
        build(d, home, at);
    }
}

fn one_step_rest() -> u64 {
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let cost: u64 = stamina.stamina_explore_stamina_cost.into();
    let ticks = cost / stamina.stamina_gain_per_tick.into() + 1;
    ticks * crate::balance::rules::TICK_CONFIG.armies_tick_in_seconds
}

fn assert_only_its_own_action_fills(kind: u8) {
    for castle in 1_u8..5 {
        let (d, yesterday) = setup_on(kind, 1);
        let home = home(d, yesterday);
        raise_castle(d, home, castle);
        let today = calm_until(d, home.game_id, 1);
        let key = deploy(d, home, 0, today);
        deploy(d, home, 1, today);
        strong_frontier_army(d, home.game_id, key);
        let site = discover(d, key, Discovery::Beasts, today);
        let last = target(kind, castle) - 1;
        interact_with_state(
            d.games, || {
                crate::state::write().quests.progress.write((home.game_id, home.entity_id, 1), (last, 0));
            },
        );
        let mut now = today;
        for other in 0..crate::quests::QUEST_COUNT {
            if other != kind {
                now += one_step_rest();
                act(d, key, home, site, other, now);
                assert_eq!(quest(d, home, 1), crate::quests::QuestProgress { progress: last, completed_level: 0 });
                assert!(!claims(d, home, 1, now));
            }
        }
        now += one_step_rest();
        act(d, key, home, site, kind, now);
        assert!(claims(d, home, 1, now));
        assert_eq!(
            quest(d, home, 1), crate::quests::QuestProgress { progress: target(kind, castle), completed_level: castle },
        );
    }
}

#[test]
fn only_a_deployment_fills_deploy_at_every_castle() {
    assert_only_its_own_action_fills(crate::quests::DEPLOY);
}

#[test]
fn only_a_new_tile_fills_map_at_every_castle() {
    assert_only_its_own_action_fills(crate::quests::MAP);
}

#[test]
fn only_a_beaten_guard_fills_hunt_at_every_castle() {
    assert_only_its_own_action_fills(crate::quests::HUNT);
}

#[test]
fn only_a_purchase_fills_upgrade_at_every_castle() {
    assert_only_its_own_action_fills(crate::quests::UPGRADE);
}

#[test]
fn a_realm_full_of_armies_yesterday_deploys_today_and_a_fallen_army_still_counts() {
    let (d, key) = setup_on(crate::quests::DEPLOY, 1);
    let home = home(d, key);
    raise_castle(d, home, 2);
    deploy(d, home, 2, FIXTURE_START);
    assert!(!execute_in_game(d, home.game_id, muster(home.entity_id, 3, 3, 1), FIXTURE_START));
    let today = calm_until(d, home.game_id, 1);
    assert_eq!(quest(d, home, 1).progress, 0);
    let fresh = deploy(d, home, 0, today);
    assert_eq!(quest(d, home, 1).progress, 1);
    let knights = crate::troops::troop_resource(crate::troops::TroopType::Knight, 0);
    fund_troops(d, home, knights, crate::rules::RESOURCE_PRECISION);
    applied(d, home.game_id, world_test_support::tests::frontier_economy::reinforce(fresh.explorer_id, 1), today);
    assert_eq!(quest(d, home, 1).progress, 1);
    kill(d, home.game_id, fresh);
    assert_eq!(quest(d, home, 1).progress, 1);
    deploy(d, home, 0, today);
    assert_eq!(quest(d, home, 1), crate::quests::QuestProgress { progress: 2, completed_level: 2 });
}

#[test]
fn a_purchase_of_today_or_the_three_days_before_is_paid_once() {
    for age in array![0_u64, 1, crate::quests::UPGRADE_DAYS_BEFORE.into()] {
        let (d, key) = setup_on(crate::quests::UPGRADE, 4);
        let home = home(d, key);
        let today = calm_until(d, home.game_id, 4);
        let bought = day_start(d, home.game_id, 4 - age);
        if age == 1 {
            grant(d, home, crate::resources::ESSENCE, 100000 * crate::rules::RESOURCE_PRECISION);
            applied(
                d,
                home.game_id,
                world_test_support::tests::building_commands::research(home, crate::research::LORE_RESEARCH),
                bought,
            );
        } else {
            build(d, home, bought);
        }
        assert_eq!(interact_with_state(d.games, || crate::logic::quests::upgrade_day(home)), Some(4 - age));
        world_test_support::tests::frontier_economy::drain(d, home, crate::resources::LABOR, today);
        assert!(claims(d, home, 4, today));
        assert_eq!(quest(d, home, 4), crate::quests::QuestProgress { progress: 1, completed_level: 1 });
        let labor = labor_held(d, home);
        assert!(labor > 0);
        assert!(claims(d, home, 4, today));
        assert_eq!(labor_held(d, home), labor);
    }
}

#[test]
fn a_doctrine_level_fills_upgrade_as_any_research_does() {
    let (d, key) = setup_on(crate::quests::UPGRADE, 1);
    let home = home(d, key);
    raise_castle(d, home, 3);
    let today = calm_until(d, home.game_id, 1);
    grant(d, home, crate::resources::ESSENCE, 100000 * crate::rules::RESOURCE_PRECISION);
    assert_eq!(interact_with_state(d.games, || crate::logic::quests::upgrade_day(home)), None);
    assert!(!claims(d, home, 1, today));
    applied(
        d,
        home.game_id,
        world_test_support::tests::building_commands::doctrine(home, crate::research::DOCTRINE_ARCHERS),
        today,
    );
    assert_eq!(interact_with_state(d.games, || crate::logic::quests::upgrade_day(home)), Some(1));
    assert!(claims(d, home, 1, today));
    assert_eq!(quest(d, home, 1), crate::quests::QuestProgress { progress: 1, completed_level: 3 });
}

fn labor_held(d: Deployment, home: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::resources::balance(home, crate::resources::LABOR))
}

#[test]
fn a_purchase_four_days_old_a_removal_and_a_castle_leave_upgrade_unfinished() {
    let (d, key) = setup_on(crate::quests::UPGRADE, 4);
    let home = home(d, key);
    let today = calm_until(d, home.game_id, 4);
    build(d, home, FIXTURE_START);
    world_test_support::tests::building_commands::build_labor_stores(d, home, FIXTURE_START);
    assert!(!claims(d, home, 4, today));
    applied(
        d, home.game_id, Command::DestroyBuilding(world_test_support::tests::building_commands::change(home)), today,
    );
    assert!(!claims(d, home, 4, today));
    for cost in interact_with_state(d.games, || crate::logic::upgrades::recipe(1).costs) {
        grant(d, home, *cost.resource_type, *cost.amount);
    }
    applied(d, home.game_id, Command::LevelUp(home.entity_id), today);
    assert!(!claims(d, home, 4, today));
    build(d, home, today);
    assert!(claims(d, home, 4, today));
    assert_eq!(quest(d, home, 4), crate::quests::QuestProgress { progress: 1, completed_level: 2 });
}

#[test]
fn a_bane_day_keeps_its_own_quest_from_a_purchase_and_still_notes_the_purchase() {
    let (d, key) = setup_on(crate::quests::UPGRADE, 1);
    let home = home(d, key);
    given_world_bane(d, home.game_id, 1, crate::banes::MIST_TIDE);
    let today = day_start(d, home.game_id, 1);
    build(d, home, today);
    assert_eq!(interact_with_state(d.games, || crate::logic::banes::quest_kind(home, 1)), crate::quests::LIGHTS);
    assert_eq!(quest(d, home, 1), crate::quests::QuestProgress { progress: 0, completed_level: 0 });
    assert_eq!(interact_with_state(d.games, || crate::logic::quests::upgrade_day(home)), Some(1));
    assert!(!claims(d, home, 1, today));
}


#[test]
fn a_veil_boss_beaten_counts_one_for_the_hunt() {
    beaten_boss_counts_one(false);
}

#[test]
fn a_veil_boss_that_falls_with_the_last_army_counts_one_for_the_hunt() {
    beaten_boss_counts_one(true);
}

fn beaten_boss_counts_one(both_fall: bool) {
    let (d, key) = setup(crate::quests::HUNT);
    let home = home(d, key);
    stand_in_ring(d, key, 1, 3);
    let mut standing = army(d, key);
    let center = crate::expeditions::region_center(
        standing.coord, crate::balance::settlement::SETTLEMENT_SPACING_STEPS,
    );
    standing.coord = crate::geometry::neighbor(center, 0);
    world_test_support::tests::resource_commands::set_explorer_fixture(d.games, key, standing);
    let site = world_test_support::tests::registrar::raise_guardian(d, home, center, FIXTURE_START);
    world_test_support::tests::registrar::strong_frontier_army(d, key.game_id, key);
    if both_fall {
        super::veil_boss::wound_the_boss_beside_a_twin(d, key, home, center, FIXTURE_START);
        super::ambush::swell(d, key, standing.troops.category, super::veil_boss::SMALL_ARMY);
    }
    assert_eq!(progress(d, home), 0);
    apply(
        d,
        key.game_id,
        Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: site }),
    );
    assert_eq!(progress(d, home), 1);
    let fallen = interact_with_state(d.games, || crate::logic::troops::explorer(key)).is_none();
    assert_eq!(fallen, both_fall);
}
