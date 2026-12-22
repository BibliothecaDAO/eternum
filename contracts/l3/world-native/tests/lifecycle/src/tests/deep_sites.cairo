use snforge_std::fs::{FileTrait, read_txt};
use snforge_std::{interact_with_state, spy_events};
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePointerWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::resource_commands::{execute_in_game, set_explorer_fixture, size_army};
use world_test_support::tests::troop_management::reviewed_transfer;
use crate::combat_actions::{IBattlesDispatcherTrait, IBattlesLibraryDispatcher};
use crate::commands::Command;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::troop_management::{Army, ManageTroops, TransferTroopsCommand};
use crate::troops::{ExplorerKey, ExplorerTroops, RealmSlotKey};
use super::army_activity::{army, found, player, slot_army};

fn setup(seed: felt252) -> (Deployment, u32) {
    super::aspects::setup_aspects(seed)
}

pub fn beast(d: Deployment, target: ResourceKey) -> u128 {
    interact_with_state(
        d.games,
        || crate::logic::guards::guard(
            crate::guards::GuardKey { game_id: target.game_id, structure_id: target.entity_id, slot: 0 },
        )
            .troops
            .count,
    )
}

pub fn poison_under(d: Deployment, key: ExplorerKey) -> u128 {
    let coord = army(d, key).coord;
    interact_with_state(
        d.games, || crate::logic::deep::poison_at(key.game_id, crate::logic::army_days::require(key), coord),
    )
}

pub fn ring_of(d: Deployment, target: ResourceKey) -> crate::deep::DeepRingRules {
    interact_with_state(
        d.games,
        || crate::logic::deep_sites::site_rules(target.game_id, crate::logic::deep_sites::site(target).unwrap()),
    )
}

pub fn resize(d: Deployment, key: ExplorerKey, count: u128) {
    let before = army(d, key).troops.count;
    size_army(d, key, count);
    interact_with_state(
        d.games,
        || {
            let weights = crate::state::write().resources.weights;
            let weight = weights.read((key.game_id, key.explorer_id));
            let capacity = weight.capacity / before * troops(count);
            weights.write((key.game_id, key.explorer_id), crate::resources::Weight { capacity, ..weight });
        },
    );
}

fn opening_kinds() -> Array<u8> {
    array![
        crate::rules::DEEP_FOUNDATION, crate::rules::DEEP_CORE, crate::rules::DEEP_MINE,
        crate::rules::DEEP_ALTAR_TRAVELLER, crate::rules::DEEP_ALTAR_HUNTER, crate::rules::DEEP_ALTAR_WORKER,
    ]
}

fn is_ranged(kind: u8) -> bool {
    kind != crate::rules::DEEP_FOUNDATION && !crate::deep::is_mine(kind)
}

pub fn wound_beast(d: Deployment, target: ResourceKey, troops: u128) {
    interact_with_state(
        d.games,
        || {
            let key = crate::guards::GuardKey { game_id: target.game_id, structure_id: target.entity_id, slot: 0 };
            let guard = crate::logic::guards::guard(key);
            crate::logic::guards::GuardState::save(
                key,
                crate::guards::Guard {
                    troops: crate::troops::Troops { count: troops * crate::rules::RESOURCE_PRECISION, ..guard.troops },
                    ..guard,
                },
            );
        },
    );
}

pub fn claim(d: Deployment, key: ExplorerKey, target: ResourceKey, direction: u8) {
    beside(d, key, target, direction);
    wound_beast(d, target, 0);
    applied(d, key.game_id, fight(key, target), FIXTURE_START);
}

pub fn seize(d: Deployment, key: ExplorerKey, target: ResourceKey, direction: u8) -> GuardKey {
    if holding(d, target) == 0 {
        claim(d, key, target, direction);
    } else {
        beside(d, key, target, direction);
    }
    let mut free = slot(target, 0);
    while holder(d, free) != 0 {
        free = slot(target, free.slot + 1);
    }
    let troops = army(d, key).troops.count / crate::rules::RESOURCE_PRECISION * crate::rules::RESOURCE_PRECISION;
    applied(d, key.game_id, garrison(d, key, free, troops), FIXTURE_START);
    free
}

pub fn deployed(d: Deployment, game_id: u32, aspect: u8, count: u128) -> ExplorerKey {
    let home = found(d, game_id, aspect);
    let first = slot_army(d, RealmSlotKey { game_id, structure_id: home, slot: 0 });
    let second = slot_army(d, RealmSlotKey { game_id, structure_id: home, slot: 1 });
    let start = army(d, ExplorerKey { game_id, explorer_id: first }).troops.count / crate::rules::RESOURCE_PRECISION;
    assert!(count > 0 && count < 2 * start, "invalid starting-army test count");
    if count < start {
        transfer(d, game_id, first, second, start - count);
    } else if count > start {
        transfer(d, game_id, second, first, count - start);
    }
    let key = ExplorerKey { game_id, explorer_id: first };
    descend(d, key, FIXTURE_START);
    key
}

pub fn transfer(d: Deployment, game_id: u32, source: u64, target: u64, count: u128) {
    let command = reviewed_transfer(
        d,
        game_id,
        Army::Explorer(source),
        Army::Explorer(target),
        count * crate::rules::RESOURCE_PRECISION,
        FIXTURE_START,
    );
    applied(d, game_id, command, FIXTURE_START);
}

pub fn descend(d: Deployment, key: ExplorerKey, now: u64) {
    land_in_hollow(d, key, now);
    beat_shadow(d, key, now);
    stand_beside_the_shadow(d, key);
    applied(d, key.game_id, go_down(key, 3), now);
}

pub fn go_down(key: ExplorerKey, depth: u8) -> Command {
    Command::EnterDepth(crate::commands::EnterDepth { explorer_id: key.explorer_id, depth })
}

pub fn stand_beside_the_shadow(d: Deployment, key: ExplorerKey) {
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    stand_beside(d, key, crate::expeditions::region_center(army(d, key).coord, spacing));
}

pub fn land_in_hollow(d: Deployment, key: ExplorerKey, now: u64) {
    let game_id = key.game_id;
    let home = army(d, key).owner;
    world_test_support::tests::registrar::learn_spire_lore(d, ResourceKey { game_id, entity_id: home }, now);
    let context = crate::tests::context(d.games, game_id);
    let epoch = crate::days::day_of(context.game.unbox(), context.rules.unbox().day_unit_seconds, now).index;
    let spire_key = crate::spires::ExpeditionSpireKey { game_id, structure_id: home, epoch, depth: 0 };
    let found = interact_with_state(d.games, || crate::logic::spires::read(spire_key)).and_then(|row| row.location);
    if let Some(spire) = found {
        stand_beside(d, key, spire);
    } else {
        let spire = crate::geometry::neighbor(army(d, key).coord, 0);
        let mut found = false;
        while !found {
            found = interact_with_state(d.games, || crate::logic::spires::discover(spire_key, spire, 0));
        }
    }
    for depth in 1_u8..3 {
        applied(d, game_id, go_down(key, depth), now);
    }
}

const SHADOW_SLAYERS: u128 = 2_000_000;

pub fn beat_shadow(d: Deployment, key: ExplorerKey, now: u64) {
    strike_shadow(d, key, now, true);
}

pub fn beat_shadow_outside_a_play(d: Deployment, key: ExplorerKey, now: u64) {
    strike_shadow(d, key, now, false);
}

pub fn shadow_on(d: Deployment, game_id: u32, aspect: u8, day: u64) -> crate::deep::DeepShadow {
    interact_with_state(
        d.games, || crate::logic::deep_shadow::read(crate::deep::DeepShadowKey { game_id, aspect, day }),
    )
}

fn strike_shadow(d: Deployment, key: ExplorerKey, now: u64, played: bool) {
    let game_id = key.game_id;
    let before = rested(d, key);
    let home = ResourceKey { game_id, entity_id: before.owner };
    let context = crate::commands::ExecutionContext { timestamp: now, ..crate::tests::context(d.games, game_id) };
    let day = crate::days::day_of(context.game.unbox(), context.rules.unbox().day_unit_seconds, now).index;
    let aspect = interact_with_state(d.games, || crate::logic::aspects::home_aspect(home));
    let center = crate::expeditions::hollow(crate::balance::settlement::SETTLEMENT_SPACING_STEPS, aspect, day);
    world_test_support::tests::registrar::raise_guardian(d, home, center, now);
    let shadow = shadow_on(d, game_id, aspect, day);
    if shadow.beaten {
        return;
    }
    size_army(d, key, SHADOW_SLAYERS);
    stand_beside(d, key, center);
    fill_stamina(d, key, now);
    let battle = crate::commands::Battle { attacker_id: key.explorer_id, defender_id: shadow.site_id };
    if played {
        applied(d, game_id, Command::BattleGuard(battle), now);
    } else {
        interact_with_state(d.games, || crate::logic::combat::battle_guard(game_id, d.actor, battle, context));
    }
    assert!(shadow_on(d, game_id, aspect, day).beaten, "the Deep Shadow stands");
    size_army(d, key, before.troops.count / crate::rules::RESOURCE_PRECISION);
    set_explorer_fixture(d.games, key, ExplorerTroops { troops: army(d, key).troops, ..before });
    keep_troops(d, key, before.troops);
}

fn rested(d: Deployment, key: ExplorerKey) -> ExplorerTroops {
    let original = army(d, key);
    interact_with_state(d.games, || crate::logic::army_slot_storage::resolve(key, original, None))
}

fn keep_troops(d: Deployment, key: ExplorerKey, troops: crate::troops::Troops) {
    let original = crate::troops::ExplorerRecordTrait::into_record(army(d, key));
    interact_with_state(d.games, || crate::logic::army_slot_storage::persist(key, original, troops));
}

pub fn fill_stamina(d: Deployment, key: ExplorerKey, now: u64) {
    let mut troops = rested(d, key).troops;
    let mut bar = crate::stamina::StaminaSourceTrait::inline(troops.stamina);
    bar.amount = crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_knight_max.into();
    bar.settled_at = now.try_into().unwrap();
    bar.remainder = 0;
    troops.stamina = crate::troops::StaminaSource::Inline(bar);
    troops.battle_cooldown_end = 0;
    keep_troops(d, key, troops);
}

fn stand_beside(d: Deployment, key: ExplorerKey, spire: crate::troops::Coord) {
    let side = interact_with_state(
        d.games,
        || {
            let mut side = 0_u8;
            while crate::logic::map::occupancy(
                crate::geometry::tile_key(key.game_id, crate::geometry::neighbor(spire, side)),
            )
                .is_some() {
                side += 1;
            }
            side
        },
    );
    set_explorer_fixture(
        d.games, key, ExplorerTroops { coord: crate::geometry::neighbor(spire, side), ..army(d, key) },
    );
}

pub fn applied(d: Deployment, game_id: u32, command: Command, now: u64) {
    let mut events = spy_events();
    if !execute_in_game(d, game_id, command, now) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
}

fn refused(d: Deployment, game_id: u32, command: Command, now: u64, reason: ByteArray) {
    let mut events = spy_events();
    assert!(!execute_in_game(d, game_id, command, now));
    assert_eq!(world_test_support::tests::play_fixture::rejection(ref events, d.games).reason, reason);
}

pub fn site(d: Deployment, game_id: u32, kind: u8) -> ResourceKey {
    interact_with_state(
        d.games,
        || {
            let size = crate::logic::deep_sites::size_today(game_id);
            for index in 0..crate::deep::site_count(size) {
                let key = ResourceKey { game_id, entity_id: crate::logic::deep_sites::site_id(game_id, index) };
                if crate::logic::deep_sites::site(key).map(|row| row.kind == kind).unwrap_or(false) {
                    return key;
                }
            }
            panic!("no Deep site of that kind")
        },
    )
}

fn walk(key: ExplorerKey, directions: Span<u8>) -> Command {
    Command::Move(crate::commands::Move { explorer_id: key.explorer_id, directions })
}

pub fn gate(d: Deployment, game_id: u32, aspect: u8) -> crate::troops::Coord {
    interact_with_state(
        d.games,
        || {
            let day = crate::state::read().deep.latest_day.read(game_id).unwrap();
            let record = crate::logic::deep_sites::day_record(game_id, day).unwrap();
            let point = crate::deep::point_of(record.arrangement, record.mirror, aspect);
            crate::deep::gate(
                record.size, point, crate::logic::settlement::spacing(), crate::logic::deep_rules::rules(),
            )
        },
    )
}

pub fn beside(d: Deployment, key: ExplorerKey, target: ResourceKey, direction: u8) {
    let coord = interact_with_state(d.games, || crate::logic::map::entity_coord(target).unwrap());
    set_explorer_fixture(
        d.games, key, ExplorerTroops { coord: crate::geometry::neighbor(coord, direction), ..army(d, key) },
    );
}

pub fn fight(key: ExplorerKey, target: ResourceKey) -> Command {
    Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: target.entity_id })
}

pub fn slot(target: ResourceKey, slot: u8) -> GuardKey {
    GuardKey { game_id: target.game_id, structure_id: target.entity_id, slot }
}

fn guard_slot(key: GuardKey) -> Army {
    Army::Guard(crate::troop_management::GuardSlot { structure_id: key.structure_id, slot: key.slot })
}

pub fn garrison(d: Deployment, key: ExplorerKey, target: GuardKey, amount: u128) -> Command {
    reviewed_transfer(d, key.game_id, Army::Explorer(key.explorer_id), guard_slot(target), amount, FIXTURE_START)
}

pub fn withdraw(d: Deployment, source: GuardKey, key: ExplorerKey, amount: u128) -> Command {
    reviewed_transfer(d, key.game_id, guard_slot(source), Army::Explorer(key.explorer_id), amount, FIXTURE_START)
}

pub fn holder(d: Deployment, key: GuardKey) -> u64 {
    interact_with_state(d.games, || crate::logic::deep_garrisons::home(key))
}

pub fn garrisoned(d: Deployment, key: GuardKey) -> u128 {
    interact_with_state(d.games, || crate::logic::guards::guard(key).troops.count)
}

pub fn holding(d: Deployment, target: ResourceKey) -> u8 {
    interact_with_state(d.games, || crate::logic::deep_sites::site(target).unwrap().aspect)
}

pub fn owner_of(d: Deployment, entity_id: u64, game_id: u32) -> starknet::ContractAddress {
    interact_with_state(d.games, || crate::logic::structures::owner(ResourceKey { game_id, entity_id }))
}

fn assert_cleared(d: Deployment, target: ResourceKey) {
    for index in 0..crate::rules::DEEP_GUARD_SLOTS {
        assert_eq!(holder(d, slot(target, index)), 0);
        let guard = interact_with_state(d.games, || crate::logic::guards::guard(slot(target, index)));
        assert_eq!((guard.troops.count, guard.destroyed_tick), (0, 0));
    }
}

fn troops(count: u128) -> u128 {
    count * crate::rules::RESOURCE_PRECISION
}

#[test]
fn the_release_deep_gates_and_sites_fit_the_map_apart_from_each_other() {
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    let settings = crate::balance::deep::DEEP_SETTINGS;
    for size in 1..crate::deep::largest_size(settings) + 1 {
        let mut gates = array![];
        for point in 0_u8..4 {
            let entrance = crate::deep::gate(size, point, spacing, settings);
            assert!(crate::deep::contains(entrance, spacing), "Deep gate outside its region");
            assert!(
                crate::deep::from_heart(entrance, spacing) == crate::deep::gate_radius(settings, size).into(),
                "Deep gate off its distance",
            );
            gates.append(entrance);
        }
        let mut sites = array![];
        for index in 0..crate::deep::site_count(size) {
            let slot = crate::deep::site_slot(index);
            let coord = crate::deep::site_place(slot, spacing, settings);
            assert!(crate::deep::contains(coord, spacing), "Deep site outside its region");
            assert!(
                crate::deep::ring_at(crate::deep::from_heart(coord, spacing), settings, size) == slot.ring,
                "Deep site outside its ring",
            );
            for entrance in gates.span() {
                assert!(coord != *entrance, "Deep site blocks a gate");
            }
            for other in sites.span() {
                assert!(
                    crate::geometry::distance(coord, *other) >= settings.ring_spacing.into(), "Deep sites too close",
                );
            }
            sites.append(coord);
        }
    }
}

#[test]
fn the_four_gates_of_a_size_are_as_far_from_their_nearest_site() {
    let settings = crate::logic::deep_rules::rules();
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    for size in 1_u8..3 {
        let mut nearest = array![];
        for point in 0_u8..4 {
            let gate = crate::deep::gate(size, point, spacing, settings);
            let mut closest = crate::deep::from_heart(gate, spacing);
            for index in 0..crate::deep::site_count(size) {
                let site = crate::deep::site_place(crate::deep::site_slot(index), spacing, settings);
                closest = core::cmp::min(closest, crate::geometry::distance(gate, site));
            }
            nearest.append(closest);
        }
        for point in 1_u32..4 {
            assert_eq!(nearest.at(point), nearest.at(0));
        }
    }
}

#[test]
fn every_deep_site_is_an_unowned_structure_with_four_guard_slots_and_its_defender_in_the_first() {
    let (d, game_id) = setup(97);
    let sites = interact_with_state(d.games, || crate::deep::site_count(1));
    for index in 0..sites {
        let site = ResourceKey {
            game_id, entity_id: interact_with_state(d.games, || crate::logic::deep_sites::site_id(game_id, index)),
        };
        let structure = interact_with_state(d.games, || crate::logic::structures::structure(site)).unwrap();
        assert_eq!(structure.owner, 0.try_into().unwrap());
        assert_eq!(structure.base.category, crate::taxonomy::DEEP_SITE_CATEGORY);
        assert_eq!(structure.base.troop_max_guard_count, crate::rules::DEEP_GUARD_SLOTS);
        let coord = interact_with_state(d.games, || crate::logic::map::entity_coord(site)).unwrap();
        let tile = interact_with_state(
            d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)),
        )
            .unwrap();
        assert!(
            tile.is_structure
                && tile.category == crate::taxonomy::DEEP_SITE_OCCUPIER
                && tile.entity_id == site.entity_id,
        );
        assert!(beast(d, site) != 0);
    }
}

#[test]
fn distinct_homes_enter_one_deep_and_move_on_its_fixed_terrain() {
    let (d, game_id) = setup(81);
    let first = deployed(d, game_id, 1, 10);
    let second = deployed(player(d, 8101), game_id, 2, 10);
    let third = deployed(player(d, 8102), game_id, 1, 10);
    let a = army(d, first).coord;
    let b = army(d, second).coord;
    assert_eq!(a, gate(d, game_id, 1));
    assert_eq!(b, gate(d, game_id, 2));
    assert!(crate::geometry::adjacent(army(d, third).coord, a));
    interact_with_state(d.games, || assert_eq!(crate::state::read().deep.realms_entered.read((game_id, 0)), 3));
    for kind in opening_kinds() {
        let target = site(d, game_id, kind);
        assert!(target.entity_id != 0);
        assert_eq!(interact_with_state(d.games, || crate::logic::deep_sites::site(target).unwrap().day), 0);
        let guard = interact_with_state(
            d.games,
            || crate::logic::guards::guard(
                crate::guards::GuardKey { game_id, structure_id: target.entity_id, slot: 0 },
            ),
        );
        assert_eq!(
            guard.troops.category,
            if is_ranged(kind) {
                crate::troops::TroopType::Archer
            } else {
                crate::troops::TroopType::Knight
            },
        );
    }
    let mut direction = 3_u8;
    while crate::geometry::neighbor(a, direction) == army(d, third).coord {
        direction += 1;
    }
    applied(
        d,
        game_id,
        Command::Move(crate::commands::Move { explorer_id: first.explorer_id, directions: array![direction].span() }),
        FIXTURE_START,
    );
    assert_eq!(army(d, first).coord, crate::geometry::neighbor(a, direction));
    assert_eq!(army(d, first).troops.count, 10 * crate::rules::RESOURCE_PRECISION);
}

#[test]
fn no_army_walks_through_another_in_the_deep_whoever_owns_it() {
    let (d, game_id) = setup(85);
    let walker = deployed(d, game_id, 1, 10);
    let home = army(d, walker).owner;
    let own = ExplorerKey { game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home, slot: 1 }) };
    descend(d, own, FIXTURE_START);
    let ally = deployed(player(d, 8501), game_id, 1, 10);
    let rival = deployed(player(d, 8502), game_id, 2, 10);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    beside(d, walker, target, 0);
    let start = army(d, walker).coord;
    let next = crate::geometry::neighbor(start, 0);
    for blocker in array![own, ally, rival] {
        let away = army(d, blocker);
        set_explorer_fixture(d.games, blocker, ExplorerTroops { coord: next, ..away });
        refused(d, game_id, walk(walker, array![0].span()), FIXTURE_START, "movement tile occupied");
        refused(d, game_id, walk(walker, array![0, 0].span()), FIXTURE_START, "movement tile occupied");
        assert_eq!(army(d, walker).coord, start);
        set_explorer_fixture(d.games, blocker, away);
    }
    applied(d, game_id, walk(walker, array![0, 0].span()), FIXTURE_START);
    assert_eq!(army(d, walker).coord, crate::geometry::neighbor(next, 0));
}

#[test]
fn an_army_walks_past_the_gates_into_the_dark_and_each_side_of_the_border_takes_its_own_minutes() {
    let (d, game_id) = setup(88);
    let key = deployed(d, game_id, 1, 1500);
    resize(d, key, 9000);
    let settings = crate::logic::deep_rules::rules();
    let spacing = interact_with_state(d.games, || crate::logic::settlement::spacing());
    let radius = crate::deep::gate_radius(settings, 1);
    let border = crate::geometry::neighbor_at_distance(crate::deep::center(spacing), 0, radius);
    set_explorer_fixture(d.games, key, ExplorerTroops { coord: border, ..army(d, key) });
    let (gate, dark) = interact_with_state(
        d.games,
        || (crate::logic::deep_rules::ring_rules(1, 3).poison, crate::logic::deep_rules::ring_rules(1, 4).poison),
    );
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let start = FIXTURE_START / interval;
    applied(d, game_id, walk(key, array![0].span()), (start + 2) * interval);
    assert_eq!(army(d, key).coord, crate::geometry::neighbor(border, 0));
    assert_eq!(army(d, key).troops.count, troops(9000) - 2 * gate);
    applied(d, game_id, walk(key, array![3].span()), (start + 5) * interval);
    assert_eq!(army(d, key).coord, border);
    assert_eq!(army(d, key).troops.count, troops(9000) - 2 * gate - 3 * dark);
    applied(d, game_id, walk(key, array![3].span()), (start + 6) * interval);
    assert_eq!(army(d, key).troops.count, troops(9000) - 3 * gate - 3 * dark);
}

#[test]
fn the_opening_deep_holds_the_sites_guards_and_beasts_of_its_table() {
    let (d, game_id) = setup(89);
    assert_board_matches_the_table(d, game_id, 1);
}

pub fn assert_board_matches_the_table(d: Deployment, game_id: u32, size: u8) {
    interact_with_state(
        d.games,
        || {
            assert_eq!(crate::logic::deep_sites::size_today(game_id), size);
            let mut index: u8 = 0;
            for ring in 0..size + 2 {
                let rules = crate::logic::deep_rules::ring_rules(size, ring);
                let mut left: core::dict::Felt252Dict<u32> = Default::default();
                for kind in crate::logic::deep_rules::ring_sites(size, ring) {
                    left.insert((*kind).into(), left.get((*kind).into()) + 1);
                }
                let mut found = 0;
                for index in 0..crate::deep::site_count(size) {
                    if crate::deep::site_slot(index).ring != ring {
                        continue;
                    }
                    let key = ResourceKey { game_id, entity_id: crate::logic::deep_sites::site_id(game_id, index) };
                    let row = crate::logic::deep_sites::site(key).unwrap();
                    assert_eq!(row.ring, ring);
                    let remaining = left.get(row.kind.into());
                    assert!(remaining > 0, "a kind its ring does not hold");
                    left.insert(row.kind.into(), remaining - 1);
                    found += 1;
                    let guard = crate::logic::guards::guard(slot(key, 0)).troops;
                    assert_eq!(guard.count, rules.guard);
                    assert_eq!(
                        guard.category,
                        if is_ranged(row.kind) {
                            crate::troops::TroopType::Archer
                        } else {
                            crate::troops::TroopType::Knight
                        },
                    );
                }
                assert_eq!(found, rules.count);
                index += found.try_into().unwrap();
            }
            assert_eq!(index, crate::deep::site_count(size));
        },
    );
}

#[derive(Drop, Serde)]
struct PoisonVector {
    size: u8,
    ring: u8,
    axial: (i32, i32),
    poison: u128,
    troops: u128,
    minutes: u64,
    left: u128,
}

fn poison_vectors() -> Span<PoisonVector> {
    let data = read_txt(@FileTrait::new("../fixtures/deep-map-poison.txt"));
    let mut fields = data.span();
    let rows: Span<PoisonVector> = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    rows
}

pub fn assert_an_army_loses_each_rings_poison(d: Deployment, game_id: u32, key: ExplorerKey, size: u8, start: u64) {
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let context = crate::tests::context(d.games, game_id);
    let mut checked = 0;
    for row in poison_vectors() {
        let (q, r) = *row.axial;
        if *row.size != size || (q == 0 && r == 0) {
            continue;
        }
        resize(d, key, *row.troops / crate::rules::RESOURCE_PRECISION);
        let coord = interact_with_state(d.games, || crate::deep::to_coord(q, r, crate::logic::settlement::spacing()));
        set_explorer_fixture(d.games, key, ExplorerTroops { coord, ..army(d, key) });
        let left = interact_with_state(
            d.games,
            || {
                crate::state::write().deep.army_ticks.write((game_id, key.explorer_id), Some(start / interval));
                let now = (start / interval + *row.minutes) * interval;
                let at = crate::commands::ExecutionContext { timestamp: now, ..context };
                crate::logic::troops::command_explorer(key, None, now, at).troops.count
            },
        );
        assert_eq!(left, *row.left);
        checked += 1;
    }
    assert_eq!(checked, 2 * (Into::<u8, u32>::into(size) + 4) - 1);
}

#[test]
fn an_army_loses_the_poison_of_its_ring_each_minute_in_the_opening_deep() {
    let (d, game_id) = setup(90);
    let key = deployed(d, game_id, 1, 1000);
    assert_an_army_loses_each_rings_poison(d, game_id, key, 1, FIXTURE_START);
}

#[test]
fn beating_the_beast_claims_the_site_for_the_attackers_player_and_aspect_and_the_army_stays_beside_it() {
    let (d, game_id) = setup(82);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let attacker = deployed(d, game_id, 1, 1500);
    let home = army(d, attacker).owner;
    beside(d, attacker, target, 0);
    let field = army(d, attacker).coord;
    wound_beast(d, target, 10);
    assert_eq!(owner_of(d, target.entity_id, game_id), 0.try_into().unwrap());
    applied(d, game_id, fight(attacker, target), FIXTURE_START);
    assert_eq!(owner_of(d, target.entity_id, game_id), owner_of(d, home, game_id));
    assert_eq!(holding(d, target), 1);
    assert_cleared(d, target);
    assert_eq!(army(d, attacker).coord, field);
    assert!(army(d, attacker).troops.count > 0);
}

#[test]
fn two_allies_garrison_a_claimed_site_and_a_rival_takes_it_slot_by_slot() {
    let (d, game_id) = setup(83);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let owner = player(d, 8300);
    let first = deployed(owner, game_id, 1, 1000);
    let ally = player(d, 8301);
    let second = deployed(ally, game_id, 1, 1000);
    let (first_home, second_home) = (army(d, first).owner, army(d, second).owner);
    beside(d, second, target, 1);
    refused(ally, game_id, garrison(ally, second, slot(target, 3), troops(100)), FIXTURE_START, "site is not claimed");
    claim(owner, first, target, 0);
    refused(ally, game_id, fight(second, target), FIXTURE_START, "your Aspect holds this site");
    applied(owner, game_id, garrison(owner, first, slot(target, 3), troops(400)), FIXTURE_START);
    applied(ally, game_id, garrison(ally, second, slot(target, 2), troops(300)), FIXTURE_START);
    refused(
        ally,
        game_id,
        garrison(ally, second, slot(target, 3), troops(100)),
        FIXTURE_START,
        "slot belongs to another player",
    );
    refused(
        owner,
        game_id,
        garrison(owner, first, slot(target, 1), troops(100)),
        FIXTURE_START,
        "you already garrison a slot here",
    );
    assert_eq!((holder(d, slot(target, 3)), garrisoned(d, slot(target, 3))), (first_home, troops(400)));
    assert_eq!((holder(d, slot(target, 2)), garrisoned(d, slot(target, 2))), (second_home, troops(300)));
    assert_eq!((army(d, first).troops.count, army(d, second).troops.count), (troops(600), troops(700)));
    let rival = player(d, 8302);
    let attacker = deployed(rival, game_id, 2, 1500);
    beside(d, attacker, target, 2);
    refused(
        rival,
        game_id,
        garrison(rival, attacker, slot(target, 1), troops(100)),
        FIXTURE_START,
        "only the owner and his Aspect garrison this site",
    );
    applied(rival, game_id, fight(attacker, target), FIXTURE_START);
    assert_eq!((holder(d, slot(target, 3)), garrisoned(d, slot(target, 3))), (0, 0));
    assert_eq!((holder(d, slot(target, 2)), garrisoned(d, slot(target, 2))), (second_home, troops(300)));
    assert_eq!(owner_of(d, target.entity_id, game_id), owner_of(d, first_home, game_id));
    applied(owner, game_id, garrison(owner, first, slot(target, 3), troops(100)), FIXTURE_START);
    assert_eq!(garrisoned(d, slot(target, 3)), troops(100));
    applied(owner, game_id, withdraw(owner, slot(target, 3), first, troops(100)), FIXTURE_START);
    applied(rival, game_id, fight(attacker, target), FIXTURE_START);
    assert_eq!(owner_of(d, target.entity_id, game_id), owner_of(d, army(d, attacker).owner, game_id));
    assert_eq!(holding(d, target), 2);
    assert_cleared(d, target);
}

#[test]
#[should_panic(expected: "command disabled")]
fn frontier_disables_guard_attack_on_a_deep_garrison() {
    let (d, game_id) = setup(831);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let owner = player(d, 8310);
    let first = deployed(owner, game_id, 1, 1000);
    claim(owner, first, target, 0);
    applied(owner, game_id, garrison(owner, first, slot(target, 3), troops(400)), FIXTURE_START);
    let rival = player(d, 8311);
    let attacker = deployed(rival, game_id, 2, 1000);
    beside(d, attacker, target, 2);
    let guard = crate::troop_management::GuardSlot { structure_id: target.entity_id, slot: 3 };
    let attack = crate::combat_actions::GuardAttack { guard, explorer_id: attacker.explorer_id };
    execute_in_game(owner, game_id, Command::GuardAttack(attack), FIXTURE_START);
}

#[test]
#[should_panic(expected: "Deep garrisons only defend their site")]
fn a_deep_garrison_cannot_launch_a_guard_attack() {
    let (d, game_id) = setup(832);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let owner = player(d, 8320);
    let first = deployed(owner, game_id, 1, 1000);
    claim(owner, first, target, 0);
    applied(owner, game_id, garrison(owner, first, slot(target, 3), troops(400)), FIXTURE_START);
    let rival = player(d, 8321);
    let attacker = deployed(rival, game_id, 2, 1000);
    beside(d, attacker, target, 2);
    let guard = crate::troop_management::GuardSlot { structure_id: target.entity_id, slot: 3 };
    let attack = crate::combat_actions::GuardAttack { guard, explorer_id: attacker.explorer_id };
    let context = crate::commands::action_context(crate::tests::context(d.games, game_id));
    interact_with_state(
        d.games,
        || {
            let class_hash = crate::logic::release::class_of(game_id, crate::slots::COMBAT);
            IBattlesLibraryDispatcher { class_hash }.guard_attack(game_id, owner.actor, attack, context);
        },
    );
}

#[test]
fn deep_transfer_refuses_a_changed_source_or_slot_without_moving_troops() {
    let (d, game_id) = setup(85);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let key = deployed(d, game_id, 1, 1000);
    claim(d, key, target, 0);
    let guard = slot(target, 0);
    let held = army(d, key).troops.count;
    let vector = read_txt(@FileTrait::new("../fixtures/troop-transfer.txt"));
    let expected = *vector.at(vector.len() - 1);
    let Command::ManageTroops(ManageTroops::Transfer(accepted)) = garrison(d, key, guard, held) else {
        panic!("expected transfer");
    };
    assert_eq!(accepted.expected_loadout, expected);
    let command = |amount, expected_source_ends, expected_target_empty| {
        Command::ManageTroops(
            ManageTroops::Transfer(
                TransferTroopsCommand {
                    source: Army::Explorer(key.explorer_id),
                    target: guard_slot(guard),
                    amount,
                    expected_source_ends,
                    expected_target_empty,
                    expected_loadout: 0,
                },
            ),
        )
    };
    refused(d, game_id, command(held, false, true), FIXTURE_START, "transfer source now ends");
    refused(d, game_id, command(troops(1), false, false), FIXTURE_START, "transfer slot is now empty");
    refused(d, game_id, command(held, true, true), FIXTURE_START, "transfer loadout changed");
    assert_eq!(army(d, key).troops.count, held);
    assert_eq!(garrisoned(d, guard), 0);
    let partial = command(troops(1), false, true);
    applied(d, game_id, partial, FIXTURE_START);
    refused(d, game_id, partial, FIXTURE_START, "transfer slot now holds troops");
    assert_eq!(army(d, key).troops.count, held - troops(1));
    assert_eq!(garrisoned(d, guard), troops(1));
}

#[test]
fn a_player_holds_at_most_one_slot_per_deep_site_and_may_reinforce_or_regarrison_after_withdraw() {
    let (d, game_id) = setup(84);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let owner = player(d, 8400);
    let key = deployed(owner, game_id, 1, 1000);
    let home = army(d, key).owner;
    claim(owner, key, target, 0);
    applied(owner, game_id, garrison(d, key, slot(target, 3), troops(400)), FIXTURE_START);
    applied(owner, game_id, garrison(d, key, slot(target, 3), troops(100)), FIXTURE_START);
    assert_eq!((holder(d, slot(target, 3)), garrisoned(d, slot(target, 3))), (home, troops(500)));
    refused(
        owner,
        game_id,
        garrison(d, key, slot(target, 2), troops(100)),
        FIXTURE_START,
        "you already garrison a slot here",
    );

    let knights = army(d, key);
    set_explorer_fixture(
        d.games,
        key,
        ExplorerTroops {
            troops: crate::troops::Troops { tier: crate::troops::TroopTier::T2, ..knights.troops }, ..knights,
        },
    );
    refused(
        owner, game_id, garrison(d, key, slot(target, 3), troops(100)), FIXTURE_START, "slot holds another troop type",
    );
    refused(
        owner,
        game_id,
        garrison(d, key, slot(target, 2), troops(100)),
        FIXTURE_START,
        "you already garrison a slot here",
    );

    set_explorer_fixture(
        d.games,
        key,
        ExplorerTroops {
            troops: crate::troops::Troops { category: crate::troops::TroopType::Archer, ..knights.troops }, ..knights,
        },
    );
    refused(
        owner, game_id, garrison(d, key, slot(target, 3), troops(100)), FIXTURE_START, "slot holds another troop type",
    );
    refused(
        owner,
        game_id,
        garrison(d, key, slot(target, 2), troops(100)),
        FIXTURE_START,
        "you already garrison a slot here",
    );

    let ally = player(d, 8401);
    let ally_army = deployed(ally, game_id, 1, 1000);
    let ally_home = army(d, ally_army).owner;
    beside(d, ally_army, target, 1);
    applied(ally, game_id, garrison(ally, ally_army, slot(target, 2), troops(300)), FIXTURE_START);
    assert_eq!((holder(d, slot(target, 3)), holder(d, slot(target, 2))), (home, ally_home));

    set_explorer_fixture(d.games, key, knights);
    applied(owner, game_id, withdraw(d, slot(target, 3), key, troops(500)), FIXTURE_START);
    assert_eq!((holder(d, slot(target, 3)), garrisoned(d, slot(target, 3))), (0, 0));

    let withdrawn = army(d, key);
    set_explorer_fixture(
        d.games,
        key,
        ExplorerTroops {
            troops: crate::troops::Troops { category: crate::troops::TroopType::Archer, ..withdrawn.troops },
            ..withdrawn,
        },
    );
    applied(owner, game_id, garrison(d, key, slot(target, 3), troops(400)), FIXTURE_START);
    assert_eq!((holder(d, slot(target, 3)), garrisoned(d, slot(target, 3))), (home, troops(400)));
    assert_eq!(holder(d, slot(target, 2)), ally_home);

    let second_home: u64 = 9_084_002;
    interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            let original = state.structures.structures.read((game_id, home));
            state.structures.structures.write((game_id, second_home), original);
            state.deep.slots.write((game_id, target.entity_id, 3), second_home);
        },
    );
    refused(
        owner,
        game_id,
        garrison(d, key, slot(target, 1), troops(100)),
        FIXTURE_START,
        "you already garrison a slot here",
    );
}

#[test]
fn an_ally_garrisons_a_mine_and_a_core_its_aspect_holds_even_unguarded_but_holds_one_slot_a_site() {
    let (d, game_id) = setup(90);
    let mut seed = 9000;
    for kind in array![crate::rules::DEEP_MINE, crate::rules::DEEP_CORE] {
        let target = site(d, game_id, kind);
        let owner = player(d, seed);
        let first = deployed(owner, game_id, 1, 1000);
        let ally = player(d, seed + 1);
        let second = deployed(ally, game_id, 1, 1000);
        claim(owner, first, target, 0);
        beside(d, second, target, 1);
        assert_eq!(garrisoned(d, slot(target, 0)), 0);
        applied(ally, game_id, garrison(ally, second, slot(target, 3), troops(100)), FIXTURE_START);
        refused(
            ally,
            game_id,
            garrison(ally, second, slot(target, 2), troops(100)),
            FIXTURE_START,
            "you already garrison a slot here",
        );
        applied(owner, game_id, garrison(owner, first, slot(target, 2), troops(100)), FIXTURE_START);
        assert_eq!(holder(d, slot(target, 3)), army(d, second).owner);
        assert_eq!(holder(d, slot(target, 2)), army(d, first).owner);
        seed += 10;
    }
}

#[test]
fn an_owner_withdraws_to_his_own_army_and_an_emptied_slot_is_free_again() {
    let (d, game_id) = setup(85);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let owner = player(d, 8500);
    let first = deployed(owner, game_id, 1, 1000);
    let ally = player(d, 8501);
    let second = deployed(ally, game_id, 1, 1000);
    claim(owner, first, target, 0);
    beside(d, second, target, 1);
    applied(owner, game_id, garrison(owner, first, slot(target, 3), troops(400)), FIXTURE_START);
    refused(
        ally,
        game_id,
        withdraw(ally, slot(target, 3), second, troops(100)),
        FIXTURE_START,
        "slot belongs to another player",
    );
    applied(owner, game_id, withdraw(owner, slot(target, 3), first, troops(100)), FIXTURE_START);
    assert_eq!((garrisoned(d, slot(target, 3)), army(d, first).troops.count), (troops(300), troops(700)));
    applied(owner, game_id, withdraw(owner, slot(target, 3), first, troops(300)), FIXTURE_START);
    assert_eq!((holder(d, slot(target, 3)), garrisoned(d, slot(target, 3))), (0, 0));
    assert_eq!(army(d, first).troops.count, troops(1000));
    applied(ally, game_id, garrison(ally, second, slot(target, 3), troops(200)), FIXTURE_START);
    assert_eq!(holder(d, slot(target, 3)), army(d, second).owner);
}

#[test]
fn a_site_is_garrisoned_only_by_transfer_from_an_army_beside_it() {
    let (d, game_id) = setup(86);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let key = deployed(d, game_id, 1, 1000);
    claim(d, key, target, 0);
    applied(d, game_id, garrison(d, key, slot(target, 3), troops(100)), FIXTURE_START);
    let guard = crate::troop_management::GuardSlot { structure_id: target.entity_id, slot: 1 };
    let recruit = crate::troop_management::RecruitGuard {
        guard, category: crate::troops::TroopType::Knight, tier: crate::troops::TroopTier::T1, amount: troops(100),
    };
    let reason: ByteArray = "a Deep site is garrisoned by Transfer";
    refused(d, game_id, Command::ManageTroops(ManageTroops::RecruitGuard(recruit)), FIXTURE_START, reason.clone());
    refused(
        d,
        game_id,
        Command::ManageTroops(
            ManageTroops::RemoveGuard(crate::troop_management::GuardSlot { structure_id: target.entity_id, slot: 3 }),
        ),
        FIXTURE_START,
        reason,
    );
    let beside_coord = army(d, key).coord;
    set_explorer_fixture(
        d.games, key, ExplorerTroops { coord: crate::geometry::neighbor(beside_coord, 0), ..army(d, key) },
    );
    refused(d, game_id, garrison(d, key, slot(target, 2), troops(100)), FIXTURE_START, "armies are not adjacent");
}

#[test]
fn a_garrison_slot_is_capped_by_its_army_owners_realm_level() {
    let (d, game_id) = setup(87);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let key = deployed(d, game_id, 1, 1000);
    let home = ResourceKey { game_id, entity_id: army(d, key).owner };
    claim(d, key, target, 0);
    let level = world_test_support::tests::building_commands::realm_level(d, home);
    let rules = crate::tests::context(d.games, game_id).rules.unbox().troop_limit_config;
    let cap: u128 = crate::troops::max_army_size(rules, level, crate::troops::TroopTier::T1).into();
    let raised: u128 = crate::troops::max_army_size(rules, level + 1, crate::troops::TroopTier::T1).into();
    let large = army(d, key);
    set_explorer_fixture(
        d.games,
        key,
        ExplorerTroops { troops: crate::troops::Troops { count: troops(raised), ..large.troops }, ..large },
    );
    interact_with_state(
        d.games,
        || {
            let weights = crate::state::write().resources.weights;
            let weight = weights.read((game_id, key.explorer_id));
            weights
                .write(
                    (game_id, key.explorer_id),
                    crate::resources::Weight { capacity: weight.capacity * raised, ..weight },
                );
        },
    );
    refused(d, game_id, garrison(d, key, slot(target, 3), troops(cap + 1)), FIXTURE_START, "army size limit");
    world_test_support::tests::building_commands::level_up(d, home, FIXTURE_START);
    applied(d, game_id, garrison(d, key, slot(target, 3), troops(cap + 1)), FIXTURE_START);
    assert_eq!(garrisoned(d, slot(target, 3)), troops(cap + 1));
}

#[test]
fn beating_a_garrison_counts_its_size_for_the_cull_and_the_cleared_site_for_the_stand() {
    for (bane, expected) in array![(crate::banes::BLOOD_MOON, 1_u128), (crate::banes::ASH_FALL, 100)] {
        let (d, game_id) = setup(870 + bane.into());
        interact_with_state(d.games, || crate::state::write().banes.world_days.write((game_id, 0), Some(bane)));
        let target = site(d, game_id, crate::rules::DEEP_MINE);
        let holder_player = player(d, 8701);
        let guard = deployed(holder_player, game_id, 1, 100);
        let held = seize(holder_player, guard, target, 0);
        let rival = player(d, 8702);
        deployed(player(d, 8703), game_id, 2, 100);
        let attacker = deployed(rival, game_id, 2, 1500);
        beside(d, attacker, target, 1);
        let home = ResourceKey { game_id, entity_id: army(d, attacker).owner };
        assert_eq!(interact_with_state(d.games, || crate::logic::quests::read(home, 0).progress), 0);
        applied(rival, game_id, fight(attacker, target), FIXTURE_START);
        assert_eq!(holder(d, held), 0);
        assert_eq!(holding(d, target), 2);
        assert_eq!(interact_with_state(d.games, || crate::logic::quests::read(home, 0).progress), expected);
    }
}

#[test]
fn beating_a_rivals_deep_guard_counts_one_for_the_hunt_whatever_its_size() {
    let mut seed = 900_u64;
    while crate::quests::daily_quest(seed.into(), 0) != crate::quests::HUNT {
        seed += 1;
    }
    let (d, game_id) = setup(seed.into());
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let holder_player = player(d, 9001);
    let guard = deployed(holder_player, game_id, 1, 100);
    seize(holder_player, guard, target, 0);
    let rival = player(d, 9002);
    deployed(player(d, 9003), game_id, 2, 100);
    let attacker = deployed(rival, game_id, 2, 1500);
    beside(d, attacker, target, 1);
    let home = ResourceKey { game_id, entity_id: army(d, attacker).owner };
    world_test_support::tests::play_fixture::raise_army_cap(d, home, 5);
    applied(rival, game_id, fight(attacker, target), FIXTURE_START);
    assert_eq!(interact_with_state(d.games, || crate::logic::quests::read(home, 0).progress), 1);
}

#[test]
fn a_garrison_loses_the_rule_amount_each_tick_and_an_emptied_slot_is_released() {
    let (d, game_id) = setup(88);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let key = deployed(d, game_id, 1, 1000);
    let home = army(d, key).owner;
    let held = seize(d, key, target, 0);
    let rules = ring_of(d, target);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let touch = Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'tick' });
    let later = (FIXTURE_START / interval + 3) * interval;
    applied(d, game_id, touch, later);
    assert_eq!(garrisoned(d, held), troops(1000) - 3 * rules.poison);
    assert_eq!(holder(d, held), home);
    let ticks: u64 = (troops(1000) / rules.poison).try_into().unwrap();
    let drained = (FIXTURE_START / interval + ticks) * interval;
    applied(d, game_id, touch, drained);
    assert_eq!((holder(d, held), garrisoned(d, held)), (0, 0));
    assert_eq!(holding(d, target), 1);
}

#[test]
fn the_day_turn_ends_every_hold_loses_the_garrisons_and_restores_every_beast() {
    let (d, game_id) = setup(89);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let first = deployed(d, game_id, 1, 1000);
    let home = army(d, first).owner;
    let held = seize(d, first, target, 0);
    let ally = player(d, 8901);
    let second = deployed(ally, game_id, 1, 1000);
    let ally_home = army(d, second).owner;
    let allied = seize(ally, second, target, 1);
    assert_eq!((holder(d, held), holder(d, allied)), (home, ally_home));
    let tomorrow = world_test_support::tests::registrar::day_start(d, game_id, 1);
    applied(
        d, game_id, Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'turn' }), tomorrow,
    );
    applied(
        d, game_id, Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'turn' }), tomorrow,
    );
    assert!(interact_with_state(d.games, || crate::logic::deep_sites::is_ready(game_id, 1)));
    for index in 0..crate::deep::site_count(1) {
        let current = ResourceKey {
            game_id, entity_id: interact_with_state(d.games, || crate::logic::deep_sites::site_id(game_id, index)),
        };
        let row = interact_with_state(d.games, || crate::logic::deep_sites::site(current).unwrap());
        assert_eq!(row.day, 1);
        assert_eq!(beast(d, current), ring_of(d, current).guard);
        assert_eq!(holding(d, current), 0);
        assert_eq!(owner_of(d, current.entity_id, game_id), 0.try_into().unwrap());
        for index in 0..crate::rules::DEEP_GUARD_SLOTS {
            assert_eq!(holder(d, slot(current, index)), 0);
            if index != 0 {
                assert_eq!(garrisoned(d, slot(current, index)), 0);
            }
        }
    }
}

#[test]
fn deep_beast_marks_control_public_attacks() {
    for kind in opening_kinds() {
        let (d, game_id) = setup(860 + kind.into());
        let attacker = deployed(d, game_id, 1, 1500);
        let target = site(d, game_id, kind);
        beside(d, attacker, target, 0);
        wound_beast(d, target, 1000);
        applied(d, game_id, fight(attacker, target), FIXTURE_START);
        let guard = interact_with_state(
            d.games,
            || crate::logic::guards::guard(
                crate::guards::GuardKey { game_id, structure_id: target.entity_id, slot: 0 },
            ),
        );
        let (left, enemy) = if is_ranged(kind) {
            (1233_u128, 589_u128)
        } else {
            (1167, 500)
        };
        assert_eq!(army(d, attacker).troops.count, left * crate::rules::RESOURCE_PRECISION);
        assert_eq!(guard.troops.count, enemy * crate::rules::RESOURCE_PRECISION);
        assert_eq!(holding(d, target), 0);
    }
}

#[test]
fn public_attacks_apply_held_oaths_to_the_army_against_the_beast() {
    let values = snforge_std::fs::read_txt(@snforge_std::fs::FileTrait::new("../fixtures/oath-damage.txt"));
    let mut fields = values.span();
    let (d, game_id) = setup(871);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    wound_beast(d, target, 1000);
    let rival = player(d, 8701);
    let attacker = deployed(rival, game_id, 2, 1000);
    beside(d, attacker, target, 1);
    for exchange in 0_u8..2 {
        let (a, _, ao, _, ag, bg): (crate::troops::TroopType, crate::troops::TroopType, u16, u16, bool, bool) =
            Serde::deserialize(
            ref fields,
        )
            .unwrap();
        let (before_a, _, after_a, after_b): (u128, u128, u128, u128) = Serde::deserialize(ref fields).unwrap();
        assert!(!ag && !bg);
        if exchange == 0 {
            prepare_oath_combatant(d, attacker, a, ao, before_a);
        }
        assert_eq!(army(d, attacker).troops.count, before_a * crate::rules::RESOURCE_PRECISION);
        applied(rival, game_id, fight(attacker, target), FIXTURE_START);
        assert_eq!(army(d, attacker).troops.count, after_a * crate::rules::RESOURCE_PRECISION);
        assert_eq!(beast(d, target), after_b * crate::rules::RESOURCE_PRECISION);
        assert_eq!(holding(d, target), 0);
    }
}

fn prepare_oath_combatant(
    d: Deployment, key: ExplorerKey, category: crate::troops::TroopType, oaths: u16, count: u128,
) {
    let mut row = army(d, key);
    row.troops.count = count * crate::rules::RESOURCE_PRECISION;
    row.troops.category = category;
    row.troops.battle_cooldown_end = 0;
    interact_with_state(
        d.games,
        || {
            let progress = crate::logic::progression::read(key).unwrap();
            crate::logic::progression::write(
                key, crate::progression::ArmyProgress { oaths, oath_slots: 4, ..progress },
            );
        },
    );
    world_test_support::tests::resource_commands::set_explorer_fixture(d.games, key, row);
}

#[derive(Drop, Serde)]
struct ArrivalVector {
    size: u8,
    point: u8,
    first: u32,
    occupied: Span<u32>,
    total: u32,
    tiles: Span<(u8, u8)>,
}

fn arrival_vectors() -> Span<ArrivalVector> {
    let data = snforge_std::fs::read_txt(@snforge_std::fs::FileTrait::new("../fixtures/deep-map-arrivals.txt"));
    let mut fields = data.span();
    let rows: Span<ArrivalVector> = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    assert_eq!(rows.len(), 8);
    rows
}

fn axial(pair: (u8, u8)) -> (i32, i32) {
    let (q, r) = pair;
    (Into::<u8, i32>::into(q) - 36, Into::<u8, i32>::into(r) - 36)
}

fn arrival_key_before(point: u8, origin: (i32, i32), left: (i32, i32), right: (i32, i32)) -> bool {
    let (gq, gr) = origin;
    let (lq, lr) = left;
    let (rq, rr) = right;
    let l = crate::deep::axial_distance(lq - gq, lr - gr);
    let r = crate::deep::axial_distance(rq - gq, rr - gr);
    l < r
        || (l == r
            && crate::deep::arrives_before(
                crate::deep::arrival_priority(point, lq, lr), crate::deep::arrival_priority(point, rq, rr),
            ))
}

fn start_and_tail_match_pure_arrival_order(row: @ArrivalVector, spacing: u32) {
    let settings = crate::logic::deep_rules::rules();
    let origin = crate::deep::gate(*row.size, *row.point, spacing, settings);
    let gate_axial = crate::deep::to_axial(origin, spacing);
    let tiles = *row.tiles;
    assert_eq!(axial(*tiles.at(0)), gate_axial);
    let radius: i32 = crate::deep::gate_radius(settings, *row.size).try_into().unwrap();
    let mut sites: core::dict::Felt252Dict<bool> = Default::default();
    for index in 0..crate::deep::site_count(*row.size) {
        let tile = crate::deep::site_place(crate::deep::site_slot(index), spacing, settings);
        let (q, r) = crate::deep::to_axial(tile, spacing);
        sites.insert(axial_index(q, r), true);
    }
    for index in 0_u32..110 {
        let expected = axial(*tiles.at(index));
        let (q, r) = expected;
        let tile = crate::deep::to_coord(q, r, spacing);
        assert_eq!(crate::deep::to_axial(tile, spacing), expected);
        assert!(crate::deep::from_heart(tile, spacing) <= crate::deep::gate_radius(settings, *row.size).into());
        assert!(!sites.get(axial_index(q, r)));
        if index != 0 {
            assert!(arrival_key_before(*row.point, gate_axial, axial(*tiles.at(index - 1)), expected));
        }
    }
    let prefix = axial(*tiles.at(99));
    let suffix = axial(*tiles.at(100));
    let mut count = 0;
    let mut before = 0;
    let mut after = 0;
    let mut q = -radius;
    while q <= radius {
        let mut r = -radius;
        while r <= radius {
            if crate::deep::axial_distance(q, r) <= radius && !sites.get(axial_index(q, r)) {
                let position = (q, r);
                count += 1;
                if arrival_key_before(*row.point, gate_axial, position, prefix) {
                    before += 1;
                }
                if arrival_key_before(*row.point, gate_axial, suffix, position) {
                    after += 1;
                }
            }
            r += 1;
        }
        q += 1;
    }
    assert_eq!(count, *row.total);
    assert_eq!(before, 99);
    assert_eq!(after, 9);
}

fn axial_index(q: i32, r: i32) -> felt252 {
    let column: u32 = (q + 36).try_into().unwrap();
    let row: u32 = (r + 36).try_into().unwrap();
    (column * 73 + row).into()
}

#[test]
fn arrival_order_has_the_exact_prefix_and_tail_at_both_spacings() {
    for row in arrival_vectors() {
        start_and_tail_match_pure_arrival_order(row, 100);
        start_and_tail_match_pure_arrival_order(row, 1024);
    }
}

fn block_tile(game_id: u32, coord: crate::troops::Coord, index: u32) {
    let block = crate::map::TileOccupancy {
        entity_id: 9_000_000 + Into::<u32, u64>::into(index),
        category: crate::taxonomy::DEEP_SITE_OCCUPIER,
        is_structure: true,
    };
    let key = (game_id, coord.alt, coord.x, coord.y);
    crate::state::write().map.occupancy.write(key, crate::map::occupancy_bits(block));
}

#[test]
fn the_first_thirty_arrivals_and_a_scattered_occupancy_match_the_vectors() {
    let (d, game_id) = setup(200);
    let settings = crate::logic::deep_rules::rules();
    let spacing = crate::logic::settlement::spacing();
    let context = crate::tests::context(d.games, game_id);
    for row in arrival_vectors() {
        interact_with_state(
            d.games,
            || {
                let tiles = *row.tiles;
                let mut filled = array![];
                for index in crate::deep::site_count(1)..crate::deep::site_count(*row.size) {
                    let tile = crate::deep::site_place(crate::deep::site_slot(index), spacing, settings);
                    let blocker: u32 = 100 + index.into();
                    block_tile(game_id, tile, blocker);
                    filled.append((tile, blocker));
                }
                for index in 0_u32..30 {
                    let (q, r) = axial(*tiles.at(index));
                    let expected = crate::deep::to_coord(q, r, spacing);
                    assert_eq!(crate::logic::deep::arrival_at(game_id, *row.size, *row.point, context), expected);
                    block_tile(game_id, expected, index);
                    filled.append((expected, index));
                }
                for index in *row.occupied {
                    if *index >= 30 {
                        let (q, r) = axial(*tiles.at(*index));
                        let tile = crate::deep::to_coord(q, r, spacing);
                        if crate::logic::map::occupancy(crate::geometry::tile_key(game_id, tile)).is_none() {
                            block_tile(game_id, tile, *index);
                            filled.append((tile, *index));
                        }
                    }
                }
                let (q, r) = axial(*tiles.at(*row.first));
                assert_eq!(
                    crate::logic::deep::arrival_at(game_id, *row.size, *row.point, context),
                    crate::deep::to_coord(q, r, spacing),
                );
                for (tile, _) in filled.span() {
                    crate::state::write().map.occupancy.write((game_id, *tile.alt, *tile.x, *tile.y), 0);
                }
            },
        );
    }
}

fn fill_arrival_board(game_id: u32, size: u8, point: u8, leave_last: bool) -> crate::troops::Coord {
    let spacing = crate::logic::settlement::spacing();
    let radius: i32 = crate::deep::gate_radius(crate::logic::deep_rules::rules(), size).try_into().unwrap();
    let last = crate::deep::to_coord(if point == 0 {
        radius
    } else {
        -radius
    }, 0, spacing);
    let mut q = -radius;
    while q <= radius {
        let mut r = -radius;
        while r <= radius {
            if crate::deep::axial_distance(q, r) <= radius {
                let tile = crate::deep::to_coord(q, r, spacing);
                if (!leave_last || tile != last)
                    && crate::logic::map::occupancy(crate::geometry::tile_key(game_id, tile)).is_none() {
                    block_tile(game_id, tile, axial_index(q, r).try_into().unwrap());
                }
            }
            r += 1;
        }
        q += 1;
    }
    last
}

fn crowded_arrival(size: u8, point: u8, leave_last: bool) {
    let (d, game_id) = setup(203);
    let context = crate::tests::context(d.games, game_id);
    interact_with_state(
        d.games,
        || {
            let expected = fill_arrival_board(game_id, size, point, leave_last);
            let tile = crate::logic::deep::arrival_at(game_id, size, point, context);
            assert_eq!(tile, expected);
        },
    );
}

#[test]
fn arrival_reaches_the_farthest_free_tile_at_every_size() {
    for size in 1_u8..3 {
        crowded_arrival(size, 0, true);
        crowded_arrival(size, 2, true);
    }
}

#[test]
#[should_panic(expected: "Deep is full")]
fn a_full_size_one_deep_refuses_arrival_at_point_zero() {
    crowded_arrival(1, 0, false);
}

#[test]
#[should_panic(expected: "Deep is full")]
fn a_full_size_one_deep_refuses_arrival_at_point_two() {
    crowded_arrival(1, 2, false);
}

#[test]
#[should_panic(expected: "Deep is full")]
fn a_full_size_two_deep_refuses_arrival_at_point_zero() {
    crowded_arrival(2, 0, false);
}

#[test]
#[should_panic(expected: "Deep is full")]
fn a_full_size_two_deep_refuses_arrival_at_point_two() {
    crowded_arrival(2, 2, false);
}

#[derive(Serde, Drop)]
struct PreparationVector {
    game_id: u32,
    day: u64,
    entries: u32,
    retry: bool,
    incoming: u256,
    root: u256,
    draw: u256,
    prior_mask: u8,
    mask: u8,
    size: u8,
    arrangement: u8,
    mirror: u8,
    points: Span<u8>,
    gates_100: Span<(u32, u32)>,
    gates_1024: Span<(u32, u32)>,
    kinds: Span<u8>,
    ring_draws: Span<u256>,
}

fn prepare_vector_game(expected_game: u32) {
    let data = snforge_std::fs::read_txt(@snforge_std::fs::FileTrait::new("../fixtures/deep-map-days.txt"));
    let mut fields = data.span();
    let _: Span<(Span<felt252>, felt252)> = Serde::deserialize(ref fields).unwrap();
    let rows: Span<PreparationVector> = Serde::deserialize(ref fields).unwrap();
    assert_eq!(rows.len(), 16);
    assert!(fields.is_empty());
    let d = world_test_support::tests::registrar::setup();
    interact_with_state(d.games, || crate::state::write().registrar.next_game.write(expected_game));
    for row in rows {
        let day = *row.day;
        let game_id = *row.game_id;
        if game_id != expected_game {
            continue;
        }
        if day == 0 {
            let seed: felt252 = (*row.root).try_into().unwrap();
            let name: felt252 = game_id.into();
            let params = world_test_support::tests::play_fixture::fixture_params(name);
            assert_eq!(
                world_test_support::tests::play_fixture::create_game(
                    d.games, crate::registrar::CreateGameParams { seed, ..params },
                ),
                game_id,
            );
        } else {
            let context = crate::tests::context(d.games, game_id);
            let now = world_test_support::tests::registrar::day_start(d, game_id, day);
            interact_with_state(
                d.games,
                || {
                    let state = crate::state::write();
                    let previous = state.deep.latest_day.read(game_id).unwrap();
                    if !*row.retry {
                        state.deep.realms_entered.write((game_id, previous), *row.entries);
                    }
                    assert!(
                        crate::logic::deep_sites::rollover_unbudgeted_for_test(
                            game_id,
                            crate::commands::ExecutionContext { timestamp: now, raw_root: *row.incoming, ..context },
                        ),
                    );
                    crate::logic::deep_sites::prepare_day(game_id, day, *row.incoming);
                },
            );
        }
        interact_with_state(
            d.games,
            || {
                let state = crate::state::read();
                assert_eq!(state.deep.day_draws.read((game_id, day)), Some(*row.root));
                assert_eq!(state.deep.seat_bags.read((game_id, day / crate::deep::SEAT_BAG_DAYS)), *row.mask);
                let record = crate::logic::deep_sites::day_record(game_id, day).unwrap();
                assert_eq!(
                    (record.size, record.arrangement, record.mirror), (*row.size, *row.arrangement, *row.mirror),
                );
                assert!(crate::logic::deep_sites::is_ready(game_id, day));
                let kinds = *row.kinds;
                for index in 0..crate::deep::site_count(record.size) {
                    let entity_id = crate::logic::deep_sites::site_id(game_id, index);
                    let site = crate::logic::deep_sites::site(ResourceKey { game_id, entity_id }).unwrap();
                    assert_eq!((site.day, site.kind), (day, *kinds.at(index.into())));
                }
            },
        );
    }
}

#[test]
fn preparing_days_keeps_the_draw_and_publishes_the_vector_sites() {
    prepare_vector_game(7);
}

#[test]
fn preparing_days_handles_a_full_bag_and_the_growth_of_the_first_day() {
    prepare_vector_game(8);
}

#[test]
fn multiple_armies_count_once_and_two_homes_of_an_owner_count_twice() {
    let (d, game_id) = setup(81);
    let first = deployed(d, game_id, 1, 10);
    let home = army(d, first).owner;
    let second = slot_army(d, RealmSlotKey { game_id, structure_id: home, slot: 1 });
    descend(d, ExplorerKey { game_id, explorer_id: second }, FIXTURE_START);
    interact_with_state(
        d.games,
        || {
            let state = crate::state::read();
            assert_eq!(state.deep.realms_entered.read((game_id, 0)), 1);
            let other_home = home + 1_000_000;
            let copy = state.structures.structures.read((game_id, home));
            crate::state::write().structures.structures.write((game_id, other_home), copy);
            let context = crate::tests::read_context(game_id);
            crate::logic::deep_sites::count_entry(game_id, other_home, context);
            crate::logic::deep_sites::count_entry(game_id, other_home, context);
            assert_eq!(state.deep.realms_entered.read((game_id, 0)), 2);
        },
    );
}

fn deep_tick(d: Deployment, key: ExplorerKey) -> Option<u64> {
    interact_with_state(d.games, || crate::state::read().deep.army_ticks.read((key.game_id, key.explorer_id)))
}

fn crowd_the_gate(d: Deployment, game_id: u32, gate: crate::troops::Coord, living: ExplorerKey) -> u32 {
    let spacing = crate::logic::settlement::spacing();
    let radius = crate::deep::from_heart(gate, spacing);
    let (gq, gr) = crate::deep::to_axial(gate, spacing);
    let occupant = crate::map::occupancy_bits(
        crate::map::TileOccupancy {
            entity_id: living.explorer_id, category: crate::taxonomy::EXPLORER_KNIGHT_T1_OCCUPIER, is_structure: false,
        },
    );
    interact_with_state(
        d.games,
        || {
            let mut crowded: u32 = 0;
            let mut dq: i32 = -2;
            while dq <= 2 {
                let mut dr: i32 = -2;
                while dr <= 2 {
                    let tile = crate::deep::to_coord(gq + dq, gr + dr, spacing);
                    if crate::deep::axial_distance(dq, dr) <= 2
                        && crate::deep::from_heart(tile, spacing) <= radius
                        && crate::logic::map::occupancy(crate::geometry::tile_key(game_id, tile)).is_none() {
                        crate::state::write().map.occupancy.write((game_id, tile.alt, tile.x, tile.y), occupant);
                        crowded += 1;
                    }
                    dr += 1;
                }
                dq += 1;
            }
            crowded
        },
    )
}

fn arrival_for_aspect_one(d: Deployment, game_id: u32, now: u64) -> (crate::troops::Coord, u128) {
    let context = crate::commands::ExecutionContext { timestamp: now, ..crate::tests::context(d.games, game_id) };
    interact_with_state(
        d.games,
        || {
            let day = crate::state::read().deep.latest_day.read(game_id).unwrap();
            let record = crate::logic::deep_sites::day_record(game_id, day).unwrap();
            let point = crate::deep::point_of(record.arrangement, record.mirror, 1);
            let before = core::testing::get_available_gas();
            let tile = crate::logic::deep::arrival_at(game_id, record.size, point, context);
            (tile, before - core::testing::get_available_gas())
        },
    )
}

#[test]
fn an_arrival_passes_live_armies_around_the_gate_without_settling_them_and_reaps_a_dead_one() {
    let (d, game_id) = setup(204);
    let loss = crate::logic::deep_rules::ring_rules(1, 3).poison;
    let dying = deployed(d, game_id, 1, 3 * loss / crate::rules::RESOURCE_PRECISION);
    let gate = gate(d, game_id, 1);
    assert_eq!(army(d, dying).coord, gate);
    let living = deployed(player(d, 20401), game_id, 1, 500);
    assert!(crowd_the_gate(d, game_id, gate, living) > 6);
    let last = deep_tick(d, living).unwrap();
    assert_eq!(deep_tick(d, dying), Some(last));
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let living_record = army(d, living);
    let (tile, gas) = arrival_for_aspect_one(d, game_id, (last + 2) * interval);
    println!("crowded Deep arrival: {} gas", gas);
    let (tq, tr) = crate::deep::to_axial(tile, crate::logic::settlement::spacing());
    let (gq, gr) = crate::deep::to_axial(gate, crate::logic::settlement::spacing());
    assert!(crate::deep::axial_distance(tq - gq, tr - gr) > 2);
    assert_eq!(deep_tick(d, living), Some(last));
    assert_eq!(deep_tick(d, dying), Some(last));
    assert_eq!(army(d, living), living_record);
    let (reaped, _) = arrival_for_aspect_one(d, game_id, (last + 3) * interval);
    assert_eq!(reaped, gate);
    assert!(interact_with_state(d.games, || crate::logic::troops::explorer(dying)).is_none());
    assert_eq!(deep_tick(d, living), Some(last));
}
