use snforge_std::interact_with_state;
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::day_start;
use world_test_support::tests::resource_commands::grant;
use crate::army_relics::RelicKind;
use crate::boss_powers::{PowerEffects, PowerEffectsKey};
use crate::combat_actions::AttackExplorer;
use crate::commands::Command;
use crate::discovery::Discovery;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlotKey, TroopType};
use crate::veil_boss::VeilBossKind;
use super::ambush::swell;
use super::army_activity::{army, muster, player, slot_army};
use super::deep_shadow::{NOW, Realm, army_in, mustered};
use super::deep_sites::{
    applied, beside, deployed, descend, fill_stamina, garrisoned, holder, land_in_hollow, poison_under, ring_of, seize,
    site,
};
use super::deep_ticks::{advance, gift_relic, waiting_oath};
use super::expedition_spires::stand;
use super::the_dark::{explore, out};
use super::veil_boss::{
    RING_TWO, Veil, beat_beast, boss, draw_kind, fight, guard_troops, kill_boss, landed_before, place_beast, recruit,
    rest, second_expedition,
};

#[derive(Copy, Drop)]
pub struct Rivals {
    pub d: Deployment,
    pub rival: Deployment,
    pub game_id: u32,
    pub hunter: ExplorerKey,
    pub prey: ExplorerKey,
}

fn full_bar() -> u64 {
    crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_knight_max.into()
}

fn attack_stamina() -> u64 {
    crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_attack_req.into()
}

pub fn whole(troops: u128) -> u128 {
    troops * RESOURCE_PRECISION
}

pub fn rivals(seed: felt252) -> Rivals {
    let (d, game_id) = super::aspects::setup_aspects(seed);
    let rival = player(d, seed + 1);
    let hunter = deployed(d, game_id, 1, 1000);
    let prey = deployed(rival, game_id, 2, 1000);
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    beside(d, hunter, mine, 0);
    beside(rival, prey, mine, 1);
    Rivals { d, rival, game_id, hunter, prey }
}

fn day_of(d: Deployment, key: ExplorerKey) -> u64 {
    interact_with_state(d.games, || crate::logic::army_days::require(key))
}

pub fn give_power(d: Deployment, key: ExplorerKey, kind: VeilBossKind, points: u8, beaten: bool) {
    let home = ResourceKey { game_id: key.game_id, entity_id: army(d, key).owner };
    let day = day_of(d, key);
    draw_kind(d, home, day, kind);
    interact_with_state(
        d.games,
        || crate::state::write()
            .map_rules
            .veil_bosses
            .write((home.game_id, home.entity_id, day), (home.entity_id, beaten, points, 0)),
    );
}

pub fn effects(d: Deployment, key: ExplorerKey) -> PowerEffects {
    carried(d, PowerEffectsKey { game_id: key.game_id, entity_id: key.explorer_id, slot: 0 })
}

pub fn carried(d: Deployment, key: PowerEffectsKey) -> PowerEffects {
    interact_with_state(d.games, || crate::logic::boss_powers::read(key))
}

pub fn ready(d: Deployment, key: ExplorerKey, count: u128, now: u64) {
    swell(d, key, TroopType::Knight, count);
    let home = ResourceKey { game_id: key.game_id, entity_id: army(d, key).owner };
    let day = day_of(d, key);
    interact_with_state(d.games, || crate::logic::deep_shadow::went_down(home, day, whole(count)));
    fill_stamina(d, key, now);
}

fn stamina_of(d: Deployment, key: ExplorerKey) -> u64 {
    let stored = army(d, key);
    let resolved = interact_with_state(d.games, || crate::logic::army_slot_storage::resolve(key, stored, None));
    crate::stamina::StaminaSourceTrait::inline(resolved.troops.stamina).amount
}

pub fn left(d: Deployment, key: ExplorerKey) -> u128 {
    army(d, key).troops.count
}

fn remaining(d: Deployment, key: ExplorerKey) -> u128 {
    interact_with_state(d.games, || crate::logic::troops::explorer(key)).map(|row| row.troops.count).unwrap_or(0)
}

pub fn attack(d: Deployment, attacker: ExplorerKey, defender: ExplorerKey) {
    attack_at(d, attacker, defender, FIXTURE_START);
}

fn attack_at(d: Deployment, attacker: ExplorerKey, defender: ExplorerKey, now: u64) {
    let command = AttackExplorer {
        attacker_id: attacker.explorer_id, defender_id: defender.explorer_id, steal_resources: array![].span(),
    };
    applied(d, attacker.game_id, Command::Battle(command), now);
}

pub fn duel(at: Rivals, hunter: u128, prey: u128) -> (u128, u128) {
    ready(at.d, at.hunter, hunter, FIXTURE_START);
    ready(at.rival, at.prey, prey, FIXTURE_START);
    attack(at.d, at.hunter, at.prey);
    (whole(hunter) - remaining(at.d, at.hunter), whole(prey) - remaining(at.d, at.prey))
}

pub fn interval(d: Deployment, game_id: u32) -> u64 {
    crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds
}

fn next_tick(d: Deployment, game_id: u32, now: u64) -> u64 {
    let interval = interval(d, game_id);
    (now / interval + 1) * interval
}

#[test]
fn a_realm_that_has_not_beaten_its_boss_has_no_power() {
    for kind in crate::veil_boss::VEIL_BOSS_KINDS.span() {
        let at = rivals(301);
        give_power(at.d, at.hunter, *kind, 30, false);
        assert_eq!(duel(at, 10_000, 30_000), (whole(10_000), whole(5_000)));
        assert_eq!(effects(at.d, at.prey), Default::default());
        assert_eq!(stamina_of(at.d, at.prey), full_bar());
    }
}

fn set_effects(d: Deployment, key: ExplorerKey, effects: PowerEffects) {
    interact_with_state(
        d.games,
        || crate::state::write()
            .troops
            .power_effects
            .write((key.game_id, key.explorer_id, 0), starknet::storage_access::StorePacking::pack(effects)),
    );
}

#[test]
fn venom_adds_to_the_poison_of_the_deep_and_only_a_larger_one_replaces_it() {
    for (prior, points) in array![(10_u8, 30_u8), (30, 10)] {
        let at = rivals(303);
        let tick = FIXTURE_START / interval(at.d, at.game_id);
        set_effects(at.d, at.prey, PowerEffects { venom: prior, venom_tick: tick, ..Default::default() });
        give_power(at.d, at.hunter, VeilBossKind::Hydra, points, true);
        duel(at, 10_000, 30_000);
        assert_eq!(effects(at.d, at.prey), PowerEffects { venom: 30, venom_tick: tick, ..Default::default() });
        assert_eq!(effects(at.d, at.hunter), Default::default());
        let before = left(at.d, at.prey);
        let poison = poison_under(at.d, at.prey);
        let first = next_tick(at.d, at.game_id, FIXTURE_START);
        advance(at.rival, at.prey, 1, first + interval(at.d, at.game_id));
        assert_eq!(left(at.d, at.prey), before - 2 * (poison + whole(30)));
    }
}

#[test]
fn drain_takes_ten_or_thirty_stamina_from_a_rival() {
    for points in array![10_u8, 30] {
        let at = rivals(305);
        give_power(at.d, at.hunter, VeilBossKind::Kappa, points, true);
        duel(at, 10_000, 30_000);
        assert_eq!(stamina_of(at.d, at.prey), full_bar() - points.into());
    }
}

#[test]
fn a_charmed_army_deals_less_to_a_beast() {
    for (points, dealt) in array![(10_u8, 9_500_u128), (30, 8_500)] {
        let at = rivals(307);
        let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
        give_power(at.d, at.hunter, VeilBossKind::Kitsune, points, true);
        duel(at, 10_000, 30_000);
        assert_eq!(effects(at.d, at.prey), PowerEffects { charm: points, ..Default::default() });
        ready(at.rival, at.prey, 20_000, FIXTURE_START);
        super::deep_sites::wound_beast(at.d, mine, 60_000);
        applied(at.rival, at.game_id, super::deep_sites::fight(at.prey, mine), FIXTURE_START);
        assert_eq!(super::deep_sites::beast(at.d, mine), whole(60_000 - dealt));
    }
}

#[test]
fn inferno_grows_in_melee_and_resets_after_the_kill() {
    for (points, survivors) in array![(10_u8, 2_069_u128), (30, 3_562)] {
        let at = rivals(309);
        give_power(at.d, at.hunter, VeilBossKind::Wyvern, points, true);
        assert_eq!(duel(at, 30_000, 30_000), (whole(30_000 - survivors), whole(30_000)));
        assert_eq!(effects(at.d, at.hunter), Default::default());
    }
}

#[test]
fn execution_kills_a_rival_whole_from_its_share_and_not_one_troop_earlier() {
    for (points, enough, extra) in array![(10_u8, 18_000_u128, 501_u128), (30, 14_000, 1501)] {
        for (army, lost) in array![(enough, 5_000_u128), (enough - 2, 5_000 + extra)] {
            let at = rivals(311);
            give_power(at.d, at.hunter, VeilBossKind::Basilisk, points, true);
            assert_eq!(duel(at, army, 10_000), (whole(lost), whole(10_000)));
        }
    }
}

#[test]
fn a_shield_takes_a_rivals_hit_and_leaves_poison_to_the_troops() {
    let at = rivals(313);
    give_power(at.d, at.hunter, VeilBossKind::Ammit, 10, true);
    let home = army(at.d, at.hunter).owner;
    interact_with_state(at.d.games, || crate::logic::boss_powers::fill_army_shield(at.hunter, home, whole(10_000)));
    assert_eq!(effects(at.d, at.hunter), PowerEffects { shield: whole(1_000), ..Default::default() });
    ready(at.d, at.hunter, 10_000, FIXTURE_START);
    ready(at.rival, at.prey, 1_500, FIXTURE_START);
    attack(at.d, at.hunter, at.prey);
    assert_eq!((left(at.d, at.hunter), effects(at.d, at.hunter).shield), (whole(10_000), whole(250)));
    let poison = poison_under(at.d, at.hunter);
    advance(at.d, at.hunter, 0, next_tick(at.d, at.game_id, FIXTURE_START));
    assert_eq!(left(at.d, at.hunter), whole(10_000) - poison);
    assert_eq!(effects(at.d, at.hunter).shield, whole(250));
}

fn at_points(scale: u8, kind: VeilBossKind, points: u8) -> Veil {
    let veil = landed_before(scale, Some(kind));
    assert_eq!(boss(veil).kind, kind);
    grow(veil, points);
    veil
}

fn grow(veil: Veil, points: u8) {
    let grown = points - boss(veil).points;
    if grown != 0 {
        let troops = grown.into() * crate::balance::expeditions::VEIL_BOSS_TROOPS_PER_POINT.into();
        beat_beast(veil, 0, RING_TWO, troops);
    }
    assert_eq!(boss(veil).points, points);
}

fn boss_slot(veil: Veil) -> PowerEffectsKey {
    PowerEffectsKey { game_id: veil.home.game_id, entity_id: boss(veil).site_id, slot: 0 }
}

fn face(veil: Veil, target: u64, army_count: u128, target_count: u128) -> (u128, u128) {
    let d = veil.expedition.d;
    let key = veil.expedition.key;
    swell(d, key, TroopType::Knight, army_count);
    super::deep_sites::wound_beast(d, ResourceKey { entity_id: target, ..veil.home }, target_count);
    let from = if target == boss(veil).site_id {
        out(veil.center, 0, 1)
    } else {
        out(veil.center, 1, RING_TWO + 1)
    };
    fight(veil, target, from, army_count);
    (whole(army_count) - remaining(d, key), whole(target_count) - guard_troops(veil, target))
}

fn beast_apart(veil: Veil) -> u64 {
    let d = veil.expedition.d;
    let id = place_beast(d, veil.home, out(veil.center, 1, RING_TWO), 1_000, veil.now);
    let slot = GuardKey { game_id: veil.home.game_id, structure_id: id, slot: 0 };
    interact_with_state(
        d.games,
        || {
            let mut guard = crate::logic::guards::guard(slot);
            guard.troops.category = TroopType::Knight;
            crate::logic::guards::GuardState::save(slot, guard);
        },
    );
    id
}

fn touch(veil: Veil, distance: u32, now: u64) {
    let d = veil.expedition.d;
    stand(d, veil.expedition.key, out(veil.center, 2, distance));
    fill_stamina(d, veil.expedition.key, now);
    explore(d, veil.expedition.key, 2, Discovery::None, now);
}

fn a_boss_poisons(scale: u8, points: u8) {
    let veil = at_points(scale, VeilBossKind::Hydra, points);
    let d = veil.expedition.d;
    let key = veil.expedition.key;
    let game_id = veil.home.game_id;
    face(veil, boss(veil).site_id, 18_000, 9_000);
    let interval = interval(d, game_id);
    assert_eq!(effects(d, key), PowerEffects { venom: points, venom_tick: veil.now / interval, ..Default::default() });
    let hurt = left(d, key);
    let mut now = next_tick(d, game_id, veil.now) + 2 * interval;
    touch(veil, 3, now);
    assert_eq!(left(d, key), hurt - 3 * whole(points.into()));

    if scale == 1 {
        gift_relic(d, key, RelicKind::Antidote, 1, true);
        let hurt = left(d, key);
        now += interval;
        touch(veil, 5, now);
        let eased = core::cmp::max(whole(points.into()), whole(20)) - whole(20);
        assert_eq!(left(d, key), hurt - eased);
    }

    applied(d, game_id, Command::ChooseOath(waiting_oath(d, key, crate::oaths::VITRIOL)), now);
    let hurt = left(d, key);
    touch(veil, 7, now + 3 * interval);
    assert_eq!(left(d, key), hurt);
}

#[test]
fn the_living_hydra_poisons_ten_troops_a_minute_until_vitriol_or_antidote_stops_it() {
    a_boss_poisons(1, 10);
}

#[test]
fn the_living_hydra_at_its_last_point_poisons_thirty_troops_a_minute() {
    a_boss_poisons(1, 30);
}

#[test]
fn venom_takes_its_troops_each_tick_in_a_game_twelve_times_as_fast() {
    for points in array![10_u8, 30] {
        a_boss_poisons(12, points);
    }
}

#[test]
fn venom_alone_kills_an_army_in_the_veil() {
    let veil = at_points(1, VeilBossKind::Hydra, 10);
    let d = veil.expedition.d;
    let key = veil.expedition.key;
    face(veil, boss(veil).site_id, 27, 14);
    let context = crate::commands::ExecutionContext {
        timestamp: next_tick(d, veil.home.game_id, veil.now) + interval(d, veil.home.game_id),
        ..crate::tests::context(d.games, veil.home.game_id),
    };
    let stored = army(d, key);
    assert_eq!(stored.troops.count, whole(20));
    assert!(interact_with_state(d.games, || crate::logic::deep_armies::is_dead(key, stored, context)));
    let settled = interact_with_state(d.games, || crate::logic::deep_armies::settle(key, stored, context));
    assert_eq!(settled.troops.count, 0);
    assert!(interact_with_state(d.games, || crate::logic::troops::explorer(key)).is_none());
    assert_eq!(effects(d, key), Default::default());
}

#[test]
fn venom_leaves_one_troop_to_a_beast_so_that_a_hit_takes_its_site() {
    let veil = at_points(1, VeilBossKind::Hydra, 10);
    let d = veil.expedition.d;
    kill_boss(veil);
    let beast = beast_apart(veil);
    face(second_expedition(veil), beast, 66, 133);
    assert_eq!(guard_troops(veil, beast), whole(100));
    let slot = GuardKey { game_id: veil.home.game_id, structure_id: beast, slot: 0 };
    let tick = veil.now / interval(d, veil.home.game_id);
    for (minutes, troops) in array![(5_u64, 50_u128), (30, 1)] {
        let settled = interact_with_state(d.games, || crate::logic::boss_powers::settle_guard(slot, tick + minutes));
        assert_eq!(settled.troops.count, whole(troops));
    }
    fight(veil, beast, out(veil.center, 1, RING_TWO + 1), 30);
    assert!(super::veil_boss::site(veil, beast).clear.is_some());
    let gone = PowerEffectsKey { game_id: slot.game_id, entity_id: beast, slot: 0 };
    assert_eq!(carried(d, gone), Default::default());
}

#[test]
fn the_living_wyvern_strikes_harder_with_each_melee_round() {
    for (points, survivors) in array![(10_u8, 2_069_u128), (30, 3_562)] {
        let veil = at_points(1, VeilBossKind::Wyvern, points);
        let target = boss(veil).site_id;
        assert_eq!(face(veil, target, 30_000, 30_000), (whole(30_000), whole(30_000 - survivors)));
    }
}

#[test]
fn the_living_kappa_drains_the_army_once_per_battle() {
    for points in array![10_u8, 30] {
        let veil = at_points(1, VeilBossKind::Kappa, points);
        let d = veil.expedition.d;
        let key = veil.expedition.key;
        face(veil, boss(veil).site_id, 30_000, 20_000);
        assert_eq!(stamina_of(d, key), full_bar() - attack_stamina() - points.into());
    }
}

#[test]
fn a_guard_loses_no_stamina_to_drain() {
    let veil = at_points(1, VeilBossKind::Kappa, 30);
    let d = veil.expedition.d;
    let beast = beast_apart(veil);
    let slot = GuardKey { game_id: veil.home.game_id, structure_id: beast, slot: 0 };
    face(second_expedition(veil), beast, 1_000, 30_000);
    let without = interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina);
    kill_boss(veil);
    face(veil, beast, 1_000, 30_000);
    assert_eq!(interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina), without);
}

#[test]
fn an_army_the_living_kitsune_charmed_deals_less_to_a_beast_and_loses_as_much() {
    for (points, dealt) in array![(10_u8, 9_500_u128), (30, 8_500)] {
        let veil = at_points(1, VeilBossKind::Kitsune, points);
        let beast = beast_apart(veil);
        assert_eq!(face(second_expedition(veil), beast, 20_000, 50_000), (whole(20_000), whole(10_000)));
        face(veil, boss(veil).site_id, 30_000, 10_000);
        assert_eq!(
            effects(veil.expedition.d, veil.expedition.key), PowerEffects { charm: points, ..Default::default() },
        );
        assert_eq!(face(veil, beast, 20_000, 50_000), (whole(20_000), whole(dealt)));
    }
}

#[test]
fn the_living_basilisk_kills_all_from_its_share_and_not_one_troop_earlier() {
    for (points, enough, short, extra) in array![
        (10_u8, 24_000_u128, 23_998_u128, 501_u128), (30, 18_666, 18_664, 1_501),
    ] {
        for (guard, lost) in array![(enough, 5_000_u128), (short, 5_000 + extra)] {
            let veil = at_points(1, VeilBossKind::Basilisk, points);
            assert_eq!(face(veil, boss(veil).site_id, 10_000, guard), (whole(10_000), whole(lost)));
        }
    }
}

#[test]
fn the_living_ammit_has_a_shield_that_is_full_again_when_it_grows() {
    let veil = at_points(1, VeilBossKind::Ammit, 10);
    let d = veil.expedition.d;
    let target = boss(veil).site_id;
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(1_000));
    let (_, lost) = face(second_expedition(veil), target, 1_000, 10_000);
    assert_eq!((lost, carried(d, boss_slot(veil)).shield), (0, whole(500)));
    beat_beast(veil, 0, RING_TWO, 20_000);
    assert_eq!(guard_troops(veil, target), whole(30_000));
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(9_000));
}

fn next_army(veil: Veil) -> u64 {
    slot_army(
        veil.expedition.d, RealmSlotKey { game_id: veil.home.game_id, structure_id: veil.home.entity_id, slot: 1 },
    )
}

fn share_of(troops: u128, points: u8) -> u128 {
    troops * points.into() / 100 / RESOURCE_PRECISION * RESOURCE_PRECISION
}

fn ammit_shields_a_realm_until_nightfall(points: u8) {
    let veil = at_points(1, VeilBossKind::Ammit, points);
    let d = veil.expedition.d;
    let game_id = veil.home.game_id;
    let key = veil.expedition.key;
    let second = ExplorerKey { game_id, explorer_id: next_army(veil) };
    assert_eq!(effects(d, key), Default::default());
    kill_boss(veil);
    for each in array![key, second] {
        assert_eq!(effects(d, each).shield, share_of(left(d, each), points));
    }

    world_test_support::tests::play_fixture::raise_army_cap(d, veil.home, 3);
    grant(d, veil.home, crate::resources::WHEAT, whole(3_002));
    for category in array![TroopType::Knight, TroopType::Paladin, TroopType::Archer] {
        grant(d, veil.home, crate::troops::troop_resource(category, 0), whole(2_000));
    }
    stand(d, key, out(veil.center, 0, 1));
    rest(veil, 1_000);
    interact_with_state(d.games, || crate::logic::boss_powers::remove_army(key));
    applied(d, game_id, recruit(veil, key, boss(veil).site_id), veil.now);
    assert_eq!(effects(d, key).shield, share_of(whole(1_001), points));

    applied(d, game_id, muster(veil.home.entity_id, 2, 2, 1_000), veil.now);
    let slot = RealmSlotKey { game_id, structure_id: veil.home.entity_id, slot: 2 };
    let third = ExplorerKey { game_id, explorer_id: slot_army(d, slot) };
    assert_eq!(effects(d, third).shield, whole(10 * points.into()));

    let tomorrow = day_start(d, game_id, veil.expedition.day + 1);
    applied(d, game_id, muster(veil.home.entity_id, 2, 2, 500), tomorrow);
    let fresh = ExplorerKey { game_id, explorer_id: slot_army(d, slot) };
    for gone in array![third, fresh] {
        assert_eq!(effects(d, gone), Default::default());
    }
}

#[test]
fn beating_ammit_at_ten_points_shields_every_army_until_nightfall_and_a_deploy_or_a_reinforce_fills_it() {
    ammit_shields_a_realm_until_nightfall(10);
}

#[test]
fn beating_ammit_at_thirty_points_shields_every_army_until_nightfall_and_a_deploy_or_a_reinforce_fills_it() {
    ammit_shields_a_realm_until_nightfall(30);
}

fn side_by_side(veil: Veil, first: ExplorerKey, second: ExplorerKey) {
    let d = veil.expedition.d;
    stand(d, first, out(veil.center, 3, 4));
    stand(d, second, out(veil.center, 3, 3));
}

fn transfer(veil: Veil, source: ExplorerKey, target: ExplorerKey) {
    let d = veil.expedition.d;
    swell(d, source, TroopType::Knight, 500);
    swell(d, target, TroopType::Knight, 500);
    let command = world_test_support::tests::troop_management::reviewed_transfer(
        d,
        source.game_id,
        crate::troop_management::Army::Explorer(source.explorer_id),
        crate::troop_management::Army::Explorer(target.explorer_id),
        whole(100),
        veil.now,
    );
    applied(d, source.game_id, command, veil.now);
    assert_eq!((left(d, source), left(d, target)), (whole(400), whole(600)));
}

fn ailment(veil: Veil, kind: VeilBossKind, points: u8) -> PowerEffects {
    if kind == VeilBossKind::Kitsune {
        return PowerEffects { charm: points, ..Default::default() };
    }
    let venom_tick = veil.now / interval(veil.expedition.d, veil.home.game_id);
    PowerEffects { venom: points, venom_tick, ..Default::default() }
}

#[test]
fn a_transfer_takes_venom_and_charm_along_and_the_receiver_keeps_the_larger_one() {
    for kind in array![VeilBossKind::Hydra, VeilBossKind::Kitsune] {
        let veil = at_points(1, kind, 10);
        let d = veil.expedition.d;
        let first = veil.expedition.key;
        let second = ExplorerKey { game_id: veil.home.game_id, explorer_id: next_army(veil) };
        let (small, large) = (ailment(veil, kind, 10), ailment(veil, kind, 30));
        let none: PowerEffects = Default::default();

        face(veil, boss(veil).site_id, 1800, 900);
        assert_eq!((effects(d, first), effects(d, second)), (small, none));
        side_by_side(veil, first, second);
        transfer(veil, first, second);
        assert_eq!((effects(d, first), effects(d, second)), (small, small));

        set_effects(d, second, large);
        assert_eq!((effects(d, first), effects(d, second)), (small, large));
        side_by_side(veil, first, second);
        transfer(veil, first, second);
        assert_eq!((effects(d, first), effects(d, second)), (small, large));
        transfer(veil, second, first);
        assert_eq!((effects(d, first), effects(d, second)), (large, large));
    }
}

#[test]
fn a_boss_that_grows_to_thirty_points_has_a_full_shield_of_thirty_percent() {
    let veil = at_points(1, VeilBossKind::Ammit, 25);
    let d = veil.expedition.d;
    let target = boss(veil).site_id;
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(6_250));
    let (_, lost) = face(second_expedition(veil), target, 12_500, 25_000);
    assert_eq!((lost, carried(d, boss_slot(veil)).shield), (0, 0));
    grow(veil, 30);
    assert_eq!((guard_troops(veil, target), carried(d, boss_slot(veil)).shield), (whole(30_000), whole(9_000)));
}

#[test]
fn execution_counts_the_help_of_the_twins() {
    for (points, support) in array![(10_u8, 36_000_u128), (30, 28_000)] {
        let veil = at_points(1, VeilBossKind::Basilisk, points);
        let d = veil.expedition.d;
        let key = veil.expedition.key;
        kill_boss(veil);
        applied(d, key.game_id, Command::ChooseOath(waiting_oath(d, key, crate::oaths::TWINS)), veil.now);
        let twin = ExplorerKey { game_id: key.game_id, explorer_id: next_army(veil) };
        let beast = beast_apart(veil);

        stand(d, twin, out(veil.center, 1, RING_TWO + 2));
        swell(d, twin, TroopType::Knight, support);
        assert_eq!(face(veil, beast, 1_000, 10_000), (0, whole(10_000)));
        assert!(super::veil_boss::site(veil, beast).clear.is_some(), "the beast stands");
    }
}

#[derive(Copy, Drop)]
struct Hunt {
    realm: Realm,
    key: ExplorerKey,
    target: ResourceKey,
    from: crate::troops::Coord,
}

fn in_the_hollow(scale: u8) -> (Realm, ExplorerKey) {
    let (d, game_id) = super::deep_shadow::game(scale);
    let realm = super::deep_shadow::realm(d, game_id, 1);
    let key = army_in(realm, 0);
    land_in_hollow(d, key, NOW);
    (realm, key)
}

fn hunts(realm: Realm, key: ExplorerKey, straggler: u128) -> Array<Hunt> {
    let center = super::deep_shadow::center(realm, 0);
    let id = place_beast(realm.d, realm.home, out(center, 0, 7), straggler, NOW);
    let hunts = array![
        Hunt { realm, key, target: ResourceKey { entity_id: id, ..realm.home }, from: out(center, 0, 8) },
        Hunt { realm, key, target: super::deep_shadow::shadow_site(realm, 0), from: out(center, 0, 1) },
    ];
    for hunt in hunts.span() {
        let slot = guard_of(*hunt);
        interact_with_state(
            realm.d.games,
            || {
                let mut guard = crate::logic::guards::guard(slot);
                guard.troops.category = TroopType::Knight;
                crate::logic::guards::GuardState::save(slot, guard);
            },
        );
    }
    hunts
}

fn guard_of(hunt: Hunt) -> GuardKey {
    GuardKey { game_id: hunt.key.game_id, structure_id: hunt.target.entity_id, slot: 0 }
}

fn effects_on(hunt: Hunt) -> PowerEffects {
    let slot = guard_of(hunt);
    carried(hunt.realm.d, PowerEffectsKey { game_id: slot.game_id, entity_id: slot.structure_id, slot: 0 })
}

fn is_cleared(hunt: Hunt) -> bool {
    interact_with_state(hunt.realm.d.games, || crate::logic::expeditions::expedition_site(hunt.target))
        .unwrap()
        .clear
        .is_some()
}

fn hit(hunt: Hunt, army_count: u128, foe_count: u128) -> (u128, u128) {
    let Hunt { realm, key, target, from } = hunt;
    super::deep_sites::wound_beast(realm.d, target, foe_count);
    stand(realm.d, key, from);
    swell(realm.d, key, TroopType::Knight, army_count);
    fill_stamina(realm.d, key, NOW);
    applied(realm.d, key.game_id, super::deep_sites::fight(key, target), NOW);
    (whole(army_count) - remaining(realm.d, key), whole(foe_count) - super::deep_sites::beast(realm.d, target))
}

fn empower(hunt: Hunt, kind: VeilBossKind, points: u8) {
    let slot = guard_of(hunt);
    interact_with_state(
        hunt.realm.d.games,
        || {
            crate::logic::boss_powers::remove_army(hunt.key);
            crate::logic::boss_powers::remove_guard(slot);
        },
    );
    give_power(hunt.realm.d, hunt.key, kind, points, true);
}

fn the_powers_work_in_the_hollow(scale: u8, points: u8) {
    for kind in crate::veil_boss::VEIL_BOSS_KINDS.span() {
        let (realm, key) = in_the_hollow(scale);
        let d = realm.d;
        let targets = hunts(realm, key, 30_000);
        let second = army_in(realm, 1);
        for hunt in array![Hunt { key: second, ..*targets.at(0) }, *targets.at(1)] {
            empower(hunt, *kind, points);
            match *kind {
                VeilBossKind::Hydra => {
                    hit(hunt, 1_000, 30_000);
                    let venom_tick = NOW / interval(d, key.game_id);
                    assert_eq!(effects_on(hunt), PowerEffects { venom: points, venom_tick, ..Default::default() });
                },
                VeilBossKind::Kitsune => {
                    hit(hunt, 1_000, 30_000);
                    assert_eq!(effects_on(hunt), PowerEffects { charm: points, ..Default::default() });
                },
                VeilBossKind::Kappa => {
                    let slot = guard_of(hunt);
                    let before = interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina);
                    hit(hunt, 1_000, 30_000);
                    assert_eq!(
                        interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina), before,
                    );
                },
                VeilBossKind::Wyvern => {
                    let survivors = if points == 10 {
                        2_069
                    } else {
                        3_562
                    };
                    assert_eq!(hit(hunt, 30_000, 30_000), (whole(30_000 - survivors), whole(30_000)));
                },
                VeilBossKind::Ammit => {
                    interact_with_state(
                        d.games,
                        || crate::logic::boss_powers::fill_army_shield(hunt.key, realm.home.entity_id, whole(30_000)),
                    );
                    let shield = 300 * points.into();
                    assert_eq!(effects(d, hunt.key).shield, whole(shield));
                    assert_eq!(
                        hit(hunt, 30_000, 15_000), (whole(7_500 - core::cmp::min(shield, 7_500)), whole(15_000)),
                    );
                },
                VeilBossKind::Basilisk => {
                    let enough: u128 = 200 * (100 - points.into());
                    assert_eq!(hit(hunt, enough, 10_000), (whole(5_000), whole(10_000)));
                    assert!(is_cleared(hunt), "the foe stands");
                },
            };
        }
    }
}

#[test]
fn every_power_works_on_a_straggler_and_the_deep_shadow_at_ten_points() {
    the_powers_work_in_the_hollow(1, 10);
}

#[test]
fn every_power_works_on_a_straggler_and_the_deep_shadow_at_thirty_points() {
    the_powers_work_in_the_hollow(1, 30);
}

#[test]
fn every_power_works_the_same_in_a_game_twelve_times_as_fast() {
    the_powers_work_in_the_hollow(12, 30);
}

#[test]
fn venom_leaves_one_troop_to_a_straggler_and_to_the_deep_shadow_so_that_a_hit_beats_them() {
    for index in 0..2_usize {
        let (realm, key) = in_the_hollow(1);
        let tick = NOW / interval(realm.d, key.game_id);
        let targets = hunts(realm, army_in(realm, 1), 150);
        let hunt = *targets.at(index);
        empower(hunt, VeilBossKind::Hydra, 10);
        assert_eq!(hit(hunt, 66, 133), (whole(66), whole(33)));
        let slot = guard_of(hunt);
        for (minutes, troops) in array![(5_u64, 50_u128), (30, 1), (60, 1)] {
            let settled = interact_with_state(
                realm.d.games, || crate::logic::boss_powers::settle_guard(slot, tick + minutes),
            );
            assert_eq!(settled.troops.count, whole(troops));
        }
        assert!(!is_cleared(hunt), "poison beat the foe");
        stand(realm.d, key, hunt.from);
        fill_stamina(realm.d, key, NOW);
        applied(realm.d, key.game_id, super::deep_sites::fight(key, hunt.target), NOW);
        assert!(is_cleared(hunt), "the foe stands");
        assert_eq!(effects_on(hunt), Default::default());
    }
}

#[test]
fn venom_adds_to_the_poison_of_a_deep_garrison_and_can_kill_it() {
    let at = rivals(315);
    let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
    let held = seize(at.rival, at.prey, mine, 1);
    super::deep_sites::wound_beast(at.d, mine, 2_500);
    give_power(at.d, at.hunter, VeilBossKind::Hydra, 10, true);
    let home = army(at.d, at.hunter).owner;
    let touch = Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'Poison' });
    ready(at.d, at.hunter, 1_000, FIXTURE_START);
    applied(at.d, at.game_id, super::deep_sites::fight(at.hunter, mine), FIXTURE_START);
    let guard = PowerEffectsKey { game_id: at.game_id, entity_id: held.structure_id, slot: held.slot };
    assert_eq!(carried(at.d, guard).venom, 10);
    let before = garrisoned(at.d, held);
    assert_eq!(before, whole(2_000));
    let first = next_tick(at.d, at.game_id, FIXTURE_START);
    applied(at.d, at.game_id, touch, first);
    assert_eq!(garrisoned(at.d, held), before - ring_of(at.d, mine).poison - whole(10));
    super::deep_sites::wound_beast(at.d, mine, 5);
    applied(at.d, at.game_id, touch, first + interval(at.d, at.game_id));
    assert_eq!((garrisoned(at.d, held), holder(at.d, held)), (0, 0));
    assert_eq!(carried(at.d, guard), Default::default());
}

fn exchange(at: Rivals, now: u64, kind: VeilBossKind) -> (u128, u128, u64, PowerEffects) {
    let (hunter, prey) = match kind {
        VeilBossKind::Wyvern => (30_000_u128, 30_000_u128),
        VeilBossKind::Basilisk => (14_000, 10_000),
        _ => (10_000, 30_000),
    };
    ready(at.d, at.hunter, hunter, now);
    ready(at.rival, at.prey, prey, now);
    attack_at(at.d, at.hunter, at.prey, now);
    let left = remaining(at.d, at.prey);
    let stamina = if left == 0 {
        0
    } else {
        stamina_of(at.d, at.prey)
    };
    (remaining(at.d, at.hunter), left, stamina, effects(at.d, at.prey))
}

fn realm_of(d: Deployment, key: ExplorerKey, aspect: u8) -> Realm {
    Realm { d, home: ResourceKey { game_id: key.game_id, entity_id: army(d, key).owner }, aspect }
}

fn meet_again(at: Rivals, realms: (Realm, Realm), now: u64) -> Rivals {
    let (hunting, hunted) = realms;
    let (hunter, prey) = (mustered(hunting, now), mustered(hunted, now));
    descend(at.d, hunter, now);
    descend(at.rival, prey, now);
    let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
    beside(at.d, hunter, mine, 0);
    beside(at.rival, prey, mine, 1);
    Rivals { hunter, prey, ..at }
}

fn expires_at_nightfall(kind: VeilBossKind) {
    let at = rivals(317);
    let realms = (realm_of(at.d, at.hunter, 1), realm_of(at.rival, at.prey, 2));
    let plain = exchange(rivals(318), FIXTURE_START, kind);
    give_power(at.d, at.hunter, kind, 30, true);
    assert_ne!(exchange(at, FIXTURE_START, kind), plain);
    let now = day_start(at.d, at.game_id, 1);
    let fresh = meet_again(at, realms, now);
    assert_eq!(day_of(at.d, fresh.hunter), 1);
    assert_eq!(exchange(fresh, now, kind), plain);
}

#[test]
fn hydra_power_ends_at_nightfall() {
    expires_at_nightfall(VeilBossKind::Hydra);
}

#[test]
fn kappa_power_ends_at_nightfall() {
    expires_at_nightfall(VeilBossKind::Kappa);
}

#[test]
fn kitsune_power_ends_at_nightfall() {
    expires_at_nightfall(VeilBossKind::Kitsune);
}

#[test]
fn basilisk_power_ends_at_nightfall() {
    expires_at_nightfall(VeilBossKind::Basilisk);
}

#[test]
fn wyvern_power_ends_at_nightfall() {
    expires_at_nightfall(VeilBossKind::Wyvern);
}
