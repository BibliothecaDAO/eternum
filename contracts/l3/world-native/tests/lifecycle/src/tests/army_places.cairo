use snforge_std::{interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::day_start;
use world_test_support::tests::resource_commands::{execute_in_game, fund_troops};
use crate::army_relics::{ArmyRelicEffectKey, RelicKind};
use crate::commands::{Command, CreateExplorer};
use crate::progression::ArmyProgress;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlot, RealmSlotKey, TroopType};
use super::army_activity::{army, found, kill, slot_army};
use super::deep_sites::{applied, claim, deployed, garrison, site, slot};
use super::deep_ticks::{gift_relic, guard_oaths, other_army, waiting_oath};

const NOON: u64 = FIXTURE_START + 120;

fn realm(seed: felt252) -> (Deployment, ResourceKey) {
    let (d, game_id) = super::aspects::setup_aspects(seed);
    (d, ResourceKey { game_id, entity_id: found(d, game_id, 1) })
}

fn place(home: ResourceKey, index: u8) -> RealmSlotKey {
    RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot: index }
}

fn row(d: Deployment, key: RealmSlotKey) -> RealmSlot {
    interact_with_state(d.games, || crate::logic::slot_rows::read(key).unwrap())
}

fn standing(d: Deployment, key: RealmSlotKey) -> ExplorerKey {
    ExplorerKey { game_id: key.game_id, explorer_id: slot_army(d, key) }
}

fn progress(d: Deployment, key: ExplorerKey) -> ArmyProgress {
    interact_with_state(d.games, || crate::logic::progression::require(key))
}

fn full_bar(d: Deployment, key: ExplorerKey) -> u64 {
    let troops = army(d, key).troops;
    interact_with_state(
        d.games,
        || crate::logic::progression::stamina_max(
            key, troops.category, troops.tier, crate::balance::rules::TROOP_STAMINA_CONFIG,
        ),
    )
}

fn deploy(d: Deployment, home: ResourceKey, kind: TroopType, index: u8, direction: u8, at: u64) -> bool {
    fund_troops(d, home, crate::troops::troop_resource(kind, 0), RESOURCE_PRECISION);
    let command = Command::CreateExplorer(
        CreateExplorer {
            structure_id: home.entity_id,
            slot: index,
            direction,
            category: kind.into(),
            tier: 0,
            amount: RESOURCE_PRECISION,
        },
    );
    execute_in_game(d, home.game_id, command, at)
}

fn refusal(d: Deployment, home: ResourceKey, kind: TroopType, index: u8, at: u64) -> ByteArray {
    let mut events = spy_events();
    assert!(!deploy(d, home, kind, index, 3, at));
    world_test_support::tests::play_fixture::rejection(ref events, d.games).reason
}

fn delete(d: Deployment, key: ExplorerKey, at: u64) {
    let command = Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(key.explorer_id));
    applied(d, key.game_id, command, at);
}

fn swear(d: Deployment, key: ExplorerKey, oath: u8) -> u16 {
    applied(d, key.game_id, Command::ChooseOath(waiting_oath(d, key, oath)), FIXTURE_START);
    crate::oaths::bit(oath)
}

fn count_refill(d: Deployment, key: ExplorerKey) {
    interact_with_state(
        d.games,
        || crate::logic::slot_rows::take_refill(
            key, crate::troops::ExplorerRecordTrait::into_record(crate::logic::troops::explorer(key).unwrap()),
        ),
    );
}

fn assert_emptied_with(d: Deployment, key: RealmSlotKey, oaths: u16) {
    let left = row(d, key);
    assert_eq!((left.explorer_id, left.stamina.amount, left.oaths), (0, 0, oaths));
}

fn assert_starts_afresh(d: Deployment, key: RealmSlotKey) {
    let held = row(d, key);
    let explorer = standing(d, key);
    assert_eq!(held.stamina.amount, full_bar(d, explorer));
    assert_eq!((held.refills, held.oaths), (0, 0));
    assert_eq!(progress(d, explorer).oaths, 0);
}

#[test]
fn a_settlement_fields_two_armies_of_any_kind_and_a_taken_place_refuses_every_kind() {
    let (d, home) = realm(7801);
    let most = crate::troops::armies_at_level(crate::balance::rules::TROOP_LIMIT_CONFIG, 0).try_into().unwrap();
    for kind in array![TroopType::Knight, TroopType::Paladin, TroopType::Archer] {
        assert_eq!(refusal(d, home, kind, 0, NOON), "army slot occupied");
        assert_eq!(refusal(d, home, kind, most, NOON), "army slot beyond allowance");
    }
    delete(d, standing(d, place(home, 1)), NOON);
    assert!(deploy(d, home, TroopType::Archer, 1, 1, NOON));
    assert_eq!(army(d, standing(d, place(home, 0))).troops.category, TroopType::Knight);
    assert_eq!(army(d, standing(d, place(home, 1))).troops.category, TroopType::Archer);
    assert_eq!(refusal(d, home, TroopType::Knight, 1, NOON), "army slot occupied");
}

#[test]
fn archers_take_a_fallen_knight_place_at_zero_with_its_oaths_and_refills_but_no_relics() {
    let (d, home) = realm(7802);
    world_test_support::tests::play_fixture::raise_army_cap(d, home, 3);
    let key = place(home, 0);
    let knights = standing(d, key);
    let oaths = swear(d, knights, crate::oaths::POWER);
    gift_relic(d, knights, 970120, RelicKind::Blade, 2, true);
    count_refill(d, knights);
    waiting_oath(d, knights, crate::oaths::GIANTS);
    kill(d, home.game_id, knights);
    assert_emptied_with(d, key, oaths);

    assert!(deploy(d, home, TroopType::Archer, 0, 0, FIXTURE_START));
    let archers = standing(d, key);
    assert_eq!(army(d, archers).troops.category, TroopType::Archer);
    let held = row(d, key);
    assert_eq!((held.stamina.amount, held.refills, held.oaths), (0, 1, 0));
    assert_eq!((progress(d, archers).oaths, progress(d, archers).oath_pick), (oaths, 0));
    let blade = ArmyRelicEffectKey { game_id: home.game_id, explorer_id: archers.explorer_id, kind: RelicKind::Blade };
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(blade)).is_none());

    assert!(deploy(d, home, TroopType::Archer, 2, 2, FIXTURE_START));
    assert_starts_afresh(d, place(home, 2));
}

#[test]
fn a_place_starts_afresh_the_next_day_after_a_late_fall_and_after_an_army_that_lived() {
    let (d, home) = realm(7803);
    let (fallen, lived) = (place(home, 0), place(home, 1));
    let tomorrow = day_start(d, home.game_id, 1);
    for (key, oath) in array![(fallen, crate::oaths::TITANS), (lived, crate::oaths::POWER)] {
        swear(d, standing(d, key), oath);
        count_refill(d, standing(d, key));
    }
    delete(d, standing(d, fallen), tomorrow - 60);
    assert_emptied_with(d, fallen, crate::oaths::bit(crate::oaths::TITANS));

    assert!(deploy(d, home, TroopType::Archer, 0, 0, tomorrow));
    assert!(deploy(d, home, TroopType::Paladin, 1, 1, tomorrow));
    assert_starts_afresh(d, fallen);
    assert_starts_afresh(d, lived);
}

#[test]
fn titans_kept_on_a_place_raises_the_next_maximum_without_giving_stamina_again() {
    let (d, home) = realm(7804);
    let key = place(home, 0);
    let plain = full_bar(d, standing(d, key));
    swear(d, standing(d, key), crate::oaths::TITANS);
    kill(d, home.game_id, standing(d, key));
    assert!(deploy(d, home, TroopType::Knight, 0, 0, FIXTURE_START));
    assert_eq!(full_bar(d, standing(d, key)), plain + crate::oaths::TITANS_STAMINA.into());
    assert_eq!(row(d, key).stamina.amount, 0);
}

#[test]
fn an_army_emptied_into_another_leaves_its_oaths_on_its_place() {
    let (d, home) = realm(7805);
    let (emptied, joined) = (standing(d, place(home, 0)), standing(d, place(home, 1)));
    let oaths = swear(d, emptied, crate::oaths::POWER);
    let troops = army(d, emptied).troops.count / RESOURCE_PRECISION;
    super::deep_sites::transfer(d, home.game_id, emptied.explorer_id, joined.explorer_id, troops);
    assert_emptied_with(d, place(home, 0), oaths);
    assert_eq!(progress(d, joined).oaths, 0);
}

#[test]
fn a_deep_guard_that_takes_the_oaths_leaves_none_on_the_place_and_one_that_does_not_leaves_them_there() {
    let (d, game_id) = super::aspects::setup_aspects(7806);
    let seated = deployed(d, game_id, 1, 400);
    let home = ResourceKey { game_id, entity_id: army(d, seated).owner };
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let held = slot(target, 0);
    let vitriol = swear(d, seated, crate::oaths::VITRIOL);
    claim(d, seated, target, 0);
    applied(d, game_id, garrison(d, seated, held, army(d, seated).troops.count), FIXTURE_START);
    assert_eq!(guard_oaths(d, held), vitriol);
    assert_emptied_with(d, place(home, 0), 0);

    let joining = other_army(d, game_id, home.entity_id);
    super::deep_sites::beside(d, joining, target, 1);
    let power = swear(d, joining, crate::oaths::POWER);
    applied(d, game_id, garrison(d, joining, held, army(d, joining).troops.count), FIXTURE_START);
    assert_eq!(guard_oaths(d, held), vitriol);
    assert_emptied_with(d, place(home, 1), power);
}

fn choose(d: Deployment, key: ExplorerKey, oath: u8, at: u64) -> Option<ByteArray> {
    let command = Command::ChooseOath(waiting_oath(d, key, oath));
    let mut events = spy_events();
    if execute_in_game(d, key.game_id, command, at) {
        None
    } else {
        Some(world_test_support::tests::play_fixture::rejection(ref events, d.games).reason)
    }
}

fn assert_held_elsewhere(d: Deployment, key: ExplorerKey, oath: u8) {
    assert_eq!(choose(d, key, oath, FIXTURE_START), Some("oath already held"));
    assert_eq!(crate::oaths::card(progress(d, key).oath_pick, 0), oath);
    assert_eq!(progress(d, key).oaths, 0);
}

fn hold(d: Deployment, key: ExplorerKey, oaths: u16) {
    interact_with_state(
        d.games,
        || {
            let held = crate::logic::progression::require(key);
            crate::logic::progression::write(key, ArmyProgress { oaths, ..held });
        },
    );
}

fn offered(d: Deployment, key: ExplorerKey, seed: u256) -> u16 {
    let coord = army(d, key).coord;
    interact_with_state(
        d.games,
        || {
            let waiting = crate::logic::progression::require(key);
            crate::logic::progression::write(key, ArmyProgress { oath_pick: 0, ..waiting });
            crate::logic::oaths::offer(key, coord, seed);
            crate::logic::progression::require(key).oath_pick
        },
    )
}

fn shown(pick: u16) -> u16 {
    crate::oaths::bit(crate::oaths::card(pick, 0))
        | crate::oaths::bit(crate::oaths::card(pick, 1))
        | crate::oaths::bit(crate::oaths::card(pick, 2))
}

#[test]
fn an_oath_two_open_picks_show_goes_to_the_first_and_stays_taken_after_its_army_falls_until_the_next_day() {
    let (d, home) = realm(7807);
    let (first, second) = (standing(d, place(home, 0)), standing(d, place(home, 1)));
    waiting_oath(d, second, crate::oaths::POWER);
    swear(d, first, crate::oaths::POWER);
    assert_held_elsewhere(d, second, crate::oaths::POWER);
    kill(d, home.game_id, first);
    assert_held_elsewhere(d, second, crate::oaths::POWER);
    assert!(choose(d, second, crate::oaths::SKILL, FIXTURE_START).is_none());

    let tomorrow = day_start(d, home.game_id, 1);
    assert!(deploy(d, home, TroopType::Knight, 1, 1, tomorrow));
    let next = standing(d, place(home, 1));
    assert!(choose(d, next, crate::oaths::POWER, tomorrow).is_none());
    assert_eq!(progress(d, next).oaths, crate::oaths::bit(crate::oaths::POWER));
}

#[test]
fn an_oath_a_deep_guard_holds_is_neither_chosen_nor_offered_to_its_realm() {
    let (d, game_id) = super::aspects::setup_aspects(7808);
    let seated = deployed(d, game_id, 1, 400);
    let home = ResourceKey { game_id, entity_id: army(d, seated).owner };
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let other = standing(d, place(home, 1));
    let power = swear(d, seated, crate::oaths::POWER);
    claim(d, seated, target, 0);
    applied(d, game_id, garrison(d, seated, slot(target, 0), army(d, seated).troops.count), FIXTURE_START);
    assert_eq!(guard_oaths(d, slot(target, 0)), power);
    assert_held_elsewhere(d, other, crate::oaths::POWER);
    for seed in 1_u8..20 {
        assert_eq!(shown(offered(d, other, seed.into())) & power, 0);
    }
}

#[test]
fn a_pick_offers_and_rerolls_only_what_the_realm_does_not_hold() {
    let (d, home) = realm(7809);
    let (holder, picker) = (standing(d, place(home, 0)), standing(d, place(home, 1)));
    let (skill, fox) = (crate::oaths::bit(crate::oaths::SKILL), crate::oaths::bit(crate::oaths::FOX));
    hold(d, holder, 65535 ^ skill ^ fox);
    for seed in 1_u8..10 {
        assert_eq!(shown(offered(d, picker, seed.into())), skill | fox);
    }
    hold(d, holder, 65535 ^ skill);
    assert_eq!(shown(offered(d, picker, 1)), skill);
    hold(d, holder, 65535);
    assert_eq!(offered(d, picker, 1), 0);

    let rage = crate::oaths::bit(crate::oaths::RAGE);
    hold(d, holder, 65535 ^ skill ^ fox ^ rage);
    let pick = waiting_oath(d, picker, crate::oaths::POWER).expected_pick;
    interact_with_state(
        d.games,
        || {
            let elsewhere = crate::logic::slot_rows::oaths_held_elsewhere(picker, home.entity_id);
            let rerolled = crate::oaths::reroll(
                crate::logic::progression::require(picker),
                elsewhere,
                crate::oaths::RerollOath { explorer_id: picker.explorer_id, expected_pick: pick, index: 0 },
                1,
            );
            assert_eq!(crate::oaths::card(rerolled.oath_pick, 0), crate::oaths::SKILL);
        },
    );
}
