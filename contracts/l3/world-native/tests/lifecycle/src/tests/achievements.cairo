use snforge_std::{interact_with_state, spy_events};
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::building_commands::{change, create, doctrine, level_up, research, set_research_level};
use world_test_support::tests::play_fixture::{FIXTURE_START, raise_army_cap};
use world_test_support::tests::registrar::{
    carry_relic, day_start, raise_veil_boss, stand_in_ring, strong_frontier_army, use_site,
};
use world_test_support::tests::resource_commands::{execute_in_game, grant, set_explorer_fixture};
use crate::achievements::{
    ALTAR_GUARD, ARCHIVIST, AchievementKey, BREAKER, BUILDER, CHAMPION, CONQUEROR, CROWN, EXPLORER, FIGHTER, GARDENER, MINER,
    OATHKEEPER, RELIC_MASTER, Renown, SCHOLAR, SEEKER, SLAYER, WARLORD, WELL_FINDER,
};
use crate::balance::glory::{ACHIEVEMENT_STEPS, GLORY_BY_STEPS, QUEST_RENOWN_PERCENT, RENOWN_QUEST_LIMIT};
use crate::commands::Command;
use crate::discovery::Discovery;
use crate::logic::achievements as recorder;
use crate::research::{BARRACKS, FARM, GARDEN, MEADOW, POND, WORKSHOP};
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlotKey};
use super::army_activity::{army, found, player, slot_army};
use super::deep_sites::{applied, deployed, fight, seize, site};
use super::the_dark::{explore, out, stand};

const DAY_SEEDS: felt252 = 5;

fn realm() -> (Deployment, ResourceKey, ExplorerKey) {
    let (d, game_id) = super::aspects::setup_aspects(DAY_SEEDS);
    let home = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    (d, home, first_army(d, home))
}

fn first_army(d: Deployment, home: ResourceKey) -> ExplorerKey {
    let place = RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot: 0 };
    ExplorerKey { game_id: home.game_id, explorer_id: slot_army(d, place) }
}

fn raise_castle(d: Deployment, home: ResourceKey, castle: u8) {
    raise_army_cap(d, home, crate::troops::armies_at_level(crate::balance::rules::TROOP_LIMIT_CONFIG, castle - 1));
}

fn target(achievement: u8, step: u32) -> u128 {
    *ACHIEVEMENT_STEPS.span().at((achievement - 1).into() * GLORY_BY_STEPS.span().len() + step - 1)
}

fn step_glory(step: u32) -> u128 {
    Into::<u32, u128>::into(*GLORY_BY_STEPS.span().at(step - 1)) * RESOURCE_PRECISION
}

fn whole(amount: u128) -> u128 {
    amount * RESOURCE_PRECISION
}

fn glory(d: Deployment, home: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::race::member(home).glory)
}

fn eternal(d: Deployment, home: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::glory::lifetime(crate::logic::structures::owner(home)))
}

fn renown(d: Deployment, home: ResourceKey) -> Renown {
    interact_with_state(d.games, || crate::logic::glory::renown(home))
}

fn counts(d: Deployment, home: ResourceKey) -> Span<u128> {
    interact_with_state(
        d.games,
        || {
            let mut counts = array![];
            for achievement in CROWN..=WARLORD {
                counts
                    .append(
                        recorder::count(
                            AchievementKey { game_id: home.game_id, entity_id: home.entity_id, achievement },
                        ),
                    );
            }
            counts.span()
        },
    )
}

fn assert_only(d: Deployment, home: ResourceKey, expected: Span<(u8, u128)>) {
    assert_gained(d, home, [0_u128; 22].span(), expected);
}

fn assert_gained(d: Deployment, home: ResourceKey, before: Span<u128>, expected: Span<(u8, u128)>) {
    let counts = counts(d, home);
    for achievement in CROWN..=WARLORD {
        let mut count = 0;
        for (filled, value) in expected {
            if *filled == achievement {
                count = *value;
            }
        }
        let place = (achievement - 1).into();
        let read = *counts.at(place) - *before.at(place);
        assert!(read == count, "achievement {} counts {} in place of {}", achievement, read, count);
    }
}

fn record(d: Deployment, home: ResourceKey, achievement: u8, amount: u128) {
    interact_with_state(d.games, || recorder::record(home, achievement, amount));
}

fn finish_quest(d: Deployment, home: ResourceKey, day: u64) {
    let now = day_start(d, home.game_id, day);
    wait(d, home, now);
    interact_with_state(
        d.games,
        || {
            let kind = crate::logic::banes::quest_kind(home, day);
            let castle = crate::logic::structures::record(home).base.level + 1;
            let amount = crate::logic::banes::target(kind, castle);
            crate::logic::quest_progress::record(home, kind, amount, now);
        },
    );
    let claim = Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day });
    applied(d, home.game_id, claim, now);
}

fn finish_quests(d: Deployment, home: ResourceKey, first: u64, count: u64) {
    for day in first..first + count {
        finish_quest(d, home, day);
    }
}

fn level_up_to_city(d: Deployment, home: ResourceKey, day: u64) {
    let now = day_start(d, home.game_id, day);
    for cost in crate::logic::upgrades::recipe(1).costs {
        grant(d, home, *cost.resource_type, *cost.amount);
    }
    applied(d, home.game_id, Command::LevelUp(home.entity_id), now);
}

fn first_step_with(quests: u128) -> u128 {
    step_glory(1) + step_glory(1) * quests * QUEST_RENOWN_PERCENT.into() / 100
}

#[test]
fn ten_quests_and_then_a_city_pay_110_and_the_eleventh_quest_adds_one() {
    let (d, home, _) = realm();
    finish_quests(d, home, 0, 10);
    assert_eq!(glory(d, home), 0);
    assert_eq!(renown(d, home), Renown { earned: 0, quests: 10 });
    level_up_to_city(d, home, 9);
    assert_eq!(glory(d, home), whole(110));
    assert_eq!(glory(d, home), first_step_with(10));
    finish_quest(d, home, 10);
    assert_eq!(glory(d, home), whole(111));
    assert_eq!(eternal(d, home), whole(111));
    assert_eq!(renown(d, home), Renown { earned: step_glory(1), quests: 11 });
}

#[test]
fn a_city_before_or_between_the_same_quests_ends_at_the_same_glory() {
    for before in array![0_u64, 4] {
        let (d, home, _) = realm();
        finish_quests(d, home, 0, before);
        level_up_to_city(d, home, before);
        assert_eq!(glory(d, home), first_step_with(before.into()));
        finish_quests(d, home, before, 11 - before);
        assert_eq!(glory(d, home), whole(111));
        assert_eq!(eternal(d, home), whole(111));
    }
}

#[test]
fn a_claimed_quest_counts_once() {
    let (d, home, _) = realm();
    finish_quest(d, home, 0);
    finish_quest(d, home, 0);
    assert_eq!(renown(d, home), Renown { earned: 0, quests: 1 });
}

#[test]
fn the_51st_quest_adds_no_glory() {
    let (d, home, _) = realm();
    record(d, home, OATHKEEPER, target(OATHKEEPER, 1));
    interact_with_state(d.games, || {
        for _ in 0..RENOWN_QUEST_LIMIT {
            recorder::quest_done(home);
        }
    });
    assert_eq!(RENOWN_QUEST_LIMIT, 50);
    assert_eq!(glory(d, home), whole(150));
    interact_with_state(d.games, || recorder::quest_done(home));
    assert_eq!(glory(d, home), whole(150));
    assert_eq!(eternal(d, home), whole(150));
    assert_eq!(renown(d, home).quests, 51);
}

#[test]
fn a_count_past_two_steps_pays_both_and_after_the_last_step_nothing_pays() {
    let (d, home, _) = realm();
    record(d, home, MINER, target(MINER, 2));
    assert_eq!(glory(d, home), step_glory(1) + step_glory(2));
    record(d, home, MINER, 1);
    assert_eq!(glory(d, home), step_glory(1) + step_glory(2));
    record(d, home, MINER, target(MINER, 5));
    let all = whole(1500);
    assert_eq!(glory(d, home), all);
    record(d, home, MINER, 10 * target(MINER, 5));
    assert_eq!(glory(d, home), all);
    assert_eq!(eternal(d, home), all);
}

#[test]
fn a_crown_has_three_steps_and_pays_600() {
    let (d, home, _) = realm();
    for castle in 1_u128..4 {
        interact_with_state(d.games, || recorder::record_best(home, CROWN, castle));
    }
    assert_eq!(glory(d, home), whole(600));
    interact_with_state(d.games, || recorder::record_best(home, CROWN, 2));
    assert_only(d, home, array![(CROWN, 3)].span());
}

#[test]
fn a_level_up_fills_crown_with_the_castle_reached() {
    let (d, home, _) = realm();
    level_up_to_city(d, home, 0);
    assert_only(d, home, array![(CROWN, 1)].span());
    assert_eq!(glory(d, home), step_glory(1));
    level_up(d, home, FIXTURE_START);
    assert_eq!(*counts(d, home).at((CROWN - 1).into()), 2);
}

fn place(d: Deployment, home: ResourceKey, category: u8, path: Span<u8>) {
    grant(d, home, crate::resources::LABOR, whole(80000));
    let command = crate::buildings::CreateBuilding {
        structure_id: home.entity_id, directions: path, category, use_simple: true,
    };
    applied(d, home.game_id, Command::CreateBuilding(command), FIXTURE_START);
}

fn remove(d: Deployment, home: ResourceKey, direction: u8) {
    applied(d, home.game_id, world_test_support::tests::frontier_economy::demolish(home, direction), FIXTURE_START);
}

#[test]
fn five_buildings_pay_builder_once_through_removals_and_rebuilds() {
    let (d, home, _) = realm();
    raise_castle(d, home, 4);
    assert_eq!(target(BUILDER, 1), 5);
    for (direction, category) in array![(0_u8, BARRACKS), (1, FARM), (2, WORKSHOP), (3, BARRACKS)] {
        place(d, home, category, array![direction].span());
    }
    assert_only(d, home, array![(BUILDER, 4)].span());
    assert_eq!(glory(d, home), 0);
    place(d, home, FARM, array![4].span());
    assert_eq!(glory(d, home), step_glory(1));
    remove(d, home, 0);
    remove(d, home, 1);
    place(d, home, BARRACKS, array![0].span());
    place(d, home, FARM, array![1].span());
    assert_only(d, home, array![(BUILDER, 5)].span());
    assert_eq!(glory(d, home), step_glory(1));
    assert_eq!(eternal(d, home), step_glory(1));
}

#[test]
fn a_farm_touched_by_three_kinds_of_place_fills_gardener_whichever_comes_last() {
    for place_last in array![false, true] {
        let (d, home, _) = realm();
        raise_castle(d, home, 4);
        if place_last {
            place(d, home, FARM, array![0].span());
        }
        place(d, home, POND, array![1].span());
        place(d, home, GARDEN, array![5].span());
        assert_eq!(*counts(d, home).at((GARDENER - 1).into()), 0);
        place(d, home, MEADOW, array![0, 0].span());
        if !place_last {
            assert_eq!(*counts(d, home).at((GARDENER - 1).into()), 0);
            place(d, home, FARM, array![0].span());
        }
        assert_only(d, home, array![(BUILDER, 4), (GARDENER, 1)].span());
        assert_eq!(glory(d, home), step_glory(1));
        remove(d, home, 0);
        place(d, home, FARM, array![0].span());
        assert_only(d, home, array![(BUILDER, 4), (GARDENER, 1)].span());
    }
}

#[test]
fn every_research_level_the_doctrine_too_fills_scholar() {
    let (d, home, _) = realm();
    raise_castle(d, home, 4);
    grant(d, home, crate::resources::ESSENCE, whole(100000));
    applied(d, home.game_id, research(home, crate::research::LORE_RESEARCH), FIXTURE_START);
    applied(d, home.game_id, research(home, crate::research::LORE_RESEARCH), FIXTURE_START);
    assert_only(d, home, array![(SCHOLAR, 2)].span());
    applied(d, home.game_id, doctrine(home, crate::research::DOCTRINE_KNIGHTS), FIXTURE_START);
    assert_only(d, home, array![(SCHOLAR, 3)].span());
    assert_eq!(glory(d, home), step_glory(1));
}

fn guard_size(d: Deployment, site: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::expeditions::expedition_site(site).unwrap().initial_guard_count)
}

fn found_ahead(d: Deployment, key: ExplorerKey, find: Discovery, direction: u8, now: u64) -> ResourceKey {
    let coord = crate::geometry::neighbor(army(d, key).coord, direction);
    explore(d, key, direction, find, now);
    let occupied = interact_with_state(
        d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(key.game_id, coord)).unwrap(),
    );
    ResourceKey { game_id: key.game_id, entity_id: occupied.entity_id }
}

#[test]
fn a_guard_beaten_on_the_surface_fills_fighter_and_champion_with_its_first_size() {
    let (d, home, key) = realm();
    let site = found_ahead(d, key, Discovery::Camp, 0, FIXTURE_START);
    assert_only(d, home, array![].span());
    let troops = guard_size(d, site);
    strong_frontier_army(d, home.game_id, key);
    applied(d, home.game_id, fight(key, site), FIXTURE_START);
    assert_only(d, home, array![(FIGHTER, 1), (CHAMPION, troops)].span());
}

#[test]
fn a_guard_beaten_in_the_veil_fills_champion_and_not_fighter() {
    let (d, home, key) = realm();
    raise_castle(d, home, 4);
    stand_in_ring(d, key, crate::expeditions::VEIL, 1);
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    raise_veil_boss(d, home, crate::expeditions::region_center(army(d, key).coord, spacing), FIXTURE_START);
    let site = found_ahead(d, key, Discovery::Beasts, 0, FIXTURE_START);
    let troops = guard_size(d, site);
    strong_frontier_army(d, home.game_id, key);
    applied(d, home.game_id, fight(key, site), FIXTURE_START);
    assert_only(d, home, array![(CHAMPION, troops)].span());
}

fn below(now: u64) -> (Deployment, ResourceKey, ExplorerKey, ResourceKey) {
    let (d, home, key) = realm();
    super::deep_sites::land_in_hollow(d, key, now);
    let site_id = super::deep_sites::shadow_on(d, home.game_id, 1, 0).site_id;
    (d, home, key, ResourceKey { game_id: home.game_id, entity_id: site_id })
}

fn strike(d: Deployment, key: ExplorerKey, target: ResourceKey, troops: u128, now: u64) {
    super::ambush::swell(d, key, crate::troops::TroopType::Knight, troops);
    super::deep_sites::fill_stamina(d, key, now);
    applied(d, key.game_id, fight(key, target), now);
}

#[test]
fn a_straggler_fills_seeker_and_champion_and_what_it_takes_from_the_shadow_is_no_kill() {
    let now = FIXTURE_START + 600;
    let (d, home, key, shadow) = below(now);
    let center = crate::expeditions::hollow(crate::balance::settlement::SETTLEMENT_SPACING_STEPS, 1, 0);
    let entity_id = super::veil_boss::place_beast(d, home, out(center, 0, 7), 4_000, now);
    super::expedition_spires::stand(d, key, out(center, 0, 8));
    let before = counts(d, home);
    let standing = super::deep_sites::beast(d, shadow);
    strike(d, key, ResourceKey { game_id: home.game_id, entity_id }, 2_000_000, now);
    assert_gained(d, home, before, array![(SEEKER, 1), (CHAMPION, whole(4_000))].span());
    assert_eq!(super::deep_sites::beast(d, shadow), standing - whole(2_000));
}

#[test]
fn every_troop_killed_in_fights_with_the_shadow_fills_breaker_and_its_fall_fills_nothing_else() {
    let now = FIXTURE_START + 600;
    let (d, home, key, shadow) = below(now);
    super::deep_sites::stand_beside_the_shadow(d, key);
    let before = counts(d, home);
    let first = super::deep_sites::beast(d, shadow);
    strike(d, key, shadow, 90_000, now);
    let left = super::deep_sites::beast(d, shadow);
    assert!(left != 0 && left < first);
    assert_gained(d, home, before, array![(BREAKER, first - left)].span());
    strike(d, key, shadow, 2_000_000, now);
    assert!(super::deep_sites::shadow_on(d, home.game_id, 1, 0).beaten);
    assert_gained(d, home, before, array![(BREAKER, first)].span());
}

#[test]
fn a_moon_that_shrinks_the_shadow_for_one_fight_counts_the_troops_it_really_lost() {
    let now = FIXTURE_START + 600;
    let (d, home, key, shadow) = below(now);
    interact_with_state(
        d.games,
        || {
            let moon = (home.game_id, 1_u8, crate::race::PALE_MOON_STAGE);
            crate::state::write().season.triumph_days.write(moon, Some(0));
            assert_ne!(crate::logic::triumphs::effects(home, now).beast_bps, 10000);
        },
    );
    super::deep_sites::stand_beside_the_shadow(d, key);
    let before = counts(d, home);
    let first = super::deep_sites::beast(d, shadow);
    strike(d, key, shadow, 90_000, now);
    let left = super::deep_sites::beast(d, shadow);
    assert!(left != 0 && left < first);
    assert_gained(d, home, before, array![(BREAKER, first - left)].span());
}

#[test]
fn a_tile_opened_in_the_dark_fills_explorer_and_its_guard_fills_fighter() {
    let (d, home, key) = realm();
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    let center = crate::expeditions::region_center(army(d, key).coord, spacing);
    let now = FIXTURE_START + 600;
    stand(d, key, out(center, 0, 13));
    explore(d, key, 0, Discovery::None, now);
    assert_only(d, home, array![].span());
    stand(d, key, out(center, 0, 15));
    explore(d, key, 0, Discovery::None, now + 60);
    super::ambush::swell(d, key, crate::troops::TroopType::Knight, 25_000);
    let site = found_ahead(d, key, Discovery::Camp, 0, now + 120);
    assert_only(d, home, array![(EXPLORER, 2)].span());
    let troops = guard_size(d, site);
    strong_frontier_army(d, home.game_id, key);
    applied(d, home.game_id, fight(key, site), now + 180);
    assert_only(d, home, array![(EXPLORER, 2), (FIGHTER, 1), (CHAMPION, troops)].span());
}

#[test]
fn an_oath_taken_fills_oathkeeper() {
    let (d, home, key) = realm();
    let choice = super::deep_ticks::waiting_oath(d, key, crate::oaths::GIANTS);
    applied(d, home.game_id, Command::ChooseOath(choice), FIXTURE_START);
    assert_only(d, home, array![(OATHKEEPER, 1)].span());
    assert_eq!(glory(d, home), step_glory(1));
}

#[test]
fn a_well_used_fills_well_finder_and_a_shrine_fills_nothing() {
    for (find, expected) in array![
        (Discovery::Well, array![(WELL_FINDER, 1_u128)].span()), (Discovery::Shrine, array![].span()),
    ] {
        let (d, home, key) = realm();
        set_research_level(d, home, crate::research::LORE_RESEARCH, crate::research::LORE_SHRINES.into());
        stand_in_ring(d, key, crate::expeditions::SURFACE, 2);
        let coord = crate::geometry::neighbor(army(d, key).coord, 0);
        explore(d, key, 0, find, FIXTURE_START);
        assert!(use_site(d, key, coord, 987654321, FIXTURE_START));
        assert_only(d, home, expected);
    }
}

#[test]
fn a_relic_switched_on_fills_relic_master_only_above_common() {
    let (d, home, key) = realm();
    for (rank, count) in array![(1_u8, 0_u128), (2, 1), (5, 2)] {
        carry_relic(d, key, crate::army_relics::RelicKind::Blade, rank);
        let command = crate::relics::ApplyRelic {
            entity_id: key.explorer_id, kind: crate::army_relics::RelicKind::Blade, expected_rank: rank,
        };
        applied(d, home.game_id, Command::ApplyRelic(command), FIXTURE_START);
        assert_only(d, home, array![(RELIC_MASTER, count)].span());
    }
}

fn beat_veil_boss(points: u8) -> (Deployment, ResourceKey) {
    let (d, home, key) = realm();
    raise_castle(d, home, 4);
    stand_in_ring(d, key, crate::expeditions::VEIL, 3);
    let mut standing = army(d, key);
    let center = crate::expeditions::region_center(
        standing.coord, crate::balance::settlement::SETTLEMENT_SPACING_STEPS,
    );
    standing.coord = crate::geometry::neighbor(center, 0);
    set_explorer_fixture(d.games, key, standing);
    let boss = raise_veil_boss(d, home, center, FIXTURE_START);
    let day = crate::expeditions::region_day(center, crate::balance::settlement::SETTLEMENT_SPACING_STEPS);
    interact_with_state(
        d.games,
        || crate::state::write()
            .map_rules
            .veil_bosses
            .write((home.game_id, home.entity_id, day), (boss, false, points, 0)),
    );
    strong_frontier_army(d, home.game_id, key);
    applied(d, home.game_id, fight(key, ResourceKey { entity_id: boss, ..home }), FIXTURE_START);
    (d, home)
}

#[test]
fn a_veil_boss_fills_slayer_and_only_at_its_full_points_conqueror() {
    let full = crate::balance::expeditions::VEIL_BOSS_POINTS_LIMIT;
    let (d, home) = beat_veil_boss(full - 1);
    assert_only(d, home, array![(SLAYER, 1)].span());
    let (d, home) = beat_veil_boss(full);
    assert_only(d, home, array![(SLAYER, 1), (CONQUEROR, 1)].span());
    assert_eq!(glory(d, home), 2 * step_glory(1));
}

fn after_ticks(ticks: u64) -> u64 {
    let interval = crate::balance::rules::TICK_CONFIG.armies_tick_in_seconds;
    (FIXTURE_START / interval + ticks) * interval
}

fn wait(d: Deployment, home: ResourceKey, now: u64) {
    let nudge = crate::names::SetEntityName { entity_id: home.entity_id, name: 'nudge' };
    applied(d, home.game_id, Command::SetEntityName(nudge), now);
}

fn steps_reached(achievement: u8, count: u128) -> u128 {
    let mut glory = 0;
    for step in 1..GLORY_BY_STEPS.span().len() + 1 {
        if count >= target(achievement, step) {
            glory += step_glory(step);
        }
    }
    glory
}

#[test]
fn a_deep_site_taken_pays_no_glory_of_its_own_and_fills_champion() {
    let (d, game_id) = super::aspects::setup_aspects(DAY_SEEDS);
    let key = deployed(d, game_id, 1, 1000);
    let home = ResourceKey { game_id, entity_id: army(d, key).owner };
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    let beast = super::deep_sites::ring_of(d, mine).guard;
    let before = counts(d, home);
    let held = glory(d, home);
    super::deep_sites::beside(d, key, mine, 0);
    super::deep_sites::wound_beast(d, mine, 1);
    applied(d, game_id, fight(key, mine), FIXTURE_START);
    assert_eq!(super::deep_sites::holding(d, mine), 1);
    assert_gained(d, home, before, array![(CHAMPION, beast)].span());
    assert_eq!(glory(d, home), held + steps_reached(CHAMPION, beast));
}

#[test]
fn an_altar_held_fills_altar_guard_by_the_share_of_each_realm_and_pays_no_glory_of_its_own() {
    let (d, game_id) = super::aspects::setup_aspects(107);
    let altar = site(d, game_id, crate::rules::DEEP_ALTAR_TRAVELLER);
    let loss = super::deep_sites::ring_of(d, altar).poison / RESOURCE_PRECISION;
    let first = deployed(d, game_id, 1, 100 + loss);
    let ally = player(d, 10799);
    let second = deployed(ally, game_id, 1, 300 + loss);
    let homes = array![army(d, first).owner, army(d, second).owner];
    seize(d, first, altar, 0);
    seize(ally, second, altar, 1);
    let guard = ResourceKey { game_id, entity_id: *homes.at(0) };
    let mate = ResourceKey { game_id, entity_id: *homes.at(1) };
    let before = (glory(d, guard), glory(d, mate));
    wait(d, guard, after_ticks(1));
    let minutes = |home| *counts(d, home).at((ALTAR_GUARD - 1).into());
    assert_eq!(minutes(guard), RESOURCE_PRECISION / 4);
    assert_eq!(minutes(mate), RESOURCE_PRECISION * 3 / 4);
    assert_eq!((glory(d, guard), glory(d, mate)), before);
}

#[test]
fn a_mine_and_a_core_fill_miner_with_their_pay() {
    for kind in array![crate::rules::DEEP_MINE, crate::rules::DEEP_CORE] {
        let (d, game_id) = super::aspects::setup_aspects(DAY_SEEDS);
        let key = deployed(d, game_id, 1, 1900);
        let home = ResourceKey { game_id, entity_id: army(d, key).owner };
        let held = site(d, game_id, kind);
        let rules = super::deep_sites::ring_of(d, held);
        seize(d, key, held, 0);
        let taken = glory(d, home);
        let before = counts(d, home);
        wait(d, home, after_ticks(3));
        assert_gained(d, home, before, array![(MINER, 3 * rules.pay)].span());
        assert_eq!(glory(d, home), taken + steps_reached(MINER, 3 * rules.pay));
    }
}

#[test]
fn an_archive_pays_archivist_steps_from_the_progress_the_realm_already_has() {
    let (d, game_id) = super::aspects::setup_aspects(DAY_SEEDS);
    let key = deployed(d, game_id, 1, 1900);
    let home = ResourceKey { game_id, entity_id: army(d, key).owner };
    seize(d, key, site(d, game_id, crate::rules::DEEP_FOUNDATION), 0);
    let taken = glory(d, home);
    let pay: u128 = crate::logic::deep_rules::rules().building_pay.center.into();
    let ticks: u64 = (target(ARCHIVIST, 1) / whole(pay) + 1).try_into().unwrap();
    wait(d, home, after_ticks(ticks - 1));
    let progress = || interact_with_state(d.games, || crate::logic::race::member(home).contribution);
    assert_eq!(progress(), whole(pay) * (ticks - 1).into());
    assert_eq!(glory(d, home), taken + steps_reached(ARCHIVIST, whole(pay) * (ticks - 1).into()));
    wait(d, home, after_ticks(ticks));
    assert_eq!(progress(), whole(pay) * ticks.into());
    assert_eq!(glory(d, home), taken + step_glory(1));
    assert_eq!(*counts(d, home).at((ARCHIVIST - 1).into()), 0);
}

#[test]
fn a_bane_day_won_pays_no_glory_and_one_daily_quest() {
    let (d, home, _) = realm();
    super::banes::given_world_bane(d, home.game_id, 1, crate::banes::MIST_TIDE);
    finish_quest(d, home, 1);
    let won = (home.game_id, home.entity_id, 1_u64);
    assert!(interact_with_state(d.games, || crate::state::read().banes.bonus_grants.read(won)).is_some());
    assert_only(d, home, array![].span());
    assert_eq!(glory(d, home), 0);
    assert_eq!(renown(d, home), Renown { earned: 0, quests: 1 });
}

#[test]
fn the_step_and_renown_rows_are_served_once_for_a_change() {
    let (d, home, _) = realm();
    assert_eq!(served_by(d, home, 1), array!['Achievement', 'Renown', 'RaceMember', 'AccountGlory'].span());
    assert_eq!(served_by(d, home, 1), array!['Achievement'].span());
    assert_eq!(served_by(d, home, 0), array![].span());
}

fn served_by(d: Deployment, home: ResourceKey, amount: u128) -> Span<felt252> {
    let mut events = spy_events();
    record(d, home, OATHKEEPER, amount);
    let mut models = array![];
    for (_, event) in snforge_std::EventSpyTrait::get_events(ref events).events {
        models.append(*event.keys.at(3));
    }
    models.span()
}
