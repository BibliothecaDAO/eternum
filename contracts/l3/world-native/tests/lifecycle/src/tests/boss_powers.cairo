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
    rest,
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
    (whole(hunter) - left(at.d, at.hunter), whole(prey) - left(at.d, at.prey))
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
    let at = rivals(301);
    for kind in crate::veil_boss::VEIL_BOSS_KINDS.span() {
        give_power(at.d, at.hunter, *kind, 30, false);
        assert_eq!(duel(at, 30_000, 30_000), (whole(10_000), whole(10_000)));
        assert_eq!(effects(at.d, at.prey), Default::default());
        assert_eq!(effects(at.d, at.hunter), Default::default());
    }
}

#[test]
fn venom_adds_to_the_poison_of_the_deep_and_only_a_larger_one_replaces_it() {
    let at = rivals(303);
    let tick = FIXTURE_START / interval(at.d, at.game_id);
    for (points, stays) in array![(10_u8, 10_u8), (30, 30), (10, 30)] {
        give_power(at.d, at.hunter, VeilBossKind::Hydra, points, true);
        duel(at, 30_000, 30_000);
        assert_eq!(effects(at.d, at.prey), PowerEffects { venom: stays, venom_tick: tick, ..Default::default() });
        assert_eq!(effects(at.d, at.hunter), Default::default());
    }
    let before = left(at.d, at.prey);
    let poison = poison_under(at.d, at.prey);
    let first = next_tick(at.d, at.game_id, FIXTURE_START);
    advance(at.rival, at.prey, 1, first + interval(at.d, at.game_id));
    assert_eq!(left(at.d, at.prey), before - 2 * (poison + whole(30)));
}

#[test]
fn drain_takes_ten_or_thirty_stamina_a_hit_from_a_rival_and_never_goes_under_nothing() {
    let at = rivals(305);
    for points in array![10_u8, 30] {
        give_power(at.d, at.hunter, VeilBossKind::Kappa, points, false);
        duel(at, 30_000, 30_000);
        let without = stamina_of(at.d, at.prey);
        give_power(at.d, at.hunter, VeilBossKind::Kappa, points, true);
        duel(at, 30_000, 30_000);
        assert_eq!(stamina_of(at.d, at.prey), without - points.into());
        assert_eq!(stamina_of(at.d, at.hunter), full_bar() - attack_stamina());
    }
    let mut held = stamina_of(at.d, at.prey);
    while held != 0 {
        fill_stamina(at.d, at.hunter, FIXTURE_START);
        attack(at.d, at.hunter, at.prey);
        held -= core::cmp::min(held, 30);
        assert_eq!(stamina_of(at.d, at.prey), held);
    }
    fill_stamina(at.d, at.hunter, FIXTURE_START);
    attack(at.d, at.hunter, at.prey);
    assert_eq!(stamina_of(at.d, at.prey), 0);
}

#[test]
fn a_charmed_army_deals_less_to_the_one_that_charmed_it_and_to_a_beast() {
    let at = rivals(307);
    let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
    for (points, dealt) in array![(10_u8, 9_500_u128), (30, 8_500)] {
        give_power(at.d, at.hunter, VeilBossKind::Kitsune, points, true);
        duel(at, 30_000, 30_000);
        assert_eq!(effects(at.d, at.prey), PowerEffects { charm: points, ..Default::default() });
        assert_eq!(duel(at, 30_000, 30_000), (whole(dealt), whole(10_000)));

        ready(at.rival, at.prey, 30_000, FIXTURE_START);
        super::deep_sites::wound_beast(at.d, mine, 30_000);
        applied(at.rival, at.game_id, super::deep_sites::fight(at.prey, mine), FIXTURE_START);
        assert_eq!(super::deep_sites::beast(at.d, mine), whole(30_000 - dealt));
    }
}

#[test]
fn inferno_follows_one_foe_and_starts_again_after_another() {
    for (seed, points, expected) in array![
        (309_felt252, 10_u8, array![10_000_u128, 10_500, 11_000, 11_500, 11_500]),
        (310, 30, array![10_000, 11_500, 13_000, 14_500, 14_500]),
    ] {
        let at = rivals(seed);
        let mine = site(at.d, at.game_id, crate::rules::DEEP_MINE);
        give_power(at.d, at.hunter, VeilBossKind::Wyvern, points, true);
        for dealt in expected {
            assert_eq!(duel(at, 30_000, 30_000), (whole(10_000), whole(dealt)));
        }
        ready(at.d, at.hunter, 30_000, FIXTURE_START);
        super::deep_sites::wound_beast(at.d, mine, 30_000);
        applied(at.d, at.game_id, super::deep_sites::fight(at.hunter, mine), FIXTURE_START);
        assert_eq!(super::deep_sites::beast(at.d, mine), whole(20_000));
        assert_eq!(duel(at, 30_000, 30_000), (whole(10_000), whole(10_000)));
    }
}

#[test]
fn execution_kills_a_rival_whole_from_its_share_and_not_one_troop_earlier() {
    for (seed, points, enough) in array![(311_felt252, 10_u8, 27_000_u128), (312, 30, 21_000)] {
        let at = rivals(seed);
        give_power(at.d, at.hunter, VeilBossKind::Basilisk, points, true);
        let (_, lost) = duel(at, enough - 3, 10_000);
        assert_eq!(lost, whole(enough / 3 - 1));
        ready(at.d, at.hunter, enough, FIXTURE_START);
        ready(at.rival, at.prey, 10_000, FIXTURE_START);
        attack(at.d, at.hunter, at.prey);
        assert!(interact_with_state(at.d.games, || crate::logic::troops::explorer(at.prey)).is_none());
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
    assert_eq!((left(at.d, at.hunter), effects(at.d, at.hunter).shield), (whole(10_000), whole(500)));
    let poison = poison_under(at.d, at.hunter);
    advance(at.d, at.hunter, 0, next_tick(at.d, at.game_id, FIXTURE_START));
    assert_eq!(left(at.d, at.hunter), whole(10_000) - poison);
    assert_eq!(effects(at.d, at.hunter).shield, whole(500));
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
    (whole(army_count) - left(d, key), whole(target_count) - guard_troops(veil, target))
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
    face(veil, boss(veil).site_id, 9_000, 9_000);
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
    face(veil, boss(veil).site_id, 30, 30);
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
    face(veil, beast, 300, 200);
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
fn the_living_wyvern_strikes_harder_with_each_hit_in_a_row() {
    for (points, expected) in array![
        (10_u8, array![10_000_u128, 10_500, 11_000, 11_500, 11_500]),
        (30, array![10_000, 11_500, 13_000, 14_500, 14_500]),
    ] {
        let veil = at_points(1, VeilBossKind::Wyvern, points);
        for dealt in expected {
            let (lost, _) = face(veil, boss(veil).site_id, 30_000, 30_000);
            assert_eq!(lost, whole(dealt));
        }
    }
}

#[test]
fn the_living_kappa_drains_the_army_that_fights_it_and_never_under_nothing() {
    for points in array![10_u8, 30] {
        let veil = at_points(1, VeilBossKind::Kappa, points);
        let d = veil.expedition.d;
        let key = veil.expedition.key;
        let target = boss(veil).site_id;
        face(veil, target, 30_000, 30_000);
        assert_eq!(stamina_of(d, key), full_bar() - attack_stamina() - points.into());
        while stamina_of(d, key) >= attack_stamina() {
            let before = stamina_of(d, key);
            applied(
                d,
                key.game_id,
                Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: target }),
                veil.now,
            );
            let spent = attack_stamina() + points.into();
            assert_eq!(stamina_of(d, key), before - core::cmp::min(before, spent));
        }
    }
}

#[test]
fn a_guard_loses_no_stamina_to_drain() {
    let veil = at_points(1, VeilBossKind::Kappa, 30);
    let d = veil.expedition.d;
    let beast = beast_apart(veil);
    let slot = GuardKey { game_id: veil.home.game_id, structure_id: beast, slot: 0 };
    let rested = interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina);
    face(veil, beast, 30_000, 30_000);
    let without = interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina);
    kill_boss(veil);
    interact_with_state(
        d.games,
        || {
            let mut guard = crate::logic::guards::guard(slot);
            guard.troops.stamina = rested;
            guard.troops.battle_cooldown_end = 0;
            crate::logic::guards::GuardState::save(slot, guard);
        },
    );
    face(veil, beast, 30_000, 30_000);
    assert_eq!(interact_with_state(d.games, || crate::logic::guards::guard(slot).troops.stamina), without);
}

#[test]
fn an_army_the_living_kitsune_charmed_deals_less_to_a_beast_and_loses_as_much() {
    for (points, dealt) in array![(10_u8, 9_500_u128), (30, 8_500)] {
        let veil = at_points(1, VeilBossKind::Kitsune, points);
        let beast = beast_apart(veil);
        assert_eq!(face(veil, beast, 30_000, 30_000), (whole(10_000), whole(10_000)));
        face(veil, boss(veil).site_id, 30_000, 30_000);
        assert_eq!(
            effects(veil.expedition.d, veil.expedition.key), PowerEffects { charm: points, ..Default::default() },
        );
        assert_eq!(face(veil, beast, 30_000, 30_000), (whole(10_000), whole(dealt)));
    }
}

#[test]
fn the_living_basilisk_kills_all_from_its_share_and_not_one_troop_earlier() {
    for (points, enough, spared) in array![(10_u8, 27_000_u128, 801_u128), (30, 21_000, 2_401)] {
        let veil = at_points(1, VeilBossKind::Basilisk, points);
        let d = veil.expedition.d;
        let key = veil.expedition.key;
        let target = boss(veil).site_id;
        face(veil, target, 8_000, enough - 4);
        assert_eq!(left(d, key), whole(spared));
        rest(veil, 8_000);
        super::deep_sites::wound_beast(d, ResourceKey { entity_id: target, ..veil.home }, enough);
        stand(d, key, out(veil.center, 0, 1));
        applied(
            d,
            key.game_id,
            Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: target }),
            veil.now,
        );
        assert!(interact_with_state(d.games, || crate::logic::troops::explorer(key)).is_none());
        assert_eq!(guard_troops(veil, target), whole(enough));
    }
}

#[test]
fn the_living_ammit_has_a_shield_that_is_full_again_when_it_grows() {
    let veil = at_points(1, VeilBossKind::Ammit, 10);
    let d = veil.expedition.d;
    let target = boss(veil).site_id;
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(1_000));
    let (_, lost) = face(veil, target, 1_500, 3_000);
    assert_eq!((lost, carried(d, boss_slot(veil)).shield), (0, whole(500)));
    let (_, lost) = face(veil, target, 30_000, 10_000);
    assert_eq!((lost, carried(d, boss_slot(veil))), (whole(9_500), Default::default()));
    beat_beast(veil, 0, RING_TWO, 20_000);
    assert_eq!(guard_troops(veil, target), whole(20_500));
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(6_150));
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

        face(veil, boss(veil).site_id, 900, 900);
        assert_eq!((effects(d, first), effects(d, second)), (small, none));
        side_by_side(veil, first, second);
        transfer(veil, first, second);
        assert_eq!((effects(d, first), effects(d, second)), (small, small));

        grow(veil, 30);
        let of_second = Veil {
            expedition: super::expedition_spires::Expedition { key: second, ..veil.expedition }, ..veil,
        };
        face(of_second, boss(veil).site_id, 900, 900);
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
    let (_, lost) = face(veil, target, 30_000, 25_000);
    assert_eq!((lost, carried(d, boss_slot(veil)).shield), (whole(3_750), 0));
    grow(veil, 30);
    assert_eq!((guard_troops(veil, target), carried(d, boss_slot(veil)).shield), (whole(26_250), whole(7_875)));
}

#[test]
fn execution_counts_the_help_of_the_twins() {
    for (points, alone) in array![(10_u8, 24_000_u128), (30, 18_000)] {
        let veil = at_points(1, VeilBossKind::Basilisk, points);
        let d = veil.expedition.d;
        let key = veil.expedition.key;
        kill_boss(veil);
        applied(d, key.game_id, Command::ChooseOath(waiting_oath(d, key, crate::oaths::TWINS)), veil.now);
        let twin = ExplorerKey { game_id: key.game_id, explorer_id: next_army(veil) };
        let beast = beast_apart(veil);

        stand(d, twin, out(veil.center, 4, 3));
        assert_eq!(face(veil, beast, alone, 10_000), (whole(3_333), whole(alone / 3)));
        stand(d, twin, out(veil.center, 1, RING_TWO + 2));
        swell(d, twin, TroopType::Knight, 9_990);
        let (_, lost) = face(veil, beast, alone, 10_000);
        assert_eq!(lost, whole(alone / 3 + 999));
        swell(d, twin, TroopType::Knight, 10_002);
        face(veil, beast, alone, 10_000);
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
    (whole(army_count) - left(realm.d, key), whole(foe_count) - super::deep_sites::beast(realm.d, target))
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

fn guard_stamina_after_a_hit(hunt: Hunt) -> crate::troops::StaminaSource {
    let slot = guard_of(hunt);
    let games = hunt.realm.d.games;
    interact_with_state(
        games,
        || {
            let mut guard = crate::logic::guards::guard(slot);
            guard.troops.stamina = Default::default();
            guard.troops.battle_cooldown_end = 0;
            crate::logic::guards::GuardState::save(slot, guard);
        },
    );
    hit(hunt, 30_000, 30_000);
    interact_with_state(games, || crate::logic::guards::guard(slot).troops.stamina)
}

fn the_powers_work_in_the_hollow(scale: u8, points: u8) {
    let (realm, key) = in_the_hollow(scale);
    let d = realm.d;
    let bonus: u128 = 50 * points.into();
    for hunt in hunts(realm, key, 30_000) {
        assert_eq!(hit(hunt, 30_000, 30_000), (whole(10_000), whole(10_000)));
        let rested = guard_stamina_after_a_hit(hunt);

        empower(hunt, VeilBossKind::Kappa, points);
        assert_eq!(guard_stamina_after_a_hit(hunt), rested);

        empower(hunt, VeilBossKind::Hydra, points);
        hit(hunt, 30_000, 30_000);
        let venom_tick = NOW / interval(d, key.game_id);
        assert_eq!(effects_on(hunt), PowerEffects { venom: points, venom_tick, ..Default::default() });

        empower(hunt, VeilBossKind::Kitsune, points);
        hit(hunt, 30_000, 30_000);
        assert_eq!(effects_on(hunt), PowerEffects { charm: points, ..Default::default() });
        assert_eq!(hit(hunt, 30_000, 30_000), (whole(10_000 - bonus), whole(10_000)));

        empower(hunt, VeilBossKind::Wyvern, points);
        for dealt in array![10_000, 10_000 + bonus, 10_000 + 2 * bonus, 10_000 + 3 * bonus, 10_000 + 3 * bonus] {
            assert_eq!(hit(hunt, 30_000, 30_000), (whole(10_000), whole(dealt)));
        }

        empower(hunt, VeilBossKind::Ammit, points);
        interact_with_state(
            d.games, || crate::logic::boss_powers::fill_army_shield(key, realm.home.entity_id, whole(30_000)),
        );
        let shield = 300 * points.into();
        assert_eq!(effects(d, key).shield, whole(shield));
        assert_eq!(hit(hunt, 30_000, 30_000), (whole(10_000 - shield), whole(10_000)));
        assert_eq!(effects(d, key), Default::default());

        empower(hunt, VeilBossKind::Basilisk, points);
        let enough: u128 = 300 * (100 - points.into());
        let (_, lost) = hit(hunt, enough - 3, 10_000);
        assert_eq!((lost, is_cleared(hunt)), (whole(enough / 3 - 1), false));
        hit(hunt, enough, 10_000);
        assert!(is_cleared(hunt), "the foe stands");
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
    let (realm, key) = in_the_hollow(1);
    let tick = NOW / interval(realm.d, key.game_id);
    for hunt in hunts(realm, key, 200) {
        empower(hunt, VeilBossKind::Hydra, 10);
        assert_eq!(hit(hunt, 300, 200), (whole(67), whole(100)));
        let slot = guard_of(hunt);
        for (minutes, troops) in array![(5_u64, 50_u128), (30, 1), (60, 1)] {
            let settled = interact_with_state(
                realm.d.games, || crate::logic::boss_powers::settle_guard(slot, tick + minutes),
            );
            assert_eq!(settled.troops.count, whole(troops));
        }
        assert!(!is_cleared(hunt), "poison beat the foe");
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
    super::deep_sites::wound_beast(at.d, mine, 3_000);
    give_power(at.d, at.hunter, VeilBossKind::Hydra, 10, true);
    ready(at.d, at.hunter, 3_000, FIXTURE_START);
    applied(at.d, at.game_id, super::deep_sites::fight(at.hunter, mine), FIXTURE_START);
    let guard = PowerEffectsKey { game_id: at.game_id, entity_id: held.structure_id, slot: held.slot };
    assert_eq!(carried(at.d, guard).venom, 10);
    let before = garrisoned(at.d, held);
    assert_eq!(before, whole(2_000));
    let first = next_tick(at.d, at.game_id, FIXTURE_START);
    advance(at.d, at.hunter, 0, first);
    assert_eq!(garrisoned(at.d, held), before - ring_of(at.d, mine).poison - whole(10));
    super::deep_sites::wound_beast(at.d, mine, 5);
    advance(at.d, at.hunter, 0, first + interval(at.d, at.game_id));
    assert_eq!((garrisoned(at.d, held), holder(at.d, held)), (0, 0));
    assert_eq!(carried(at.d, guard), Default::default());
}

#[derive(Copy, Drop, Debug, PartialEq)]
struct Exchange {
    second_hit: (u128, u128),
    stamina: u64,
    effects: PowerEffects,
    left_by_a_heavy_hit: u128,
}

fn exchange(at: Rivals, now: u64) -> Exchange {
    let mut second_hit = (0, 0);
    for _ in 0_u8..2 {
        ready(at.d, at.hunter, 30_000, now);
        ready(at.rival, at.prey, 30_000, now);
        attack_at(at.d, at.hunter, at.prey, now);
        second_hit = (whole(30_000) - left(at.d, at.hunter), whole(30_000) - left(at.d, at.prey));
    }
    let (stamina, effects) = (stamina_of(at.d, at.prey), effects(at.d, at.prey));
    ready(at.d, at.hunter, 21_000, now);
    ready(at.rival, at.prey, 10_000, now);
    attack_at(at.d, at.hunter, at.prey, now);
    let left_by_a_heavy_hit = interact_with_state(at.d.games, || crate::logic::troops::explorer(at.prey))
        .map(|army| army.troops.count)
        .unwrap_or(0);
    Exchange { second_hit, stamina, effects, left_by_a_heavy_hit }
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

#[test]
fn each_of_the_five_other_powers_ends_at_nightfall() {
    let mut at = rivals(317);
    let realms = (realm_of(at.d, at.hunter, 1), realm_of(at.rival, at.prey, 2));
    let mut now = FIXTURE_START;
    let mut day = 0;
    let plain = exchange(at, now);
    assert_eq!(
        (plain.second_hit, plain.effects, plain.left_by_a_heavy_hit),
        ((whole(10_000), whole(10_000)), Default::default(), whole(3_000)),
    );
    for kind in crate::veil_boss::VEIL_BOSS_KINDS.span() {
        if *kind == VeilBossKind::Ammit {
            continue;
        }
        give_power(at.d, at.hunter, *kind, 30, true);
        assert_ne!(exchange(at, now), plain);
        day += 1;
        now = day_start(at.d, at.game_id, day);
        at = meet_again(at, realms, now);
        assert_eq!(day_of(at.d, at.hunter), day);
        assert_eq!(exchange(at, now), plain);
    }
}
