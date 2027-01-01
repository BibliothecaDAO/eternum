use snforge_std::interact_with_state;
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::day_start;
use world_test_support::tests::resource_commands::grant;
use crate::boss_powers::{PowerEffects, PowerEffectsKey};
use crate::combat_actions::AttackExplorer;
use crate::commands::Command;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlotKey, TroopType};
use crate::veil_boss::VeilBossKind;
use super::ambush::swell;
use super::army_activity::{army, muster, player, slot_army};
use super::deep_shadow::{NOW, Realm, army_in, mustered};
use super::deep_sites::{applied, beside, deployed, descend, fill_stamina, land_in_hollow, site};
use super::expedition_spires::stand;
use super::the_dark::out;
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
fn rivals_take_the_power_in_the_fight_and_carry_no_ailment() {
    for (kind, left) in array![
        (VeilBossKind::Hydra, 1_250_u128), (VeilBossKind::Kappa, 1_374), (VeilBossKind::Kitsune, 1_300),
        (VeilBossKind::Basilisk, 1_437),
    ] {
        let at = rivals(302);
        give_power(at.d, at.prey, kind, 20, true);
        assert_eq!(duel(at, 10_000, 10_000), (whole(10_000), whole(10_000 - left)));
        assert_eq!(effects(at.d, at.prey), Default::default());
        assert_eq!(stamina_of(at.d, at.prey), full_bar());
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

#[test]
fn the_living_wyvern_strikes_harder_with_each_melee_round() {
    for (points, survivors) in array![(10_u8, 2_069_u128), (30, 3_562)] {
        let veil = at_points(1, VeilBossKind::Wyvern, points);
        let target = boss(veil).site_id;
        assert_eq!(face(veil, target, 30_000, 30_000), (whole(30_000), whole(30_000 - survivors)));
    }
}

#[test]
fn the_living_kappa_sends_a_wave_before_melee_without_taking_stamina() {
    let veil = at_points(1, VeilBossKind::Kappa, 20);
    assert_eq!(face(veil, boss(veil).site_id, 30_000, 10_000), (whole(4_050), whole(10_000)));
    assert_eq!(stamina_of(veil.expedition.d, veil.expedition.key), full_bar() - attack_stamina());
}

#[test]
fn the_living_ammit_has_a_shield_that_is_full_again_when_it_grows() {
    let veil = at_points(1, VeilBossKind::Ammit, 10);
    let d = veil.expedition.d;
    let target = boss(veil).site_id;
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(250));
    let (_, lost) = face(second_expedition(veil), target, 400, 10_000);
    assert_eq!((lost, carried(d, boss_slot(veil)).shield), (0, whole(50)));
    beat_beast(veil, 0, RING_TWO, 20_000);
    assert_eq!(guard_troops(veil, target), whole(30_000));
    assert_eq!(carried(d, boss_slot(veil)).shield, whole(2_250));
}

fn next_army(veil: Veil) -> u64 {
    slot_army(
        veil.expedition.d, RealmSlotKey { game_id: veil.home.game_id, structure_id: veil.home.entity_id, slot: 1 },
    )
}

fn share_of(troops: u128, points: u8) -> u128 {
    troops * points.into() / 400 / RESOURCE_PRECISION * RESOURCE_PRECISION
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
    let added = whole(1_000);
    let troops = army(d, key).troops;
    grant(d, veil.home, crate::resources::WHEAT, 2 * (added + whole(1_500)));
    grant(d, veil.home, crate::troops::stock_resource(troops.category, troops.tier), added);
    stand(d, key, out(veil.center, 0, 1));
    rest(veil, 1_000);
    interact_with_state(d.games, || crate::logic::boss_powers::remove_army(key));
    assert_eq!(effects(d, key).shield, 0);
    applied(d, game_id, recruit(key, boss(veil).site_id, added), veil.now);
    assert_eq!(left(d, key), whole(2_000));
    assert_eq!(effects(d, key).shield, share_of(added, points));

    grant(d, veil.home, crate::troops::troop_resource(TroopType::Knight, 0), whole(1_500));
    applied(d, game_id, muster(veil.home.entity_id, 2, 2, 1_000), veil.now);
    let slot = RealmSlotKey { game_id, structure_id: veil.home.entity_id, slot: 2 };
    let third = ExplorerKey { game_id, explorer_id: slot_army(d, slot) };
    assert_eq!(effects(d, third).shield, share_of(whole(1_000), points));

    let tomorrow = day_start(d, game_id, veil.expedition.day + 1);
    applied(d, game_id, muster(veil.home.entity_id, 2, 2, 500), tomorrow);
    let fresh = ExplorerKey { game_id, explorer_id: slot_army(d, slot) };
    for gone in array![third, fresh] {
        assert_eq!(effects(d, gone), Default::default());
    }
}

#[test]
fn beating_ammit_at_ten_points_shields_every_army_until_nightfall_and_only_new_troops_gain_hide() {
    ammit_shields_a_realm_until_nightfall(10);
}

#[test]
fn beating_ammit_at_thirty_points_shields_every_army_until_nightfall_and_only_new_troops_gain_hide() {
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

#[test]
fn transfers_never_copy_a_shield() {
    let veil = at_points(1, VeilBossKind::Ammit, 20);
    let d = veil.expedition.d;
    let first = veil.expedition.key;
    let second = ExplorerKey { game_id: first.game_id, explorer_id: next_army(veil) };
    kill_boss(veil);
    side_by_side(veil, first, second);
    set_effects(d, first, PowerEffects { shield: whole(15), ..Default::default() });
    set_effects(d, second, PowerEffects { shield: whole(5), ..Default::default() });
    transfer(veil, first, second);
    assert_eq!((effects(d, first).shield, effects(d, second).shield), (whole(15), whole(5)));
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
            let (foes, survivors): (u128, u128) = match *kind {
                VeilBossKind::Kappa => (10_000, 25_000 + 45 * points.into() / 2),
                VeilBossKind::Kitsune => (10_000, 25_000 + 10 * points.into()),
                VeilBossKind::Ammit => {
                    interact_with_state(
                        d.games,
                        || crate::logic::boss_powers::fill_army_shield(hunt.key, realm.home.entity_id, whole(30_000)),
                    );
                    (10_000, 25_000 + 75 * points.into())
                },
                VeilBossKind::Hydra => (25_600, if points == 10 {
                    11_350
                } else {
                    12_250
                }),
                VeilBossKind::Wyvern => (25_600, if points == 10 {
                    11_115
                } else {
                    11_545
                }),
                VeilBossKind::Basilisk => (25_600, if points == 10 {
                    11_650
                } else {
                    13_025
                }),
            };
            assert_eq!(hit(hunt, 30_000, foes), (whole(30_000 - survivors), whole(foes)));
            assert_eq!(effects_on(hunt), Default::default());
            assert!(is_cleared(hunt));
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
