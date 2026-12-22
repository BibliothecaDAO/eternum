use snforge_std::interact_with_state;
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::raise_guardian;
use world_test_support::tests::resource_commands::set_explorer_fixture;
use crate::achievements::{ALLY, AchievementKey, DUELIST, RAIDER, TACTICIAN, WARLORD};
use crate::balance::glory::{
    RAIDER_HELD_TICKS, TACTICIAN_FOE_PERCENT, TACTICIAN_LOSS_PERCENT, WARLORD_TROOPS_PER_REALM,
};
use crate::boss_powers::{PowerEffects, PowerEffectsKey};
use crate::commands::Command;
use crate::resources::ResourceKey;
use crate::troops::{ExplorerKey, RealmSlotKey};
use super::army_activity::{army, player, slot_army};
use super::boss_powers::{Rivals, attack, duel, interval, left, ready, rivals, whole};
use super::deep_sites::{
    applied, beside, claim, deployed, descend, fight, fill_stamina, garrison, garrisoned, holding, land_in_hollow, seize, site, slot, stand_beside_the_shadow, wound_beast,
};

const ARMY: u128 = 30_000;
const HALF: u128 = 15_000;
const HALF_HITS_FOR: u128 = 5_000;
const KILLS_HALF_BPS: u16 = 5_000;

fn home_of(d: Deployment, key: ExplorerKey) -> ResourceKey {
    ResourceKey { game_id: key.game_id, entity_id: army(d, key).owner }
}

fn counted(d: Deployment, home: ResourceKey, achievement: u8) -> u128 {
    interact_with_state(
        d.games,
        || crate::logic::achievements::count(
            AchievementKey { game_id: home.game_id, entity_id: home.entity_id, achievement },
        ),
    )
}

fn arm(d: Deployment, key: ExplorerKey, boost_bps: u16, shield: u128) {
    let mut armed = army(d, key);
    armed
        .troops
        .boosts =
            crate::troops::TroopBoosts {
                incr_damage_dealt_percent_num: boost_bps, incr_damage_dealt_end_at: 1_000_000, ..Default::default(),
            };
    set_explorer_fixture(d.games, key, armed);
    let power = PowerEffectsKey { game_id: key.game_id, entity_id: key.explorer_id, slot: 0 };
    interact_with_state(
        d.games,
        || {
            let effects = PowerEffects { shield: whole(shield), ..Default::default() };
            crate::state::write()
                .troops
                .power_effects
                .write(
                    (power.game_id, power.entity_id, power.slot),
                    starknet::storage_access::StorePacking::pack(effects),
                );
        },
    );
}

fn beats_half(at: Rivals, foe: u128, lost: u128) {
    ready(at.d, at.hunter, ARMY, FIXTURE_START);
    ready(at.rival, at.prey, foe, FIXTURE_START);
    arm(at.d, at.hunter, KILLS_HALF_BPS, foe / 3 - lost);
    attack(at.d, at.hunter, at.prey);
    assert_eq!(left(at.d, at.hunter), whole(ARMY - lost));
    assert_fallen(at.d, at.prey);
}

fn assert_fallen(d: Deployment, key: ExplorerKey) {
    assert!(interact_with_state(d.games, || crate::logic::troops::explorer(key)).is_none(), "the army stands");
}

#[test]
fn the_figures_are_the_owners() {
    assert_eq!((TACTICIAN_FOE_PERCENT, TACTICIAN_LOSS_PERCENT), (50, 15));
    assert_eq!((RAIDER_HELD_TICKS, WARLORD_TROOPS_PER_REALM), (60, whole(10_000)));
}

#[test]
fn one_hit_counts_for_tactician_with_14_percent_lost_and_not_with_15_or_16_nor_against_less_than_half() {
    for (seed, foe, lost, wins) in array![
        (601_felt252, HALF, 4_200_u128, 1_u128), (602, HALF, 4_500, 0), (603, HALF, 4_800, 0),
        (604, HALF - 3, 4_200, 0),
    ] {
        let at = rivals(seed);
        let home = home_of(at.d, at.hunter);
        assert_eq!(counted(at.d, home, TACTICIAN), 0);
        beats_half(at, foe, lost);
        assert_eq!(counted(at.d, home, TACTICIAN), wins);
    }
}

fn three_hits(seed: felt252, lost_a_hit: u128) -> u128 {
    let at = rivals(seed);
    let home = home_of(at.d, at.hunter);
    ready(at.d, at.hunter, ARMY, FIXTURE_START);
    for foe in array![ARMY, ARMY, 9_000] {
        let before = left(at.d, at.hunter);
        ready(at.rival, at.prey, foe, FIXTURE_START);
        fill_stamina(at.d, at.hunter, FIXTURE_START);
        arm(at.d, at.hunter, 0, foe / 3 - lost_a_hit);
        attack(at.d, at.hunter, at.prey);
        assert_eq!(before - left(at.d, at.hunter), whole(lost_a_hit));
    }
    assert_fallen(at.d, at.prey);
    counted(at.d, home, TACTICIAN)
}

#[test]
fn over_three_hits_the_losses_add_up() {
    assert_eq!(three_hits(605, 1_400), 1);
    assert_eq!(three_hits(606, 1_600), 0);
}

#[test]
fn a_hit_on_another_foe_starts_the_measure_again() {
    let at = rivals(607);
    let home = home_of(at.d, at.hunter);
    duel(at, ARMY, ARMY);
    let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
    fill_stamina(at.d, at.hunter, FIXTURE_START);
    applied(at.d, at.game_id, fight(at.hunter, mine), FIXTURE_START);
    beats_half(at, HALF, 4_200);
    assert_eq!(counted(at.d, home, TACTICIAN), 1);
}

#[test]
fn a_foe_hit_too_hard_the_first_time_does_not_count_when_it_falls_later() {
    let at = rivals(608);
    let home = home_of(at.d, at.hunter);
    duel(at, ARMY, ARMY);
    beats_half(at, HALF, 1_000);
    assert_eq!(counted(at.d, home, TACTICIAN), 0);
}

#[test]
fn a_guard_of_half_the_army_counts_for_tactician_and_a_smaller_one_does_not() {
    for (seed, guard, wins) in array![(609_felt252, HALF, 1_u128), (610, HALF - 3, 0)] {
        let at = rivals(seed);
        let home = home_of(at.d, at.hunter);
        let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
        ready(at.d, at.hunter, ARMY, FIXTURE_START);
        arm(at.d, at.hunter, KILLS_HALF_BPS, HALF_HITS_FOR);
        wound_beast(at.d, mine, guard);
        applied(at.d, at.game_id, fight(at.hunter, mine), FIXTURE_START);
        assert_eq!(holding(at.d, mine), 1);
        assert_eq!(counted(at.d, home, TACTICIAN), wins);
        assert_eq!((counted(at.d, home, DUELIST), counted(at.d, home, WARLORD)), (0, 0));
    }
}

#[test]
fn the_deep_shadow_never_counts_for_tactician() {
    let (d, game_id) = super::aspects::setup_aspects(611);
    let entity_id = super::army_activity::found(d, game_id, 1);
    let home = ResourceKey { game_id, entity_id };
    let key = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: entity_id, slot: 0 }),
    };
    land_in_hollow(d, key, FIXTURE_START);
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    let center = crate::expeditions::region_center(army(d, key).coord, spacing);
    let shadow = ResourceKey { game_id, entity_id: raise_guardian(d, home, center, FIXTURE_START) };
    stand_beside_the_shadow(d, key);
    ready(d, key, ARMY, FIXTURE_START);
    arm(d, key, KILLS_HALF_BPS, HALF_HITS_FOR);
    wound_beast(d, shadow, HALF);
    applied(d, game_id, fight(key, shadow), FIXTURE_START);
    let site = interact_with_state(d.games, || crate::logic::expeditions::expedition_site(shadow).unwrap());
    assert!(site.clear.is_some(), "the Deep Shadow stands");
    assert_eq!(counted(d, home, TACTICIAN), 0);
}

#[test]
fn troops_killed_from_one_rival_stop_at_ten_thousand_and_the_side_that_strikes_back_counts_its_own() {
    let at = rivals(612);
    let (hunter, prey) = (home_of(at.d, at.hunter), home_of(at.d, at.prey));
    assert_eq!(duel(at, 18_000, 24_000), (whole(8_000), whole(6_000)));
    assert_eq!(counted(at.d, hunter, WARLORD), whole(6_000));
    assert_eq!(counted(at.d, prey, WARLORD), whole(8_000));
    assert_eq!(duel(at, 27_000, 24_000), (whole(8_000), whole(9_000)));
    assert_eq!(counted(at.d, hunter, WARLORD), whole(10_000));
    assert_eq!(counted(at.d, prey, WARLORD), whole(10_000));
    assert_eq!((counted(at.d, hunter, DUELIST), counted(at.d, prey, DUELIST)), (0, 0));
}

fn crush(at: Rivals) {
    ready(at.d, at.hunter, ARMY, FIXTURE_START);
    ready(at.rival, at.prey, 300, FIXTURE_START);
    attack(at.d, at.hunter, at.prey);
    assert_fallen(at.d, at.prey);
}

fn second_rival(at: Rivals, salt: felt252) -> Rivals {
    let rival = player(at.d, salt);
    let prey = deployed(rival, at.game_id, 2, 1000);
    face(at, Rivals { rival, prey, ..at })
}

fn face(at: Rivals, next: Rivals) -> Rivals {
    beside(next.rival, next.prey, site(at.d, at.game_id, crate::rules::DEEP_MINE), 5);
    next
}

#[test]
fn six_thousand_from_each_of_two_rivals_count_twelve_thousand() {
    let at = rivals(613);
    let home = home_of(at.d, at.hunter);
    duel(at, 18_000, 24_000);
    duel(second_rival(at, 61300), 18_000, 24_000);
    assert_eq!(counted(at.d, home, WARLORD), whole(12_000));
}

#[test]
fn a_rival_realm_beaten_twice_is_one_duel_and_another_realm_a_second() {
    let at = rivals(614);
    let home = home_of(at.d, at.hunter);
    let rival_home = home_of(at.d, at.prey);
    let place = RealmSlotKey { game_id: at.game_id, structure_id: rival_home.entity_id, slot: 1 };
    let again = ExplorerKey { game_id: at.game_id, explorer_id: slot_army(at.d, place) };
    crush(at);
    assert_eq!(counted(at.d, home, DUELIST), 1);
    descend(at.rival, again, FIXTURE_START);
    crush(face(at, Rivals { prey: again, ..at }));
    assert_eq!(counted(at.d, home, DUELIST), 1);
    crush(second_rival(at, 61400));
    assert_eq!(counted(at.d, home, DUELIST), 2);
    assert_eq!(counted(at.d, home, WARLORD), whole(900));
}

#[test]
fn a_rivals_guard_beaten_in_a_deep_site_is_a_duel_and_its_troops_count() {
    let (d, game_id) = super::aspects::setup_aspects(615);
    let owner = player(d, 61500);
    let holder = deployed(owner, game_id, 1, 1000);
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    let held = seize(owner, holder, mine, 0);
    let taker = deployed(d, game_id, 2, 1000);
    let home = home_of(d, taker);
    beside(d, taker, mine, 1);
    ready(d, taker, ARMY, FIXTURE_START);
    let guard = garrisoned(d, held);
    applied(d, game_id, fight(taker, mine), FIXTURE_START);
    assert_eq!(holding(d, mine), 2);
    assert_eq!((counted(d, home, DUELIST), counted(d, home, WARLORD)), (1, guard));
}

fn take(d: Deployment, key: ExplorerKey, target: ResourceKey, now: u64) {
    ready(d, key, 200_000, now);
    applied(d, key.game_id, fight(key, target), now);
}

fn wait(d: Deployment, home: ResourceKey, from: u64, ticks: u64) -> u64 {
    let interval = interval(d, home.game_id);
    let mut now = from;
    let mut left = ticks;
    while left != 0 {
        let step = core::cmp::min(left, 10);
        left -= step;
        now += step * interval;
        let nudge = crate::names::SetEntityName { entity_id: home.entity_id, name: 'nudge' };
        applied(d, home.game_id, Command::SetEntityName(nudge), now);
    }
    now
}

fn raids(scale: u8) {
    let (d, game_id) = super::deep_shadow::game(scale);
    let rival = player(d, 61600);
    let first = deployed(d, game_id, 1, 1000);
    let second = deployed(rival, game_id, 2, 1000);
    let (home, rival_home) = (home_of(d, first), home_of(d, second));
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    beside(d, first, mine, 0);
    beside(rival, second, mine, 1);
    for key in array![first, second] {
        ready(d, key, 200_000, FIXTURE_START);
    }
    let held = |realm| counted(d, realm, RAIDER);

    let now = wait(d, home, FIXTURE_START, 61);
    wound_beast(d, mine, 0);
    take(d, first, mine, now);
    assert_eq!((holding(d, mine), held(home)), (1, 0));

    let now = wait(d, home, now, 59);
    take(rival, second, mine, now);
    assert_eq!((holding(d, mine), held(rival_home)), (2, 0));

    let now = wait(d, home, now, 61);
    take(d, first, mine, now);
    assert_eq!((holding(d, mine), held(home)), (1, 1));

    let now = wait(d, home, now, 60);
    take(rival, second, mine, now);
    assert_eq!((holding(d, mine), held(rival_home)), (2, 1));

    let now = wait(d, home, now, 61);
    take(d, first, mine, now);
    assert_eq!((holding(d, mine), held(home)), (1, 1));
    assert_eq!(interact_with_state(d.games, || crate::logic::glory::day(game_id, now)), 0);
}

#[test]
fn a_structure_a_rival_held_an_hour_counts_once_a_day_and_a_beasts_never() {
    raids(1);
}

#[test]
fn in_a_game_twelve_times_as_fast_the_hour_is_five_minutes() {
    raids(12);
}

#[test]
fn two_realms_that_guard_one_site_count_each_other_once_whatever_the_site() {
    let (d, game_id) = super::aspects::setup_aspects(617);
    let sites = array![site(d, game_id, crate::rules::DEEP_MINE), site(d, game_id, crate::rules::DEEP_CORE)].span();
    let mut armies = array![];
    for salt in array![61700_felt252, 61701, 61702] {
        let owner = player(d, salt);
        armies.append((owner, deployed(owner, game_id, 1, 1000)));
    }
    let armies = armies.span();
    let homes = |place: u32| {
        let (_, key) = *armies.at(place);
        counted(d, home_of(d, key), ALLY)
    };
    for (place, guards) in array![(0_u32, 2_u32), (1, 3)] {
        let target = *sites.at(place);
        for index in 0..guards {
            let (owner, key) = *armies.at(index);
            if index == 0 {
                fill_stamina(owner, key, FIXTURE_START);
                claim(owner, key, target, 0);
            } else {
                beside(owner, key, target, index.try_into().unwrap());
            }
            let joining = slot(target, index.try_into().unwrap());
            applied(owner, game_id, garrison(owner, key, joining, whole(100)), FIXTURE_START);
            if place == 0 {
                assert_eq!((homes(0), homes(1)), (index.into(), index.into()));
            } else if index < 2 {
                assert_eq!((homes(0), homes(1)), (1, 1));
            }
        }
    }
    assert_eq!((homes(0), homes(1), homes(2)), (2, 2, 2));
}
