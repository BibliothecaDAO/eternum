use snforge_std::interact_with_state;
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::{day_start, raise_guardian};
use crate::achievements::{ALLY, AchievementKey, DUELIST, RAIDER, TACTICIAN, WARLORD};
use crate::balance::glory::{
    RAIDER_HELD_TICKS_MIN, TACTICIAN_FOE_PERCENT, TACTICIAN_LOSS_PERCENT, WARLORD_TROOPS_PER_REALM,
};
use crate::boss_powers::{PowerEffects, PowerEffectsKey};
use crate::commands::Command;
use crate::resources::ResourceKey;
use crate::troops::{ExplorerKey, RealmSlotKey};
use crate::veil_boss::VeilBossKind;
use super::army_activity::{army, player, slot_army};
use super::boss_powers::{Rivals, attack, duel, give_power, interval, left, ready, rivals, whole};
use super::deep_shadow::{Realm, mustered};
use super::deep_sites::{
    applied, beside, claim, deployed, descend, fight, fill_stamina, garrison, garrisoned, holding, land_in_hollow,
    seize, site, slot, stand_beside_the_shadow, wound_beast,
};
use super::deep_ticks::waiting_oath;
use super::expedition_spires::stand;

const ARMY: u128 = 30_000;
const HALF: u128 = 15_000;
const HALF_HITS_FOR: u128 = 5_000;
const KILLS_HALF_POINTS: u8 = 40;
const RAIDERS: u128 = 80_000;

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

fn arm(d: Deployment, key: ExplorerKey, shield: u128) {
    let power = PowerEffectsKey { game_id: key.game_id, entity_id: key.explorer_id, slot: 0 };
    interact_with_state(
        d.games,
        || {
            let effects = PowerEffects { shield: whole(shield), ..Default::default() };
            crate::state::write()
                .troops
                .power_effects
                .write(
                    (power.game_id, power.entity_id, power.slot), starknet::storage_access::StorePacking::pack(effects),
                );
        },
    );
}

fn ready_to_execute(d: Deployment, key: ExplorerKey, shield: u128) {
    ready(d, key, ARMY, FIXTURE_START);
    give_power(d, key, VeilBossKind::Basilisk, KILLS_HALF_POINTS, true);
    arm(d, key, shield);
}

fn beats_half(at: Rivals, foe: u128, lost: u128) {
    ready_to_execute(at.d, at.hunter, foe / 3 - lost);
    ready(at.rival, at.prey, foe, FIXTURE_START);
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
    assert_eq!((RAIDER_HELD_TICKS_MIN, WARLORD_TROOPS_PER_REALM), (60, whole(10_000)));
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
    for foe in array![ARMY, ARMY, 8_400] {
        let before = left(at.d, at.hunter);
        ready(at.rival, at.prey, foe, FIXTURE_START);
        fill_stamina(at.d, at.hunter, FIXTURE_START);
        arm(at.d, at.hunter, foe / 3 - lost_a_hit);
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
        ready_to_execute(at.d, at.hunter, HALF_HITS_FOR);
        wound_beast(at.d, mine, guard);
        applied(at.d, at.game_id, fight(at.hunter, mine), FIXTURE_START);
        assert_eq!(holding(at.d, mine), 1);
        assert_eq!(counted(at.d, home, TACTICIAN), wins);
        assert_eq!((counted(at.d, home, DUELIST), counted(at.d, home, WARLORD)), (0, 0));
    }
}

#[test]
fn a_rivals_garrison_of_half_the_army_counts_for_tactician_under_15_percent_lost() {
    for (seed, guard, lost, wins) in array![
        (618_felt252, HALF, 4_200_u128, 1_u128), (619, HALF, 4_500, 0), (620, HALF - 3, 4_200, 0),
    ] {
        let at = rivals(seed);
        let (home, rival_home) = (home_of(at.d, at.hunter), home_of(at.d, at.prey));
        let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
        ready(at.rival, at.prey, guard, FIXTURE_START);
        let held = seize(at.rival, at.prey, mine, 1);
        assert_eq!((holding(at.d, mine), garrisoned(at.d, held)), (2, whole(guard)));
        ready_to_execute(at.d, at.hunter, guard / 3 - lost);
        applied(at.d, at.game_id, fight(at.hunter, mine), FIXTURE_START);
        assert_eq!(left(at.d, at.hunter), whole(ARMY - lost));
        assert_eq!((holding(at.d, mine), garrisoned(at.d, held)), (1, 0));
        assert_eq!(counted(at.d, home, TACTICIAN), wins);
        assert_eq!((counted(at.d, home, DUELIST), counted(at.d, home, WARLORD)), (1, whole(10_000)));
        assert_eq!(counted(at.d, rival_home, WARLORD), whole(lost));
        assert_eq!((counted(at.d, rival_home, DUELIST), counted(at.d, rival_home, TACTICIAN)), (0, 0));
    }
}

#[test]
fn two_armies_that_fall_in_one_hit_have_each_beaten_the_other_and_neither_is_a_tactician() {
    let at = rivals(621);
    let (home, rival_home) = (home_of(at.d, at.hunter), home_of(at.d, at.prey));
    let place = RealmSlotKey { game_id: at.game_id, structure_id: home.entity_id, slot: 1 };
    let twin = ExplorerKey { game_id: at.game_id, explorer_id: slot_army(at.d, place) };
    descend(at.d, twin, FIXTURE_START);
    stand(at.d, twin, crate::geometry::neighbor(army(at.d, at.hunter).coord, 0));
    applied(at.d, at.game_id, Command::ChooseOath(waiting_oath(at.d, at.hunter, crate::oaths::TWINS)), FIXTURE_START);
    for key in array![at.hunter, at.prey] {
        give_power(at.d, key, VeilBossKind::Basilisk, 30, true);
    }
    ready(at.d, twin, 12_000, FIXTURE_START);
    ready(at.d, at.hunter, 1_000, FIXTURE_START);
    ready(at.rival, at.prey, 2_100, FIXTURE_START);
    attack(at.d, at.hunter, at.prey);
    assert_fallen(at.d, at.hunter);
    assert_fallen(at.d, at.prey);
    assert_eq!((counted(at.d, home, DUELIST), counted(at.d, rival_home, DUELIST)), (1, 1));
    assert_eq!((counted(at.d, home, WARLORD), counted(at.d, rival_home, WARLORD)), (whole(2_100), whole(1_000)));
    assert_eq!((counted(at.d, home, TACTICIAN), counted(at.d, rival_home, TACTICIAN)), (0, 0));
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
    ready_to_execute(d, key, HALF_HITS_FOR);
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
    ready(d, key, RAIDERS, now);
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
        ready(d, key, RAIDERS, FIXTURE_START);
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

fn next_day(d: Deployment, home: ResourceKey) -> u64 {
    let now = day_start(d, home.game_id, 1);
    let nudge = crate::names::SetEntityName { entity_id: home.entity_id, name: 'nudge' };
    let mut plays = 0_u8;
    while !interact_with_state(d.games, || crate::logic::deep_sites::is_ready(home.game_id, 1)) {
        assert!(plays < 64, "the Deep does not open its next day");
        applied(d, home.game_id, Command::SetEntityName(nudge), now);
        plays += 1;
    }
    now
}

fn back_beside(realm: Realm, target: ResourceKey, direction: u8, now: u64) -> ExplorerKey {
    let key = mustered(realm, now);
    descend(realm.d, key, now);
    beside(realm.d, key, target, direction);
    key
}

#[test]
fn a_structure_counts_for_two_realms_on_one_day_once_each_and_again_the_next_day() {
    let (d, game_id) = super::deep_shadow::game(1);
    let (rival, friend) = (player(d, 62200), player(d, 62201));
    let first = deployed(d, game_id, 1, 1000);
    let second = deployed(rival, game_id, 2, 1000);
    let third = deployed(friend, game_id, 1, 1000);
    let (home, rival_home, friend_home) = (home_of(d, first), home_of(d, second), home_of(d, third));
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    let held = || (counted(d, home, RAIDER), counted(d, rival_home, RAIDER), counted(d, friend_home, RAIDER));
    for (direction, owner, key) in array![(0_u8, d, first), (1, rival, second), (2, friend, third)] {
        beside(owner, key, mine, direction);
        ready(owner, key, RAIDERS, FIXTURE_START);
    }

    wound_beast(d, mine, 0);
    take(rival, second, mine, FIXTURE_START);
    assert_eq!((holding(d, mine), held()), (2, (0, 0, 0)));
    let now = wait(d, home, FIXTURE_START, 60);
    take(d, first, mine, now);
    assert_eq!((holding(d, mine), held()), (1, (1, 0, 0)));
    let now = wait(d, home, now, 60);
    take(rival, second, mine, now);
    assert_eq!((holding(d, mine), held()), (2, (1, 1, 0)));
    let now = wait(d, home, now, 60);
    take(friend, third, mine, now);
    assert_eq!((holding(d, mine), held()), (1, (1, 1, 1)));
    assert_eq!(interact_with_state(d.games, || crate::logic::glory::day(game_id, now)), 0);

    let now = next_day(d, home);
    assert_eq!(holding(d, mine), 0);
    let first = back_beside(Realm { d, home, aspect: 1 }, mine, 0, now);
    take(d, first, mine, now);
    assert_eq!((holding(d, mine), held()), (1, (1, 1, 1)));
    let now = wait(d, home, now, 60);
    let second = back_beside(Realm { d: rival, home: rival_home, aspect: 2 }, mine, 1, now);
    take(rival, second, mine, now);
    assert_eq!((holding(d, mine), held()), (2, (1, 2, 1)));
    let now = wait(d, home, now, 60);
    take(d, first, mine, now);
    assert_eq!((holding(d, mine), held()), (1, (2, 2, 1)));
    assert_eq!(interact_with_state(d.games, || crate::logic::glory::day(game_id, now)), 1);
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
