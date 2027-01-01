use snforge_std::{interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::building_commands::set_research_level;
use world_test_support::tests::frontier_economy::store_exactly;
use world_test_support::tests::play_fixture::{FIXTURE_SEASON_SECONDS, FIXTURE_START, TestAction, fixture_params, play};
use world_test_support::tests::registrar::{CreateGameParams, day_start};
use crate::army_relics::ArmyRelic;
use crate::balance::expeditions::STRAGGLERS_PER_RELIC;
use crate::commands::Command;
use crate::deep::DeepShadow;
use crate::research::HOMECOMING_RESEARCH;
use crate::resources::{ResourceKey, TROOP_STORE_KINDS};
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{Coord, ExplorerKey, RealmSlotKey, TroopType};
use super::ambush::swell;
use super::army_activity::{army, found, muster, player, slot_army};
use super::deep_sites::{
    applied, beast, beat_shadow, beside, claim, fight, fill_stamina, garrison, go_down, land_in_hollow, poison_under,
    shadow_on, site, slot, stand_beside_the_shadow, wound_beast,
};
use super::expedition_spires::{occupier, refused, stand};
use super::the_dark::out;
use super::veil_boss::place_beast;

const FIRST_SHADOW: u128 = 85_000;
const STRONG: u128 = 2_000_000;
pub const NOW: u64 = FIXTURE_START + 600;

#[derive(Copy, Drop)]
pub struct Realm {
    pub d: Deployment,
    pub home: ResourceKey,
    pub aspect: u8,
}

fn whole(troops: u128) -> u128 {
    troops * RESOURCE_PRECISION
}

pub fn game(scale: u8) -> (Deployment, u32) {
    super::aspects::setup_aspects_with(
        CreateGameParams {
            seed: 94,
            clock_scale: scale,
            dev_mode_on: scale != 1,
            duration_seconds: FIXTURE_SEASON_SECONDS / scale.into(),
            ..fixture_params('shadow'),
        },
    )
}

pub fn realm(d: Deployment, game_id: u32, aspect: u8) -> Realm {
    Realm { d, home: ResourceKey { game_id, entity_id: found(d, game_id, aspect) }, aspect }
}

pub fn army_in(realm: Realm, slot: u8) -> ExplorerKey {
    let key = RealmSlotKey { game_id: realm.home.game_id, structure_id: realm.home.entity_id, slot };
    ExplorerKey { game_id: realm.home.game_id, explorer_id: slot_army(realm.d, key) }
}

fn give_a_knight(realm: Realm) {
    let [knights, _, _] = TROOP_STORE_KINDS;
    world_test_support::tests::resource_commands::grant(realm.d, realm.home, knights, whole(1));
}

pub fn mustered(realm: Realm, now: u64) -> ExplorerKey {
    give_a_knight(realm);
    applied(realm.d, realm.home.game_id, muster(realm.home.entity_id, 0, 0, 1), now);
    army_in(realm, 0)
}

pub fn shadow(realm: Realm, day: u64) -> DeepShadow {
    shadow_on(realm.d, realm.home.game_id, realm.aspect, day)
}

fn standing(realm: Realm, day: u64) -> u128 {
    beast(realm.d, shadow_site(realm, day))
}

fn at_dawn(realm: Realm, day: u64) -> u128 {
    let site = shadow_site(realm, day);
    interact_with_state(realm.d.games, || crate::logic::expeditions::expedition_site(site).unwrap().initial_guard_count)
}

pub fn shadow_site(realm: Realm, day: u64) -> ResourceKey {
    ResourceKey { game_id: realm.home.game_id, entity_id: shadow(realm, day).site_id }
}

pub fn center(realm: Realm, day: u64) -> Coord {
    crate::expeditions::hollow(crate::balance::settlement::SETTLEMENT_SPACING_STEPS, realm.aspect, day)
}

fn strike(realm: Realm, key: ExplorerKey, target: ResourceKey, troops: u128, now: u64) {
    swell(realm.d, key, TroopType::Knight, troops);
    fill_stamina(realm.d, key, now);
    applied(realm.d, key.game_id, fight(key, target), now);
}

fn beat_straggler(realm: Realm, key: ExplorerKey, direction: u8, troops: u128, day: u64, now: u64) -> u64 {
    let id = place_beast(realm.d, realm.home, out(center(realm, day), direction, 7), troops, now);
    stand(realm.d, key, out(center(realm, day), direction, 8));
    strike(realm, key, ResourceKey { game_id: key.game_id, entity_id: id }, STRONG, now);
    id
}

fn assert_closed(realm: Realm, key: ExplorerKey, now: u64) {
    stand_beside_the_shadow(realm.d, key);
    assert_eq!(refused(realm.d, key.game_id, go_down(key, 3), now), "the Deep Shadow still stands");
}

fn assert_open(realm: Realm, key: ExplorerKey, now: u64) {
    stand_beside_the_shadow(realm.d, key);
    applied(realm.d, key.game_id, go_down(key, 3), now);
    let coord = army(realm.d, key).coord;
    assert!(interact_with_state(realm.d.games, || crate::logic::deep::contains(key.game_id, coord)));
}

fn a_day_of_the_shadow(scale: u8, last_blow_by_a_straggler: bool) {
    let (d, game_id) = game(scale);
    let first = realm(d, game_id, 1);
    let ally = realm(player(d, 9401), game_id, 1);
    let rival = realm(player(d, 9402), game_id, 2);
    let (one, two, three) = (army_in(first, 0), army_in(ally, 0), army_in(rival, 0));
    assert_eq!(shadow(first, 0), DeepShadow { site_id: 0, beaten: false, joining: 0 });
    land_in_hollow(first.d, one, NOW);

    let raised = shadow(first, 0);
    assert!(raised.site_id != 0 && !raised.beaten);
    assert_eq!((standing(first, 0), at_dawn(first, 0)), (whole(FIRST_SHADOW), whole(FIRST_SHADOW)));
    assert_eq!(occupier(d, game_id, center(first, 0)).unwrap().category, crate::taxonomy::DEEP_SHADOW_OCCUPIER);
    land_in_hollow(ally.d, two, NOW);
    land_in_hollow(rival.d, three, NOW);
    assert_eq!(shadow(ally, 0), raised);
    assert_ne!(shadow(rival, 0).site_id, raised.site_id);
    assert_closed(first, one, NOW);
    assert_closed(ally, two, NOW);

    beat_straggler(first, one, 0, 4_000, 0, NOW);
    assert_eq!(standing(first, 0), whole(FIRST_SHADOW - 2_000));
    assert_eq!(standing(rival, 0), whole(FIRST_SHADOW));

    stand_beside_the_shadow(rival.d, three);
    strike(rival, three, shadow_site(rival, 0), 30_000, NOW);
    assert_eq!(standing(rival, 0), whole(FIRST_SHADOW - 15_000));
    let hurt = standing(ally, 0);
    assert_eq!(hurt, whole(FIRST_SHADOW - 2_000));
    assert_eq!(at_dawn(first, 0), whole(FIRST_SHADOW));
    assert_closed(ally, two, NOW);

    if last_blow_by_a_straggler {
        beat_straggler(ally, two, 1, 2 * hurt / RESOURCE_PRECISION, 0, NOW);
    } else {
        strike(ally, two, shadow_site(ally, 0), STRONG, NOW);
    }
    assert_eq!(shadow(first, 0), DeepShadow { beaten: true, ..raised });
    assert_eq!(occupier(d, game_id, center(first, 0)).unwrap().category, crate::taxonomy::SPIRE_OCCUPIER);
    let site = shadow_site(first, 0);
    let clear = interact_with_state(d.games, || crate::logic::expeditions::expedition_site(site)).unwrap().clear;
    assert_eq!((clear.unwrap().home_id, clear.unwrap().reward), (ally.home.entity_id, None));
    beat_straggler(first, one, 2, 4_000, 0, NOW);

    assert_open(first, one, NOW);
    assert_open(ally, two, NOW);
    assert!(!shadow(rival, 0).beaten);

    let tomorrow = day_start(d, game_id, 1);
    let fresh = mustered(first, tomorrow);
    land_in_hollow(first.d, fresh, tomorrow);
    assert_closed(first, fresh, tomorrow);
}

#[test]
fn a_shadow_keeps_its_damage_and_falls_to_a_hit_that_opens_the_deep_for_its_whole_aspect() {
    a_day_of_the_shadow(1, false);
}

#[test]
fn a_straggler_that_takes_the_last_troops_opens_the_deep_as_a_hit_does() {
    a_day_of_the_shadow(1, true);
}

#[test]
fn a_shadow_lives_the_same_day_in_a_game_twelve_times_as_fast() {
    a_day_of_the_shadow(12, false);
    a_day_of_the_shadow(12, true);
}

#[test]
fn the_warriors_boon_sends_the_shadow_with_fewer_troops_and_its_bane_with_more() {
    let (d, game_id) = game(1);
    let warrior = crate::boons::BoonKind::Warrior;
    super::boons::give_boon(d, game_id, 1, 0, warrior);
    super::boons::send_bane(d, game_id, 2, 0, warrior, 1);
    for (salt, aspect, troops) in array![(9411, 1_u8, 72_250_u128), (9412, 2, 97_750), (9413, 3, FIRST_SHADOW)] {
        let member = realm(player(d, salt), game_id, aspect);
        land_in_hollow(member.d, army_in(member, 0), NOW);
        assert_eq!((standing(member, 0), at_dawn(member, 0)), (whole(troops), whole(FIRST_SHADOW)));
    }
}

#[test]
fn the_dawn_troops_are_half_the_guards_of_the_days_deep() {
    for (size, troops) in array![(1_u8, FIRST_SHADOW), (2, 192_500)] {
        assert_eq!(crate::logic::deep_shadow::site_guards(size) / 2, whole(troops));
    }
}

fn a_night_in_the_deep(scale: u8, homecoming: u16, realm_acts_first: bool) -> (u128, u128) {
    let (d, game_id) = game(scale);
    let owner = realm(d, game_id, 1);
    let ally = realm(player(d, 9403), game_id, 1);
    set_research_level(d, owner.home, HOMECOMING_RESEARCH, homecoming);
    let [knights, _, _] = TROOP_STORE_KINDS;
    store_exactly(d, owner.home, knights, 0);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let tomorrow = day_start(d, game_id, 1);
    let ring = interact_with_state(d.games, || crate::logic::deep_rules::ring_rules(1, 2));
    let ticks: u64 = (whole(2_000) / ring.poison).try_into().unwrap();
    let evening = (tomorrow / interval - ticks) * interval;

    let key = army_in(owner, 0);
    let other = army_in(owner, 1);
    applied(
        d,
        game_id,
        Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(other.explorer_id)),
        FIXTURE_START,
    );
    land_in_hollow(d, key, evening);
    beat_shadow(d, key, evening);
    swell(d, key, TroopType::Knight, 10_000);
    fill_stamina(d, key, evening);
    assert_open(owner, key, evening);
    assert_eq!(shadow(owner, 0).joining, whole(10_000));

    let target = site(d, game_id, crate::rules::DEEP_MINE);
    beside(d, key, target, 0);
    assert_eq!(poison_under(d, key), ring.poison);
    wound_beast(d, target, 5_500);
    applied(d, game_id, fight(key, target), evening);
    assert_eq!(army(d, key).troops.count, whole(7_000));
    assert_eq!(shadow(owner, 0).joining, whole(7_000));

    let act = || applied(d, game_id, muster(owner.home.entity_id, 1, 1, 1), tomorrow);
    if realm_acts_first {
        give_a_knight(owner);
        act();
    }
    land_in_hollow(ally.d, mustered(ally, tomorrow), tomorrow);
    if !realm_acts_first {
        assert_eq!(at_dawn(ally, 1), whole(FIRST_SHADOW + 3_500));
        give_a_knight(owner);
        act();
    }
    assert!(interact_with_state(d.games, || crate::logic::troops::explorer(key)).is_none());
    (standing(ally, 1), at_dawn(ally, 1))
}

#[test]
fn troops_lost_to_poison_or_left_at_nightfall_join_tomorrows_shadow_and_the_killed_do_not() {
    for scale in array![1_u8, 12] {
        let expected = whole(FIRST_SHADOW + 3_500);
        assert_eq!(a_night_in_the_deep(scale, 0, true), (expected, expected));
        assert_eq!(a_night_in_the_deep(scale, 0, false), (expected, expected));
    }
}

#[test]
fn troops_that_come_home_leave_the_shadow_alike_whichever_realm_acts_first() {
    for scale in array![1_u8, 12] {
        let expected = whole(FIRST_SHADOW + 3_125);
        assert_eq!(a_night_in_the_deep(scale, 5, true), (expected, expected));
        assert_eq!(a_night_in_the_deep(scale, 5, false), (expected, expected));
    }
}

#[test]
fn a_late_homecoming_never_beats_the_shadow() {
    let (d, game_id) = game(1);
    let owner = realm(d, game_id, 1);
    let key = army_in(owner, 0);
    land_in_hollow(d, key, NOW);
    beat_shadow(d, key, NOW);
    swell(d, key, TroopType::Knight, 1_000);
    assert_open(owner, key, NOW);
    let tomorrow = day_start(d, game_id, 1);
    let ally = realm(player(d, 9404), game_id, 1);
    land_in_hollow(ally.d, mustered(ally, tomorrow), tomorrow);
    let at = shadow_site(ally, 1);
    wound_beast(d, at, 100);
    interact_with_state(d.games, || crate::logic::deep_shadow::came_home(owner.home, 0, whole(750)));
    assert_eq!(standing(ally, 1), whole(1));
    assert!(!shadow(ally, 1).beaten);
    assert_eq!(at_dawn(ally, 1), whole(FIRST_SHADOW + 500 - 99));
}

#[test]
fn guards_left_in_a_deep_site_join_tomorrows_shadow() {
    let (d, game_id) = game(1);
    let owner = realm(d, game_id, 1);
    let key = army_in(owner, 0);
    land_in_hollow(d, key, FIXTURE_START);
    beat_shadow(d, key, FIXTURE_START);
    swell(d, key, TroopType::Knight, 1_000);
    assert_open(owner, key, FIXTURE_START);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    claim(d, key, target, 0);
    applied(d, game_id, garrison(d, key, slot(target, 0), army(d, key).troops.count), FIXTURE_START);
    let tomorrow = day_start(d, game_id, 1);
    land_in_hollow(d, mustered(owner, tomorrow), tomorrow);
    assert_eq!(standing(owner, 1), whole(FIRST_SHADOW + 500));
}

fn root_with(game_id: u32, drops: bool) -> (u256, Option<ArmyRelic>) {
    for value in 1_u64..1000 {
        let root: u256 = value.into();
        let mut remaining = root;
        let seed = crate::random::game_root(ref remaining, game_id);
        let relic = crate::army_relics::straggler_relic(seed, 3, STRAGGLERS_PER_RELIC);
        if relic.is_some() == drops {
            return (root, relic);
        }
    }
    panic!("no such draw")
}

#[test]
fn the_army_that_beats_a_straggler_carries_the_relic_it_drops() {
    let (d, game_id) = game(1);
    let owner = realm(d, game_id, 1);
    let key = army_in(owner, 0);
    land_in_hollow(d, key, NOW);
    let mut directions = array![0_u8, 1].span();
    for drops in array![false, true] {
        let (root, relic) = root_with(game_id, drops);
        let direction = *directions.pop_front().unwrap();
        let coord = out(center(owner, 0), direction, 2);
        let id = place_beast(d, owner.home, coord, 4_000, NOW);
        stand(d, key, out(center(owner, 0), direction, 3));
        swell(d, key, TroopType::Knight, STRONG);
        fill_stamina(d, key, NOW);
        let mut events = spy_events();
        let command = fight(key, ResourceKey { game_id, entity_id: id });
        if !play(d.games, TestAction { game_id, actor: d.actor, command }, root, NOW) {
            panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
        }
        let carried = interact_with_state(d.games, || crate::logic::army_relics::read(key));
        for kind in crate::army_relics::RELIC_KINDS.span() {
            let expected = match relic {
                Some(found) => if found.kind == *kind {
                    4
                } else {
                    0
                },
                None => 0,
            };
            assert_eq!(crate::army_relics::rank_of(carried, *kind), expected);
        }
    }
}
