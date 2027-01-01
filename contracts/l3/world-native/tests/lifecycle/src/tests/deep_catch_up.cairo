use snforge_std::fs::{FileTrait, read_txt};
use snforge_std::{EventSpyTrait, EventsFilterTrait, interact_with_state, spy_events};
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::{TestAction, create_game, fixture_params, play};
use world_test_support::tests::resource_commands::execute_in_game;
use crate::commands::Command;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::troop_management::{ManageTroops, TransferTroopsCommand};
use crate::troops::ExplorerKey;
use super::army_activity::player;
use super::deep_sites::{
    applied, assert_an_army_loses_each_rings_poison, assert_board_matches_the_table, beside, deployed, fight, garrison,
    ring_of, slot, withdraw, wound_beast,
};

const TICK: u64 = crate::balance::rules::TICK_CONFIG.armies_tick_in_seconds;
const START: u64 = world_test_support::tests::play_fixture::FIXTURE_START;
const MAX_EVENTS: u32 = 1000;
const EXECUTE_MAX_SIERRA_GAS: u128 = 1100000000;
const CEILING_EVENTS: u32 = 900;
const CEILING_GAS: u128 = 880000000;
const ROLL_CEILING_EVENTS: u32 = 450;
const ROLL_CEILING_GAS: u128 = 440000000;
const TURN_TICKS: u64 = 30;

#[derive(Copy, Drop)]
struct Shape {
    sites: u8,
    guards_per_site: u8,
    troops: u128,
    poisoned_ticks: u128,
}

#[derive(Drop)]
struct Cost {
    gas: u128,
    events: u32,
    paid_ticks: u64,
    refusal: ByteArray,
}

fn empire_cap() -> u128 {
    crate::balance::rules::TROOP_LIMIT_CONFIG.empire_deployment_cap.into()
}

fn settlement_cap() -> u128 {
    crate::balance::rules::TROOP_LIMIT_CONFIG.settlement_deployment_cap.into()
}

fn full_race() -> u32 {
    crate::balance::race::RACE_GOAL.height
}

fn every_site_at_the_empire_cap() -> Shape {
    Shape { sites: 13, guards_per_site: crate::rules::DEEP_GUARD_SLOTS, troops: empire_cap(), poisoned_ticks: 0 }
}

fn every_site_held_by_two_settlement_armies() -> Shape {
    Shape { sites: 13, guards_per_site: 2, troops: settlement_cap(), poisoned_ticks: 0 }
}

fn one_guard_on_every_site() -> Shape {
    Shape { sites: 13, guards_per_site: 1, troops: empire_cap(), poisoned_ticks: 0 }
}

fn guards_dying_on_tick(tick: u128) -> Shape {
    Shape { troops: 0, poisoned_ticks: tick, ..one_guard_on_every_site() }
}

fn the_rehearsal_guard() -> Shape {
    Shape { sites: 1, guards_per_site: 1, troops: settlement_cap(), poisoned_ticks: 0 }
}

fn held_deep(
    seed: felt252, height_left: u32, shape: Shape,
) -> (Deployment, u32, Span<GuardKey>, Deployment, Span<u64>) {
    let held = held_deep_in(long_first_day(seed), shape);
    let (d, game_id, _, _, _) = held;
    interact_with_state(
        d.games, || crate::state::write().season.aspect_heights.write((game_id, 1), full_race() - height_left),
    );
    let unit = crate::tests::context(d.games, game_id).rules.unbox().day_unit_seconds;
    let day = interact_with_state(d.games, || crate::days::day_at_index(crate::logic::game::game(game_id), unit, 0));
    assert!(day.end >= START + 600 * TICK, "the first day must hold the longest catch-up");
    held
}

fn long_first_day(seed: felt252) -> felt252 {
    let mut seed = seed;
    while first_day_end(seed) <= START + 610 * TICK {
        seed += 1;
    }
    seed
}

fn first_day_end(seed: felt252) -> u64 {
    let end = START + world_test_support::tests::play_fixture::FIXTURE_SEASON_SECONDS;
    let game = crate::game::GameRegistry {
        name: 0,
        family: crate::game::FRONTIER,
        settled: false,
        dev_mode_on: false,
        start_settling_at: START,
        start_main_at: START,
        end_at: end,
        seed,
        scheduled_end_at: end,
        clock_scale: 1,
    };
    crate::days::day_at_index(game, crate::balance::rules::SWITCHES.day_unit_seconds, 0).end
}

fn held_deep_in(seed: felt252, shape: Shape) -> (Deployment, u32, Span<GuardKey>, Deployment, Span<u64>) {
    let (d, game_id) = super::aspects::setup_aspects(seed);
    assert!(shape.sites <= site_count(d, game_id), "more sites than the Deep holds");
    let first = site_at(d, game_id, 0);
    let mut members = array![];
    let mut homes = array![];
    for index in 0_u8..shape.guards_per_site {
        let member = player(d, seed * 100 + index.into());
        let key = deployed(member, game_id, 1, 10);
        if index == 0 {
            beside(d, key, first, 0);
            wound_beast(d, first, 0);
            applied(member, game_id, fight(key, first), START);
        }
        members.append(member);
        homes.append(super::army_activity::army(d, key).owner);
    }
    let homes = homes.span();
    let mut guards = array![];
    for index in 0..shape.sites {
        let site = site_at(d, game_id, index);
        hold_site(d, site, *homes.at(0));
        let troops = shape.troops + shape.poisoned_ticks * poison_a_tick(d, site);
        for place in 0_u8..shape.guards_per_site {
            let key = slot(site, place);
            seat_garrison(d, key, *homes.at(place.into()), troops);
            guards.append(key);
        }
    }
    (d, game_id, guards.span(), *members.at(0), homes)
}

fn poison_a_tick(d: Deployment, site: ResourceKey) -> u128 {
    ring_of(d, site).poison / crate::rules::RESOURCE_PRECISION
}

fn site_count(d: Deployment, game_id: u32) -> u8 {
    interact_with_state(d.games, || crate::deep::site_count(crate::logic::deep_sites::size_today(game_id)))
}

fn site_at(d: Deployment, game_id: u32, index: u8) -> ResourceKey {
    let entity_id = interact_with_state(d.games, || crate::logic::deep_sites::site_id(game_id, index));
    ResourceKey { game_id, entity_id }
}

fn hold_site(d: Deployment, site: ResourceKey, home: u64) {
    interact_with_state(
        d.games,
        || {
            let holder = ResourceKey { game_id: site.game_id, entity_id: home };
            let owner = crate::logic::structures::owner(holder);
            let aspect = crate::logic::aspects::home_aspect(holder);
            let state = crate::state::write();
            let key = (site.game_id, site.entity_id);
            let record = state.structures.structures.read(key);
            let row = state.deep.sites.read(key).unwrap();
            state.structures.structures.write(key, crate::structures::StructureRecord { owner, ..record });
            state.deep.sites.write(key, Some(crate::deep::DeepSite { aspect, ..row }));
        },
    );
}

fn seat_garrison(d: Deployment, key: GuardKey, home: u64, troops: u128) {
    interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            let storage_key = (key.game_id, key.structure_id, key.slot);
            let guard = crate::guards::Guard {
                troops: crate::troops::Troops {
                    category: crate::troops::TroopType::Knight,
                    tier: crate::troops::TroopTier::T1,
                    count: troops * crate::rules::RESOURCE_PRECISION,
                    ..Default::default(),
                },
                ..Default::default(),
            };
            state.guards.guards.write(storage_key, guard);
            state.deep.slots.write(storage_key, home);
        },
    );
}

fn first_army(d: Deployment, game_id: u32, home: u64) -> ExplorerKey {
    let explorer_id = interact_with_state(d.games, || crate::state::read().troops.home_armies.read((game_id, home, 0)));
    ExplorerKey { game_id, explorer_id }
}

#[inline(never)]
fn measured(d: Deployment, game_id: u32, command: Command, now: u64) -> Cost {
    measured_root(d, game_id, command, now, 987654321)
}

#[inline(never)]
fn measured_root(d: Deployment, game_id: u32, command: Command, now: u64, root: u256) -> Cost {
    let mut events = spy_events();
    let before = core::testing::get_available_gas();
    let accepted = play(d.games, TestAction { game_id, actor: d.actor, command }, root, now);
    let gas = before - core::testing::get_available_gas();
    let refusal = if accepted {
        ""
    } else {
        world_test_support::tests::play_fixture::rejection(ref events, d.games).reason
    };
    let paid_ticks = interact_with_state(d.games, || crate::state::read().deep.paid_tick.read(game_id).unwrap());
    Cost { gas, events: events.get_events().emitted_by(d.games).events.len(), paid_ticks, refusal }
}

fn nudge(home: u64) -> Command {
    Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'nudge' })
}

#[derive(Copy, Drop)]
struct Plays {
    count: u32,
    gas: u128,
    events: u32,
}

fn paid(d: Deployment, game_id: u32) -> u64 {
    interact_with_state(d.games, || crate::state::read().deep.paid_tick.read(game_id).unwrap())
}

fn play_until_caught_up(owner: Deployment, game_id: u32, home: u64, now: u64) -> Plays {
    let mut plays = Plays { count: 0, gas: 0, events: 0 };
    loop {
        let before = paid(owner, game_id);
        let cost = measured(owner, game_id, nudge(home), now);
        plays =
            Plays {
                count: plays.count + 1,
                gas: core::cmp::max(plays.gas, cost.gas),
                events: core::cmp::max(plays.events, cost.events),
            };
        if cost.paid_ticks == before || cost.paid_ticks >= now / TICK {
            break;
        }
    }
    plays
}

fn catch_up(seed: felt252, shape: Shape, boundaries: u64) -> Plays {
    let (_, game_id, _, owner, homes) = held_deep(seed, full_race(), shape);
    let now = START + boundaries * TICK;
    let plays = play_until_caught_up(owner, game_id, *homes.at(0), now);
    report(boundaries, shape, plays);
    assert_eq!(paid(owner, game_id), now / TICK);
    plays
}

fn report(boundaries: u64, shape: Shape, plays: Plays) {
    println!(
        "deep catch-up: {} boundaries, {} sites x {} garrisons of {} troops: {} plays, at most {} gas and {} events a play",
        boundaries,
        shape.sites,
        shape.guards_per_site,
        shape.troops,
        plays.count,
        plays.gas,
        plays.events,
    );
}

fn assert_within_one_transaction(plays: Plays) {
    assert!(plays.gas < EXECUTE_MAX_SIERRA_GAS, "catch-up exceeds the execution gas limit");
    assert!(plays.events <= MAX_EVENTS, "catch-up exceeds the transaction event limit");
}

fn walked(
    seed: felt252, shape: Shape, height_left: u32, boundaries: u64, cuts: u64,
) -> (felt252, Option<crate::race::RaceResult>) {
    let (d, game_id, guards, owner, homes) = held_deep(seed, height_left, shape);
    for cut in 1..cuts + 1 {
        play_until_caught_up(owner, game_id, *homes.at(0), START + boundaries * cut / cuts * TICK);
    }
    (digest(d, game_id, guards, homes), interact_with_state(d.games, || crate::logic::race::result(game_id)))
}

fn digest(d: Deployment, game_id: u32, guards: Span<GuardKey>, homes: Span<u64>) -> felt252 {
    interact_with_state(
        d.games,
        || {
            let mut values: Array<felt252> = array![];
            for key in guards {
                values.append(crate::logic::guards::guard(*key).troops.count.into());
                values.append(place_in(homes, crate::logic::deep_garrisons::home(*key)).into());
            }
            append_accounting(ref values, game_id, homes);
            values.append(crate::state::read().deep.paid_tick.read(game_id).unwrap().into());
            core::poseidon::poseidon_hash_span(values.span())
        },
    )
}

fn place_in(homes: Span<u64>, home: u64) -> u32 {
    if home == 0 {
        return 0;
    }
    let mut place = 0;
    while *homes.at(place) != home {
        place += 1;
    }
    place + 1
}

fn append_accounting(ref values: Array<felt252>, game_id: u32, homes: Span<u64>) {
    let state = crate::state::read();
    for home in homes {
        let key = ResourceKey { game_id, entity_id: *home };
        values.append(crate::logic::resources::balance(key, crate::resources::ESSENCE).into());
        values.append(crate::logic::resources::balance(key, crate::resources::LABOR).into());
        let member = crate::logic::race::member(key);
        values.append(member.glory.into());
        values.append(member.contribution.into());
    }
    for aspect in 1_u8..5 {
        values.append(state.season.aspect_heights.read((game_id, aspect)).into());
        values.append(altar_minutes(game_id, aspect).into());
    }
}

fn altar_minutes(game_id: u32, aspect: u8) -> u32 {
    let bar = crate::logic::altars::minutes(crate::race::AspectKey { game_id, aspect });
    bar.traveller + bar.hunter + bar.worker + bar.warrior
}

fn cap(guards: u64) -> u64 {
    crate::rules::DEEP_CATCH_UP_GUARD_TICKS / guards
}

fn guard_count(shape: Shape) -> u64 {
    shape.sites.into() * shape.guards_per_site.into()
}

fn first_play(seed: felt252, shape: Shape, boundaries: u64) -> Plays {
    let (_, game_id, guards, owner, homes) = held_deep(seed, full_race(), shape);
    let cost = measured(owner, game_id, nudge(*homes.at(0)), START + boundaries * TICK);
    let plays = Plays { count: 1, gas: cost.gas, events: cost.events };
    report(boundaries, shape, plays);
    let walked = core::cmp::min(boundaries, cap(guards.len().into()));
    assert_eq!(cost.paid_ticks, START / TICK + walked);
    plays
}

#[test]
fn one_tick_with_every_site_full_fits_one_play() {
    assert_within_one_transaction(catch_up(1, every_site_at_the_empire_cap(), 1));
}

#[test]
fn five_missed_ticks_with_every_site_full_fit_one_play() {
    assert_within_one_transaction(catch_up(9, every_site_at_the_empire_cap(), 5));
}

#[test]
fn the_capped_play_of_a_long_gap_with_every_site_full_fits() {
    assert_within_one_transaction(first_play(4, every_site_at_the_empire_cap(), 599));
}

#[test]
fn every_settlement_guard_dying_in_a_gap_fits_every_play() {
    assert_within_one_transaction(catch_up(10, every_site_held_by_two_settlement_armies(), 30));
}

fn to_the_day_turn(d: Deployment, game_id: u32, ticks_before: u64) -> u64 {
    let unit = crate::tests::context(d.games, game_id).rules.unbox().day_unit_seconds;
    let end = interact_with_state(
        d.games, || crate::days::day_at_index(crate::logic::game::game(game_id), unit, 0).end,
    );
    let tick = end / TICK - ticks_before;
    interact_with_state(
        d.games, || {
            let write = crate::state::write();
            write.deep.paid_tick.write(game_id, Some(tick));
        },
    );
    end
}

fn rolled_sites(d: Deployment, game_id: u32, day: u64) -> u8 {
    interact_with_state(
        d.games,
        || {
            let mut rolled = 0;
            for index in 0..crate::deep::site_count(crate::logic::deep_sites::size_today(game_id)) {
                let key = ResourceKey { game_id, entity_id: crate::logic::deep_sites::site_id(game_id, index) };
                if crate::logic::deep_sites::site(key).map(|row| row.day == day).unwrap_or(false) {
                    rolled += 1;
                }
            }
            rolled
        },
    )
}

fn fresh_army(d: Deployment, source: ExplorerKey, explorer_id: u64, end: u64, target: ResourceKey) -> ExplorerKey {
    let key = ExplorerKey { game_id: source.game_id, explorer_id };
    interact_with_state(
        d.games,
        || {
            let read = crate::state::read();
            let write = crate::state::write();
            let from = (source.game_id, source.explorer_id);
            let to = (source.game_id, explorer_id);
            write.troops.army_days.write(to, Some(1));
            write.troops.combat.write(to, read.troops.combat.read(from));
            write.troops.progress.write(to, read.troops.progress.read(from));
            write.resources.resource_exists.write(to, true);
            write.deep.army_ticks.write(to, Some(end / TICK));
            let coord = crate::geometry::neighbor(crate::logic::map::entity_coord(target).unwrap(), 3);
            let army = crate::logic::army_slots::resolve(source, crate::logic::troops::explorer(source).unwrap(), None);
            let count = empire_cap() * crate::rules::RESOURCE_PRECISION;
            let weight = read.resources.weights.read(from);
            let capacity = weight.capacity / army.troops.count * count;
            write.resources.weights.write(to, crate::resources::Weight { capacity, ..weight });
            crate::logic::map::MapState::relocate_fixture(
                ResourceKey { game_id: source.game_id, entity_id: explorer_id },
                coord,
                crate::troops::troop_occupier(army.troops),
                false,
            );
            write
                .troops
                .explorers
                .write(
                    to,
                    crate::troops::ExplorerRecordTrait::into_record(
                        crate::troops::ExplorerTroops {
                            coord, troops: crate::troops::Troops { count, ..army.troops }, ..army,
                        },
                    ),
                );
        },
    );
    key
}

#[derive(Drop, Serde)]
struct TurnDay {
    draw: Option<u256>,
    bag: u8,
    record: Option<(u8, u8, u8)>,
    entries: u32,
}

#[derive(Drop, Serde)]
struct TurnSite {
    site: Option<crate::deep::DeepSite>,
    coord: Option<crate::troops::Coord>,
    owner: starknet::ContractAddress,
    guards: Span<(crate::guards::Guard, u64)>,
}

fn turn_digest(d: Deployment, game_id: u32, guards: Span<GuardKey>, homes: Span<u64>) -> felt252 {
    let guarded = digest(d, game_id, guards, homes);
    let values = interact_with_state(
        d.games,
        || {
            let state = crate::state::read();
            let latest = state.deep.latest_day.read(game_id).unwrap();
            let day = crate::logic::deep_sites::day_record(game_id, latest).unwrap();
            let game = crate::logic::game::game(game_id);
            let mut values = array![guarded, latest.into(), game.end_at.into()];
            crate::logic::race::result(game_id).serialize(ref values);
            for index in 0..latest + 1 {
                TurnDay {
                    draw: state.deep.day_draws.read((game_id, index)),
                    bag: state.deep.seat_bags.read((game_id, index / crate::deep::SEAT_BAG_DAYS)),
                    record: crate::logic::deep_sites::day_record(game_id, index)
                        .map(|row| (row.size, row.arrangement, row.mirror)),
                    entries: state.deep.realms_entered.read((game_id, index)),
                }
                    .serialize(ref values);
            }
            for index in 0..crate::deep::site_count(day.size) {
                let entity_id = crate::logic::deep_sites::site_id(game_id, index);
                let key = ResourceKey { game_id, entity_id };
                let mut guards = array![];
                for place in 0..crate::rules::DEEP_GUARD_SLOTS {
                    let guard = slot(key, place);
                    guards.append((crate::logic::guards::guard(guard), crate::logic::deep_garrisons::home(guard)));
                }
                TurnSite {
                    site: crate::logic::deep_sites::site(key),
                    coord: crate::logic::map::entity_coord(key),
                    owner: crate::logic::structures::owner(key),
                    guards: guards.span(),
                }
                    .serialize(ref values);
            }
            values
        },
    );
    core::poseidon::poseidon_hash_span(values.span())
}

fn assert_under_the_ceiling(cost: Cost) {
    assert!(cost.events <= CEILING_EVENTS, "the play exceeds its event ceiling");
    assert!(cost.gas <= CEILING_GAS, "the play exceeds its gas ceiling");
}

#[test]
fn the_day_turn_play_pays_its_last_tick_and_rolls_nothing() {
    let shape = every_site_at_the_empire_cap();
    let (d, game_id, _, owner, homes) = held_deep_in(15, shape);
    let end = to_the_day_turn(d, game_id, 1);
    let cost = measured(owner, game_id, nudge(*homes.at(0)), end + TICK);
    report(2, shape, Plays { count: 1, gas: cost.gas, events: cost.events });
    assert_eq!(rolled_sites(d, game_id, 1), 0);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_under_the_ceiling(cost);
}

#[test]
fn a_fully_held_size_one_day_rolls_under_the_ceiling() {
    let (d, game_id, _, owner, homes) = held_deep_in(17, every_site_at_the_empire_cap());
    let end = to_the_day_turn(d, game_id, 0);
    let costs = roll_until_ready(owner, game_id, *homes.at(0), 1, end, 987654321);
    assert_eq!(paid(d, game_id), end / TICK);
    assert_eq!(rolled_sites(d, game_id, 1), crate::deep::site_count(1));
    assert_roll_measurement("size one", costs);
}

#[test]
fn an_attack_waits_for_the_last_site_even_as_the_rollover_advances() {
    let (d, game_id, _, owner, homes) = held_deep_in(18, every_site_at_the_empire_cap());
    let end = to_the_day_turn(d, game_id, TURN_TICKS);
    let last_ring = site_at(d, game_id, crate::deep::site_count(1) - 1);
    let attacker = fresh_army(d, first_army(d, game_id, *homes.at(0)), 9910001, end, last_ring);
    let refused = measured(owner, game_id, fight(attacker, last_ring), end + TICK);
    assert_eq!(refused.refusal, "Deep is settling, try again");
    assert_eq!(rolled_sites(d, game_id, 1), 0);
    let still_refused = measured(owner, game_id, fight(attacker, last_ring), end + TICK + 1);
    assert_eq!(still_refused.refusal, "Deep is settling, try again");
    assert_eq!(rolled_sites(d, game_id, 1), 0);
    let rolling = measured(owner, game_id, fight(attacker, last_ring), end + TICK + 2);
    assert_eq!(rolling.refusal, "Deep is settling, try again");
    assert_partial_roll(d, game_id, 1);
    roll_until_ready(owner, game_id, *homes.at(0), 1, end + TICK + 2, 987654321);
    assert_eq!(rolled_sites(d, game_id, 1), 13);
    wound_beast(d, last_ring, 0);
    let landed = measured(owner, game_id, fight(attacker, last_ring), end + TICK + 2);
    assert_eq!(landed.refusal, "");
    assert_eq!(landed.paid_ticks, (end + TICK + 2) / TICK);
}

#[test]
fn an_attack_on_a_rolled_site_waits_while_later_sites_roll() {
    let (d, game_id, _, owner, homes) = held_deep_in(19, every_site_at_the_empire_cap());
    let end = to_the_day_turn(d, game_id, 0);
    let first_ring = site_at(d, game_id, 1);
    let attacker = fresh_army(d, first_army(d, game_id, *homes.at(0)), 9910002, end, first_ring);
    let waited = measured(owner, game_id, fight(attacker, first_ring), end + TICK);
    assert_eq!(waited.refusal, "Deep is settling, try again");
    assert_partial_roll(d, game_id, 1);
    interact_with_state(d.games, || assert_eq!(crate::logic::deep_sites::site(first_ring).unwrap().day, 1));
}

#[test]
fn a_withdrawal_cannot_save_the_previous_days_garrison_while_its_site_awaits_rollover() {
    let (d, game_id, _, owner, homes) = held_deep_in(19, every_site_at_the_empire_cap());
    let end = to_the_day_turn(d, game_id, 0);
    let last_ring = site_at(d, game_id, crate::deep::site_count(1) - 1);
    let army = fresh_army(d, first_army(d, game_id, *homes.at(0)), 9910003, end, last_ring);
    let result = measured(
        owner, game_id, withdraw(owner, slot(last_ring, 0), army, crate::rules::RESOURCE_PRECISION), end,
    );
    assert_eq!(result.refusal, "Deep is settling, try again");
    assert_partial_roll(d, game_id, 1);
}

fn comparison_board(
    all_sites: bool, needs_expiring_armies: bool,
) -> (Deployment, u32, Span<GuardKey>, Deployment, Span<u64>) {
    let (d, game_id, _, owner, original) = held_deep_in(20, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *original.at(0);
    let mate = 8_000_001;
    distinct_home(d, game_id, home, mate);
    let homes = array![home, mate].span();
    if needs_expiring_armies {
        let visitor = player(d, 2199);
        let first = deployed(visitor, game_id, 1, 10);
        let visitor_home = super::army_activity::army(d, first).owner;
        let second = super::army_activity::slot_army(
            d, crate::troops::RealmSlotKey { game_id, structure_id: visitor_home, slot: 1 },
        );
        super::deep_sites::descend(visitor, ExplorerKey { game_id, explorer_id: second }, START);
    }
    let mut seen: core::dict::Felt252Dict<bool> = Default::default();
    let mut kinds = 0;
    let mut guards = array![];
    for index in 0..site_count(d, game_id) {
        let site = site_at(d, game_id, index);
        let kind = interact_with_state(d.games, || crate::logic::deep_sites::site(site).unwrap().kind);
        let repeated = seen.get(kind.into());
        if !all_sites && repeated {
            continue;
        }
        hold_site(d, site, home);
        let dies = kind == crate::rules::DEEP_CORE && !repeated;
        if !repeated {
            seen.insert(kind.into(), true);
            kinds += 1;
        }
        let first = slot(site, 0);
        let second = slot(site, 1);
        seat_garrison(d, first, home, empire_cap());
        seat_garrison(d, second, mate, if dies {
            poison_a_tick(d, site)
        } else {
            empire_cap()
        });
        guards.append(first);
        guards.append(second);
    }
    assert_eq!(kinds, 6);
    (d, game_id, guards.span(), owner, homes)
}

fn day_turn_digest(cuts: u64) -> felt252 {
    let (d, game_id, guards, owner, homes) = comparison_board(false, false);
    let end = to_the_day_turn(d, game_id, TURN_TICKS);
    let home = *homes.at(0);
    for cut in 1..cuts {
        let now = end - (TURN_TICKS - TURN_TICKS * cut / cuts) * TICK;
        play_until_caught_up(owner, game_id, home, now);
    }
    roll_until_ready(owner, game_id, home, 1, end + TICK, 987654321);
    assert_eq!(paid(d, game_id), (end + TICK) / TICK);
    turn_digest(d, game_id, guards, homes)
}

#[test]
fn a_turn_paid_over_two_plays_ends_in_the_same_state() {
    assert_eq!(day_turn_digest(2), day_turn_digest(1));
}

#[test]
fn a_turn_paid_over_three_plays_ends_in_the_same_state() {
    assert_eq!(day_turn_digest(3), day_turn_digest(1));
}

#[test]
fn a_day_of_missed_ticks_with_the_rehearsal_guard_fits_one_play() {
    assert_within_one_transaction(catch_up(11, the_rehearsal_guard(), 599));
}

#[test]
fn a_win_early_in_the_gap_stops_the_catch_up_with_every_site_full() {
    let shape = every_site_at_the_empire_cap();
    let (d, game_id, _, owner, homes) = held_deep(5, 30, shape);
    let cost = measured(owner, game_id, nudge(*homes.at(0)), START + 30 * TICK);
    report(30, shape, Plays { count: 1, gas: cost.gas, events: cost.events });
    assert!(interact_with_state(d.games, || crate::logic::race::result(game_id)).is_some());
    assert!(cost.paid_ticks < (START + 30 * TICK) / TICK);
    assert_within_one_transaction(Plays { count: 1, gas: cost.gas, events: cost.events });
}

#[test]
fn a_command_by_a_player_outside_the_deep_advances_its_cursor() {
    let (d, game_id, _, _, _) = held_deep(12, full_race(), every_site_at_the_empire_cap());
    let stranger = player(d, 1299);
    let home = super::army_activity::found(stranger, game_id, 2);
    measured(stranger, game_id, nudge(home), START + 100 * TICK);
    assert_eq!(paid(d, game_id), START / TICK + cap(guard_count(every_site_at_the_empire_cap())));
}

#[test]
fn deep_catch_up_takes_priority_over_a_stale_slot_review_and_still_advances_the_cursor() {
    let (d, game_id, _, _, _) = held_deep(13, full_race(), every_site_at_the_empire_cap());
    let stranger = player(d, 1399);
    let army = deployed(stranger, game_id, 1, 10);
    let target = site_at(d, game_id, 0);
    beside(d, army, target, 4);
    let now = START + 450 * TICK;
    interact_with_state(
        d.games, || crate::state::write().deep.army_ticks.write((game_id, army.explorer_id), Some(now / TICK)),
    );
    let mut events = spy_events();
    let Command::ManageTroops(ManageTroops::Transfer(reviewed)) = garrison(
        d, army, slot(target, 3), 10 * crate::rules::RESOURCE_PRECISION,
    ) else {
        panic!("expected transfer");
    };
    assert!(!reviewed.expected_target_empty);
    let command = Command::ManageTroops(
        ManageTroops::Transfer(TransferTroopsCommand { expected_target_empty: true, ..reviewed }),
    );
    assert!(!execute_in_game(stranger, game_id, command, now));
    let refusal = world_test_support::tests::play_fixture::rejection(ref events, d.games);
    assert_eq!(refusal.reason, "The Deep is catching up, try again in a moment");
    assert_eq!(paid(d, game_id), START / TICK + cap(guard_count(every_site_at_the_empire_cap())));
}

fn holds_a_mine(d: Deployment, game_id: u32, sites: u8) -> bool {
    let mut found = false;
    for index in 0..sites {
        let site = site_at(d, game_id, index);
        let kind = interact_with_state(d.games, || crate::logic::deep_sites::site(site).unwrap().kind);
        found = found || kind == crate::rules::DEEP_MINE;
    }
    found
}

#[test]
fn a_mine_holder_spending_labor_between_partial_walks_does_not_halt_the_catch_up() {
    let shape = one_guard_on_every_site();
    let (d, game_id, _, owner, homes) = held_deep(14, full_race(), shape);
    assert!(holds_a_mine(d, game_id, shape.sites));
    let home = ResourceKey { game_id, entity_id: *homes.at(0) };
    let now = START + 3 * cap(guard_count(shape)) * TICK;
    let first = measured(owner, game_id, nudge(home.entity_id), now);
    assert_eq!(first.refusal, "");
    assert!(first.paid_ticks < now / TICK);
    let spent_at = now + TICK / 2;
    world_test_support::tests::frontier_economy::settle(d, home, crate::resources::LABOR, spent_at);
    let labor = interact_with_state(d.games, || crate::logic::resources::balance(home, crate::resources::LABOR));
    assert!(labor > 0);
    world_test_support::tests::frontier_economy::spend(d, home, crate::resources::LABOR, labor, spent_at);
    let next = measured(owner, game_id, nudge(home.entity_id), spent_at);
    assert_eq!(next.refusal, "");
    assert!(next.paid_ticks > first.paid_ticks);
    play_until_caught_up(owner, game_id, home.entity_id, spent_at);
    assert_eq!(paid(d, game_id), spent_at / TICK);
}

fn assert_gap_matches_timed_plays(cuts: u64) {
    let shape = one_guard_on_every_site();
    let whole = walked(21, shape, full_race(), 150, 1);
    let (_, result) = whole;
    assert!(result.is_none());
    assert_eq!(walked(21, shape, full_race(), 150, cuts), whole);
}

#[test]
fn a_gap_walked_as_two_timed_cuts_ends_in_the_same_state() {
    assert_gap_matches_timed_plays(2);
}

#[test]
fn a_gap_walked_as_three_timed_cuts_ends_in_the_same_state() {
    assert_gap_matches_timed_plays(3);
}

#[test]
fn a_gap_walked_as_seven_timed_cuts_ends_in_the_same_state() {
    assert_gap_matches_timed_plays(7);
}

#[test]
fn a_capped_gap_ends_in_the_same_state_as_timed_plays() {
    let shape = one_guard_on_every_site();
    assert!(120 > cap(guard_count(shape)));
    assert_eq!(walked(24, shape, full_race(), 120, 1), walked(24, shape, full_race(), 120, 7));
}

#[test]
fn the_rehearsal_guard_ends_in_one_state_however_its_gap_is_cut() {
    let shape = the_rehearsal_guard();
    let whole = walked(31, shape, full_race(), 12, 1);
    assert_eq!(whole, walked(31, shape, full_race(), 12, 2));
    assert_eq!(whole, walked(31, shape, full_race(), 12, 3));
    assert_eq!(whole, walked(31, shape, full_race(), 12, 7));
}

fn won(cuts: u64) -> felt252 {
    let (state, result) = walked(51, one_guard_on_every_site(), 60, 40, cuts);
    let result = result.expect('the race must finish in the gap');
    assert!(result.ended_at > START && result.ended_at < START + 40 * TICK);
    assert_eq!(result.winner, Some(1));
    println!("deep catch-up win: ended at {}", result.ended_at);
    state
}

#[test]
fn a_win_walked_as_one_gap_or_in_timed_cuts_ends_in_the_same_state() {
    assert_eq!(won(1), won(3));
}

#[test]
fn a_win_walked_as_seven_timed_cuts_ends_in_the_same_state() {
    assert_eq!(won(1), won(7));
}

#[test]
fn a_death_the_budget_cannot_fit_waits_for_the_next_play() {
    let shape = Shape { guards_per_site: 2, ..guards_dying_on_tick(20) };
    let death = guard_count(shape) * (1 + crate::rules::DEEP_CATCH_UP_DEATH_TICKS);
    assert!(death > crate::rules::DEEP_CATCH_UP_GUARD_TICKS);
    let (d, game_id, guards, owner, homes) = held_deep(61, full_race(), shape);
    let plays = play_until_caught_up(owner, game_id, *homes.at(0), START + 30 * TICK);
    report(30, shape, plays);
    assert_eq!(plays.count, 2);
    assert_eq!(paid(owner, game_id), (START + 30 * TICK) / TICK);
    for key in guards {
        assert_eq!(interact_with_state(d.games, || crate::logic::deep_garrisons::home(*key)), 0);
    }
    assert_within_one_transaction(plays);
}

#[test]
fn a_gap_with_deaths_ends_in_the_same_state_as_timed_plays() {
    let shape = guards_dying_on_tick(20);
    let whole = walked(61, shape, full_race(), 30, 1);
    assert_eq!(walked(61, shape, full_race(), 30, 3), whole);
}

fn day_start(d: Deployment, game_id: u32, day: u64) -> u64 {
    world_test_support::tests::registrar::day_start(d, game_id, day)
}

fn phase(d: Deployment, game_id: u32, day: u64) -> (Option<u256>, bool) {
    interact_with_state(
        d.games,
        || (crate::state::read().deep.day_draws.read((game_id, day)), crate::logic::deep_sites::is_ready(game_id, day)),
    )
}

fn day_ready(d: Deployment, game_id: u32, day: u64) -> bool {
    let (_, ready) = phase(d, game_id, day);
    ready
}

fn roll_until_ready(d: Deployment, game_id: u32, home: u64, day: u64, now: u64, root: u256) -> Plays {
    let mut plays = Plays { count: 0, gas: 0, events: 0 };
    while !day_ready(d, game_id, day) {
        assert!(plays.count < 64, "Deep rollover did not finish");
        let offer = root + Into::<u32, u256>::into(plays.count);
        let cost = measured_root(d, game_id, nudge(home), now, offer);
        assert_eq!(cost.refusal, "");
        plays =
            Plays {
                count: plays.count + 1,
                gas: core::cmp::max(plays.gas, cost.gas),
                events: core::cmp::max(plays.events, cost.events),
            };
    }
    plays
}

fn growth_entries() -> u32 {
    *crate::balance::deep::DEEP_GROWTH.span().at(0)
}

fn set_entries(d: Deployment, game_id: u32, day: u64, entries: u32) {
    interact_with_state(d.games, || crate::state::write().deep.realms_entered.write((game_id, day), entries));
}

fn set_paid(d: Deployment, game_id: u32, tick: u64) {
    interact_with_state(d.games, || crate::state::write().deep.paid_tick.write(game_id, Some(tick)));
}

fn budget_headroom(gas: u128, events: u32) {
    assert!(events <= CEILING_EVENTS, "the play exceeds its event ceiling");
    assert!(gas <= CEILING_GAS, "the play exceeds its gas ceiling");
}

#[derive(Copy, Drop)]
struct GrownBoard {
    d: Deployment,
    game_id: u32,
    home: u64,
    day_start: u64,
    guards: Span<GuardKey>,
    homes: Span<u64>,
}

fn distinct_home(d: Deployment, game_id: u32, real: u64, home: u64) {
    interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            let original = state.structures.structures.read((game_id, real));
            let ordinal: u16 = (home - 8_000_000).try_into().unwrap();
            let realm_id = 16 * (ordinal + 1) + original.metadata.order.into();
            let empire = crate::structures::StructureRecord {
                base: crate::structures::StructureBase { level: 3, ..original.base },
                metadata: crate::structures::StructureMetadata { realm_id, ..original.metadata },
                ..original,
            };
            state.structures.structures.write((game_id, home), empire);
            state.settlements.home_aspects.write((game_id, home), 1);
            state.resources.resource_exists.write((game_id, home), true);
            state.resources.weights.write((game_id, home), state.resources.weights.read((game_id, real)));
        },
    );
}

fn grown_deep(seed: felt252) -> (Deployment, u32, Deployment, u64, u64) {
    let (d, game_id, _, owner, home_set) = held_deep_in(seed, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *home_set.at(0);
    let now = day_start(d, game_id, 1);
    set_entries(d, game_id, 0, growth_entries());
    let costs = roll_until_ready(owner, game_id, home, 1, now, 987654321);
    assert_roll_measurement("size one to two, unheld", costs);
    assert_eq!(site_count(d, game_id), 25);
    (d, game_id, owner, home, now)
}

fn full_grown_board(seed: felt252, dying: u32) -> GrownBoard {
    let (d, game_id, owner, home, now) = grown_deep(seed);
    let mut guards = array![];
    let mut homes = array![];
    for index in 0..site_count(d, game_id) {
        let site = site_at(d, game_id, index);
        hold_site(d, site, home);
        for place in 0..crate::rules::DEEP_GUARD_SLOTS {
            let ordinal = guards.len();
            let holder = 8_000_000 + Into::<u32, u64>::into(ordinal);
            distinct_home(d, game_id, home, holder);
            let troops = if dying == 100 || (dying == 50 && ordinal % 2 == 0) {
                poison_a_tick(d, site)
            } else {
                empire_cap()
            };
            let key = slot(site, place);
            seat_garrison(d, key, holder, troops);
            guards.append(key);
            homes.append(holder);
        }
    }
    GrownBoard { d: owner, game_id, home, day_start: now, guards: guards.span(), homes: homes.span() }
}

fn size_two_play(board: GrownBoard, case_name: ByteArray, now: u64) -> Cost {
    let cost = measured(board.d, board.game_id, nudge(board.home), now);
    println!("{}: {} Sierra gas, {} events", case_name, cost.gas, cost.events);
    assert_eq!(cost.refusal, "");
    cost
}

#[test]
fn every_guard_dying_on_the_first_tick_at_size_two_fits_one_play() {
    let board = full_grown_board(14, 100);
    let now = board.day_start + TICK;
    let cost = size_two_play(board, "100 deaths", now);
    assert_eq!(cost.paid_ticks, now / TICK);
    interact_with_state(
        board.d.games,
        || {
            for key in board.guards {
                assert_eq!(crate::logic::deep_garrisons::home(*key), 0);
            }
            for home in board.homes {
                let key = ResourceKey { game_id: board.game_id, entity_id: *home };
                assert_eq!(crate::logic::race::member(key), crate::race::RaceMember { glory: 0, contribution: 0 });
            }
        },
    );
    assert_under_the_ceiling(cost);
}

#[test]
fn one_tick_with_every_site_full_at_size_two_fits_one_play() {
    let board = full_grown_board(14, 0);
    let now = board.day_start + TICK;
    let cost = size_two_play(board, "100 survivors", now);
    assert_eq!(cost.paid_ticks, now / TICK);
    interact_with_state(
        board.d.games,
        || {
            for key in board.guards {
                assert_eq!(
                    crate::logic::guards::guard(*key).troops.count,
                    empire_cap() * crate::rules::RESOURCE_PRECISION
                        - crate::logic::deep_sites::site_rules(
                            board.game_id,
                            crate::logic::deep_sites::site(
                                ResourceKey { game_id: board.game_id, entity_id: *key.structure_id },
                            )
                                .unwrap(),
                        )
                            .poison,
                );
            }
        },
    );
    assert_under_the_ceiling(cost);
}

#[test]
fn a_mixed_death_and_survival_tick_at_size_two_fits_one_play() {
    let board = full_grown_board(14, 50);
    let now = board.day_start + TICK;
    let cost = size_two_play(board, "50 deaths and 50 survivors", now);
    assert_eq!(cost.paid_ticks, now / TICK);
    interact_with_state(
        board.d.games,
        || {
            for index in 0..board.guards.len() {
                let key = *board.guards.at(index);
                let holder = if index % 2 == 0 {
                    0
                } else {
                    *board.homes.at(index)
                };
                assert_eq!(crate::logic::deep_garrisons::home(key), holder);
            }
        },
    );
    assert_under_the_ceiling(cost);
}

#[test]
fn the_capped_play_with_every_site_full_at_size_two_fits() {
    let board = full_grown_board(14, 0);
    let now = board.day_start + 12 * TICK;
    let cost = size_two_play(board, "size-two capped tick payment", now);
    assert_eq!(cost.paid_ticks, board.day_start / TICK + cap(board.guards.len().into()));
    assert_under_the_ceiling(cost);
}

#[test]
fn the_day_turn_play_at_size_two_pays_its_last_ticks_and_rolls_nothing() {
    let board = full_grown_board(14, 0);
    let end = day_start(board.d, board.game_id, 2);
    set_paid(board.d, board.game_id, end / TICK - cap(100));
    let cost = size_two_play(board, "size-two exact boundary payment", end);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_eq!(rolled_sites(board.d, board.game_id, 2), 0);
    assert_under_the_ceiling(cost);
}

fn seat_antidotes(board: GrownBoard, expires_at: u64) {
    interact_with_state(
        board.d.games,
        || {
            for key in board.guards {
                let guard = crate::logic::guards::guard(*key);
                crate::state::write()
                    .guards
                    .guards
                    .write(
                        (*key.game_id, *key.structure_id, *key.slot),
                        crate::guards::Guard {
                            antidote: crate::army_relics::ArmyRelicEffect { rank: 5, expires_at }, ..guard,
                        },
                    );
            }
        },
    );
}

#[test]
fn occupied_board_with_antidotes_fits_payment() {
    let board = full_grown_board(14, 0);
    let end = day_start(board.d, board.game_id, 2);
    set_paid(board.d, board.game_id, end / TICK - cap(100));
    seat_antidotes(board, end);
    let cost = size_two_play(board, "size-two boundary payment with Antidotes", end);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_under_the_ceiling(cost);
}

#[test]
fn occupied_board_with_antidotes_fits_rollover() {
    let board = full_grown_board(14, 0);
    let end = day_start(board.d, board.game_id, 2);
    set_paid(board.d, board.game_id, end / TICK);
    seat_antidotes(board, end);
    let costs = roll_until_ready(board.d, board.game_id, board.home, 2, end, 987654321);
    assert_roll_measurement("size-two rollover with Antidotes", costs);
    interact_with_state(
        board.d.games,
        || {
            for key in board.guards {
                assert_eq!(crate::logic::guards::guard(*key).antidote, Default::default());
            }
        },
    );
}

fn antidote_catch_up(split: bool) -> felt252 {
    let (d, game_id, guards, owner, homes) = held_deep(
        14, full_race(), Shape { guards_per_site: 2, ..guards_dying_on_tick(2) },
    );
    let end = START + 2 * TICK;
    let home = *homes.at(0);
    seat_antidotes(GrownBoard { d, game_id, home, day_start: START, guards, homes }, end);
    if split {
        play_until_caught_up(owner, game_id, home, end);
        interact_with_state(
            d.games,
            || {
                let poison = crate::logic::deep_rules::ring_rules(1, 2).poison;
                let spared = poison - crate::army_relics::deep_loss_for_army(0, poison, 5);
                for key in guards {
                    assert_eq!(crate::logic::guards::guard(*key).troops.count, 2 * spared);
                }
            },
        );
    }
    play_until_caught_up(owner, game_id, home, end + 4 * TICK);
    interact_with_state(
        d.games,
        || {
            for key in guards {
                assert_eq!(crate::logic::guards::guard(*key).antidote, Default::default());
                assert_eq!(crate::logic::deep_garrisons::home(*key), 0);
            }
        },
    );
    interact_with_state(
        d.games,
        || {
            let mut values = array![];
            append_accounting(ref values, game_id, homes);
            println!("Antidote catch-up accounting: {}, {:?}", split, values);
        },
    );
    digest(d, game_id, guards, homes)
}

#[test]
fn antidote_expiry_keeps_deaths_and_pay_shares_identical_across_a_split_gap() {
    assert_eq!(antidote_catch_up(false), antidote_catch_up(true));
}

fn assert_partial_roll(d: Deployment, game_id: u32, day: u64) {
    let rolled = rolled_sites(d, game_id, day);
    assert!(rolled > 0 && rolled < site_count(d, game_id), "the play must roll only part of the board");
}

fn assert_roll_measurement(label: ByteArray, costs: Plays) {
    println!("{}: {} rolling plays, max {} Sierra gas and {} events", label, costs.count, costs.gas, costs.events);
    assert!(costs.events <= ROLL_CEILING_EVENTS, "rollover exceeds half the event ceiling");
    assert!(costs.gas <= ROLL_CEILING_GAS, "rollover exceeds half the gas ceiling");
}

#[test]
fn a_fully_held_size_two_day_rolls_under_the_ceiling() {
    let board = full_grown_board(14, 0);
    let end = day_start(board.d, board.game_id, 2);
    set_paid(board.d, board.game_id, end / TICK);
    let costs = roll_until_ready(board.d, board.game_id, board.home, 2, end, 987654321);
    assert_eq!(paid(board.d, board.game_id), end / TICK);
    assert_eq!(rolled_sites(board.d, board.game_id, 2), 25);
    assert_roll_measurement("size two", costs);
}

fn garrison_every_place_with_oaths(board: @GrownBoard, kinds: u32) -> u16 {
    interact_with_state(
        *board.d.games,
        || {
            let state = crate::state::write();
            let mut sworn = 0;
            let mut ordinal = 0_u32;
            for key in *board.guards {
                let place = (*key.game_id, *key.structure_id, *key.slot);
                let oath = crate::oaths::bit((ordinal % kinds + 1).try_into().unwrap());
                let guard = state.guards.guards.read(place);
                state.guards.guards.write(place, crate::guards::Guard { oaths: oath, ..guard });
                state.deep.slots.write(place, *board.home);
                sworn = sworn | oath;
                ordinal += 1;
            }
            sworn
        },
    )
}

#[test]
fn an_oath_draw_with_every_guard_of_twenty_five_sites_ours_fits_one_play() {
    let board = full_grown_board(14, 0);
    assert_eq!(board.guards.len(), 100);
    let army = prepare_descent(board.d, board.game_id, board.home, board.day_start);
    let sworn = garrison_every_place_with_oaths(@board, 13);
    let descended = super::army_activity::army(board.d, army).coord;
    let (scan, draw) = interact_with_state(
        board.d.games,
        || {
            let surface = crate::troops::Coord {
                y: descended.y - 2 * crate::logic::settlement::spacing(), ..descended,
            };
            let before = core::testing::get_available_gas();
            let held = crate::logic::slot_rows::oaths_held_elsewhere(army, board.home);
            let scan = before - core::testing::get_available_gas();
            assert_eq!(held, sworn);
            let before = core::testing::get_available_gas();
            crate::logic::oaths::offer(army, surface, 987654321);
            let draw = before - core::testing::get_available_gas();
            let pick = crate::logic::progression::require(army).oath_pick;
            for index in 0_u8..3 {
                assert_eq!(crate::oaths::bit(crate::oaths::card(pick, index)) & sworn, 0);
            }
            (scan, draw)
        },
    );
    println!("oath draw, 100 guards ours: {} Sierra gas, {} of it the Realm's held Oaths", draw, scan);
    budget_headroom(draw, 0);
}

fn oath_play(board: @GrownBoard, label: ByteArray, command: Command) {
    let cost = measured(*board.d, *board.game_id, command, *board.day_start);
    println!("{}, 100 guards ours: {} Sierra gas, {} events", label, cost.gas, cost.events);
    assert_eq!(cost.refusal, "");
    assert_under_the_ceiling(cost);
}

#[test]
fn an_oath_reroll_and_choice_with_every_guard_of_twenty_five_sites_ours_fit_one_play_each() {
    let board = full_grown_board(14, 0);
    let army = prepare_descent(board.d, board.game_id, board.home, board.day_start);
    let descended = super::army_activity::army(board.d, army).coord;
    let surface = crate::troops::Coord { y: descended.y - 2 * crate::logic::settlement::spacing(), ..descended };
    battlefield_position(board.d, army, surface);
    let sworn = garrison_every_place_with_oaths(@board, 12);
    let pick = || interact_with_state(board.d.games, || crate::logic::progression::require(army).oath_pick);
    interact_with_state(
        board.d.games,
        || {
            crate::logic::oaths::offer(army, surface, 987654321);
            let reroll = crate::fragments::item_kind_id(crate::fragments::ShopItemKind::OathReroll);
            crate::state::write().entry.account_items.write((board.game_id, board.d.actor, reroll), 1);
        },
    );
    oath_play(@board, "a plain play", nudge(board.home));
    let offered = pick();
    oath_play(
        @board,
        "oath reroll",
        Command::RerollOath(
            crate::oaths::RerollOath { explorer_id: army.explorer_id, expected_pick: offered, index: 0 },
        ),
    );
    let rerolled = pick();
    let oath = crate::oaths::card(rerolled, 0);
    assert_ne!(oath, crate::oaths::card(offered, 0));
    assert_eq!(crate::oaths::bit(oath) & sworn, 0);
    oath_play(
        @board,
        "oath choice",
        Command::ChooseOath(
            crate::oaths::ChooseOath {
                explorer_id: army.explorer_id, expected_pick: rerolled, oath: Some(oath), replace: None,
            },
        ),
    );
    assert_eq!(
        interact_with_state(board.d.games, || crate::logic::progression::require(army).oaths), crate::oaths::bit(oath),
    );
}

#[test]
fn every_play_of_a_one_to_two_rollover_fits() {
    let (d, game_id, _, owner, homes) = held_deep_in(20, every_site_at_the_empire_cap());
    set_entries(d, game_id, 0, growth_entries());
    let end = to_the_day_turn(d, game_id, 0);
    let costs = roll_until_ready(owner, game_id, *homes.at(0), 1, end, 4321);
    assert_roll_measurement("size one to two", costs);
    assert_eq!(rolled_sites(d, game_id, 1), 25);
}

#[test]
fn one_to_two_rollover_fits_when_yesterdays_armies_occupy_every_new_site() {
    let (d, game_id, _, owner, homes) = held_deep_in(20, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *homes.at(0);
    let now = day_start(d, game_id, 1);
    roll_until_ready(owner, game_id, home, 1, now, 987654321);
    let old_count = crate::deep::site_count(1);
    let new_count = crate::deep::site_count(2);
    assert_eq!(site_count(d, game_id), old_count);

    let source = prepare_descent(owner, game_id, home, now);
    let tiles = interact_with_state(
        d.games,
        || {
            let spacing = crate::logic::settlement::spacing();
            let settings = crate::logic::deep_rules::rules();
            let mut tiles = array![];
            for index in old_count..new_count {
                let coord = crate::deep::site_place(crate::deep::site_slot(index), spacing, settings);
                tiles.append(coord);
            }
            tiles
        },
    );
    let armies = place_deep_armies(owner, source, now, tiles.span());
    set_entries(d, game_id, 1, growth_entries());
    let end = day_start(d, game_id, 2);
    let costs = roll_until_ready(owner, game_id, home, 2, end, 4321);
    assert_roll_measurement("size one to two, unheld with expired armies", costs);
    assert_eq!(rolled_sites(d, game_id, 2), new_count);
    interact_with_state(
        d.games, || {
            for army in armies {
                assert!(crate::logic::troops::explorer(*army).is_none());
            }
        },
    );
}

#[test]
fn creating_a_frontier_game_fits_one_transaction() {
    let d = world_test_support::tests::registrar::setup();
    let mut events = spy_events();
    let before = core::testing::get_available_gas();
    let game_id = create_game(d.games, fixture_params('measured-deep'));
    let gas = before - core::testing::get_available_gas();
    let count = events.get_events().emitted_by(d.games).events.len();
    println!("registrar create_game: {} Sierra gas, {} events", gas, count);
    budget_headroom(gas, count);
    assert_eq!(phase(d, game_id, 0), (Some(1), true));
    assert_eq!(rolled_sites(d, game_id, 0), 13);
    let outer = site_at(d, game_id, 24);
    assert!(outer.entity_id != 0);
    assert!(interact_with_state(d.games, || crate::logic::deep_sites::site(outer)).is_none());
}

fn stored_day(d: Deployment, game_id: u32, day: u64) -> Option<crate::logic::deep_sites::DeepDayRecord> {
    interact_with_state(d.games, || crate::logic::deep_sites::day_record(game_id, day))
}

fn assert_first_root_draw(d: Deployment, game_id: u32, day: u64, root: u256) {
    let record = stored_day(d, game_id, day).unwrap();
    assert_eq!(phase(d, game_id, day), (Some(root), true));
    interact_with_state(
        d.games,
        || {
            let state = crate::state::read();
            let bag = day / crate::deep::SEAT_BAG_DAYS;
            let expected = crate::deep::seat(
                crate::deep::seat_draw(root, game_id, day),
                state.deep.seat_bags.read((game_id, bag)) ^ crate::deep::seat_bit(record.arrangement),
            );
            assert_eq!((record.arrangement, record.mirror), expected);
            for index in 0..crate::deep::site_count(record.size) {
                let entity_id = crate::logic::deep_sites::site_id(game_id, index);
                let slot = crate::deep::site_slot(index);
                let draw = crate::deep::ring_draw(root, game_id, slot.ring, day);
                let kinds = crate::deep::ring_kinds(draw, crate::logic::deep_rules::ring_sites(record.size, slot.ring));
                let row = crate::logic::deep_sites::site(ResourceKey { game_id, entity_id }).unwrap();
                assert_eq!(row.day, day);
                assert_eq!(row.kind, *kinds.at(crate::deep::ring_position(record.size, slot).into()));
            }
        },
    );
}

fn unbudgeted_roll(d: Deployment, game_id: u32, now: u64, root: u256) {
    let context = crate::tests::context(d.games, game_id);
    interact_with_state(
        d.games,
        || assert!(
            crate::logic::deep_sites::rollover_unbudgeted_for_test(
                game_id, crate::commands::ExecutionContext { timestamp: now, raw_root: root, ..context },
            ),
        ),
    );
    set_paid(d, game_id, now / TICK);
}

fn skipped_day_digest(cuts: u64, whole: bool) -> felt252 {
    let (d, game_id, guards, owner, homes) = comparison_board(true, false);
    let ticks = 70;
    let end = to_the_day_turn(d, game_id, ticks);
    let alive: u64 = (guards.len() - 1).into();
    let first_play = (crate::rules::DEEP_CATCH_UP_GUARD_TICKS - 1 - crate::rules::DEEP_CATCH_UP_DEATH_TICKS) / alive;
    let start = day_start(d, game_id, 2);
    let final_now = start + 3 * TICK;
    let home = *homes.at(0);
    let root = 4321;
    for offset in 0_u64..3 {
        let now = if cuts == 0 {
            final_now
        } else {
            start + core::cmp::min(offset * cuts, 3) * TICK
        };
        let cost = measured_root(owner, game_id, nudge(home), now, root + offset.into());
        let capped = core::cmp::min(end / TICK, end / TICK - ticks + first_play + offset * cap(alive));
        assert_eq!(cost.paid_ticks, capped);
        assert_eq!(phase(d, game_id, 2), (Some(root), false));
        assert!(stored_day(d, game_id, 2).is_none());
    }
    assert_eq!(paid(d, game_id), end / TICK);
    assert_eq!(phase(d, game_id, 1), (None, false));
    assert!(stored_day(d, game_id, 1).is_none());
    if whole {
        unbudgeted_roll(d, game_id, final_now, 5555);
    } else {
        roll_until_ready(owner, game_id, home, 2, final_now, 5555);
    }
    assert_first_root_draw(d, game_id, 2, root);
    assert_eq!(paid(d, game_id), final_now / TICK);
    let (progress, altar) = interact_with_state(
        d.games,
        || {
            let mut progress = 0;
            for member in homes {
                let row = crate::logic::race::member(ResourceKey { game_id, entity_id: *member });
                progress += row.contribution;
            }
            (progress, altar_minutes(game_id, 1))
        },
    );
    let (expected_charge, expected_height) = played_day_pay(game_id, 20);
    let per_tick = expected_height * crate::rules::RESOURCE_PRECISION
        + expected_charge * crate::logic::deep_rules::rules().altar_progress;
    assert_eq!(progress, per_tick * ticks.into());
    assert_eq!(altar.into(), expected_charge * ticks.into());
    for member in homes {
        let row = interact_with_state(
            d.games, || crate::logic::race::member(ResourceKey { game_id, entity_id: *member }),
        );
        assert_eq!(row.contribution, progress / 2);
    }
    let digest = turn_digest(d, game_id, guards, homes);
    measured_root(owner, game_id, nudge(home), final_now, 9999);
    assert_eq!(turn_digest(d, game_id, guards, homes), digest);
    digest
}

fn played_day_pay(game_id: u32, seed: u256) -> (u128, u128) {
    let settings = crate::logic::deep_rules::rules();
    let mut charge = 0;
    let mut height = 0;
    for ring in 0_u8..3 {
        let pay: u128 = crate::deep::site_pay(settings.building_pay, ring).into();
        let draw = crate::deep::ring_draw(seed, game_id, ring, 0);
        for kind in crate::deep::ring_kinds(draw, crate::logic::deep_rules::ring_sites(1, ring)) {
            if *kind == crate::rules::DEEP_FOUNDATION {
                height += pay;
            } else if crate::deep::altar_kind(*kind).is_some() {
                charge += 1;
            }
        }
    }
    (charge, height)
}

#[test]
fn a_garrison_alive_through_an_unplayed_day_is_paid_once_and_rolled() {
    assert_eq!(skipped_day_digest(0, false), skipped_day_digest(0, true));
}

#[test]
fn a_skipped_day_with_one_tick_between_paying_plays_matches_the_whole_state() {
    assert_eq!(skipped_day_digest(1, false), skipped_day_digest(0, true));
}

#[test]
fn a_skipped_day_with_two_ticks_between_paying_plays_matches_the_whole_state() {
    assert_eq!(skipped_day_digest(2, false), skipped_day_digest(0, true));
}

#[test]
fn a_skipped_day_with_three_ticks_between_paying_plays_matches_the_whole_state() {
    assert_eq!(skipped_day_digest(3, false), skipped_day_digest(0, true));
}

#[test]
fn a_days_only_pay_only_play_records_its_root_without_preparing_the_day() {
    let (d, game_id, _, owner, homes) = held_deep_in(20, every_site_at_the_empire_cap());
    let end = to_the_day_turn(d, game_id, 5);
    let cost = measured_root(owner, game_id, nudge(*homes.at(0)), end, 10101);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_eq!(phase(d, game_id, 1), (Some(10101), false));
    assert!(stored_day(d, game_id, 1).is_none());
    assert_eq!(rolled_sites(d, game_id, 1), 0);
}

#[test]
fn the_last_slot_must_exist_even_on_day_zero() {
    let (d, game_id) = super::aspects::setup_aspects(22);
    assert!(day_ready(d, game_id, 0));
    let last = site_at(d, game_id, crate::deep::site_count(1) - 1);
    interact_with_state(d.games, || crate::state::write().deep.sites.write((game_id, last.entity_id), None));
    assert!(!day_ready(d, game_id, 0));
}

fn battlefield_position(d: Deployment, army: ExplorerKey, coord: crate::troops::Coord) {
    let explorer = super::army_activity::army(d, army);
    world_test_support::tests::resource_commands::set_explorer_fixture(
        d.games, army, crate::troops::ExplorerTroops { coord, ..explorer },
    );
}

fn prepare_descent(d: Deployment, game_id: u32, home: u64, now: u64) -> ExplorerKey {
    prepare_descent_with_root(d, game_id, home, now, 987654321)
}

fn prepare_descent_with_root(d: Deployment, game_id: u32, home: u64, now: u64, root: u256) -> ExplorerKey {
    let count = 10;
    world_test_support::tests::resource_commands::grant(
        d,
        ResourceKey { game_id, entity_id: home },
        crate::troops::stock_resource(crate::troops::TroopType::Knight, crate::troops::TroopTier::T1),
        count * crate::rules::RESOURCE_PRECISION,
    );
    let muster = super::army_activity::muster(home, 0, 0, count);
    assert_eq!(measured_root(d, game_id, muster, now, root).refusal, "");
    let explorer_id = super::army_activity::slot_army(
        d, crate::troops::RealmSlotKey { game_id, structure_id: home, slot: 0 },
    );
    let army = ExplorerKey { game_id, explorer_id };
    let explorer = super::army_activity::army(d, army);
    let spacing = crate::logic::settlement::spacing();
    let coord = crate::troops::Coord { y: explorer.coord.y + 2 * spacing, ..explorer.coord };
    battlefield_position(d, army, coord);
    super::deep_sites::beat_shadow_outside_a_play(d, army, now);
    army
}

const LIVE_CROWD: u32 = 200;

#[derive(Drop, Serde)]
struct CrowdVector {
    root: u256,
    tiles: Span<(u8, u8)>,
}

fn crowd_vector() -> CrowdVector {
    let data = read_txt(@FileTrait::new("../fixtures/deep-map-crowd.txt"));
    let mut fields = data.span();
    let vector: CrowdVector = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    assert_eq!(vector.tiles.len(), LIVE_CROWD + 1);
    vector
}

fn crowd_tile(tiles: Span<(u8, u8)>, index: u32) -> crate::troops::Coord {
    let (q, r) = *tiles.at(index);
    crate::deep::to_coord(
        Into::<u8, i32>::into(q) - 36, Into::<u8, i32>::into(r) - 36, crate::logic::settlement::spacing(),
    )
}

fn roll_to_point_zero(d: Deployment, game_id: u32, home: u64, root: u256) -> u64 {
    assert_eq!(game_id, 1);
    let now = to_the_day_turn(d, game_id, 0);
    set_entries(d, game_id, 0, growth_entries());
    roll_until_ready(d, game_id, home, 1, now, root);
    let record = stored_day(d, game_id, 1).unwrap();
    assert_eq!(record.size, 2);
    assert_eq!(crate::deep::point_of(record.arrangement, record.mirror, 1), 0);
    now
}

#[test]
fn expired_armies_on_the_gate_and_in_the_first_shell_leave_the_first_two_arrivals_free() {
    let (_, game_id, _, owner, homes) = held_deep_in(20, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *homes.at(0);
    let second_owner = player(owner, 2177);
    let old_other = deployed(second_owner, game_id, 1, 10);
    let second_home = super::army_activity::army(owner, old_other).owner;
    let crowd = crowd_vector();
    let tiles = crowd.tiles;
    let old_gate = first_army(owner, game_id, home);
    let old_shell = ExplorerKey {
        game_id,
        explorer_id: super::army_activity::slot_army(
            owner, crate::troops::RealmSlotKey { game_id, structure_id: home, slot: 1 },
        ),
    };
    super::deep_sites::descend(owner, old_shell, START);
    let now = roll_to_point_zero(owner, game_id, home, crowd.root);
    assert_eq!(crate::geometry::distance(crowd_tile(tiles, 0), crowd_tile(tiles, 2)), 1);
    battlefield_position(owner, old_gate, crowd_tile(tiles, 0));
    battlefield_position(owner, old_shell, crowd_tile(tiles, 1));
    battlefield_position(owner, old_other, crowd_tile(tiles, 2));

    let first = prepare_descent(owner, game_id, home, now);
    applied(owner, game_id, enter_deep(first), now);
    assert_eq!(super::army_activity::army(owner, first).coord, crowd_tile(tiles, 0));
    interact_with_state(owner.games, || assert!(crate::logic::troops::explorer(old_gate).is_none()));

    let second = prepare_descent(second_owner, game_id, second_home, now);
    applied(second_owner, game_id, enter_deep(second), now);
    assert_eq!(super::army_activity::army(owner, second).coord, crowd_tile(tiles, 1));
    interact_with_state(
        owner.games,
        || {
            assert!(crate::logic::troops::explorer(old_shell).is_none());
            assert!(crate::logic::troops::explorer(old_other).is_none());
        },
    );
}

// Seed the pre-existing crowd so the measured play starts with its occupancy and army facts.
fn place_deep_armies(
    d: Deployment, source: ExplorerKey, now: u64, tiles: Span<crate::troops::Coord>,
) -> Span<ExplorerKey> {
    let template = super::army_activity::army(d, source);
    interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            let template_home = state.structures.structures.read((source.game_id, template.owner));
            let template_slot = state.troops.realm_slots.read((source.game_id, template.owner, 0)).unwrap();
            let progress = state.troops.progress.read((source.game_id, source.explorer_id));
            let weight = state.resources.weights.read((source.game_id, source.explorer_id));
            let mut armies = array![];
            for index in 0..tiles.len() {
                let ordinal: u64 = index.into();
                let id = 9_000_000 + ordinal;
                let home = 8_000_000 + ordinal;
                let coord = *tiles.at(index);
                let key = (source.game_id, id);
                let explorer = ExplorerKey { game_id: source.game_id, explorer_id: id };
                let army = crate::troops::ExplorerTroops { coord, owner: home, ..template };
                state.structures.structures.write((source.game_id, home), template_home);
                state.resources.resource_exists.write(key, true);
                state.resources.weights.write(key, weight);
                state.troops.explorers.write(key, crate::troops::ExplorerRecordTrait::into_record(army));
                state.troops.home_armies.write((source.game_id, home, 0), id);
                state.troops.home_counts.write((source.game_id, home), 1);
                if let crate::troops::StaminaSource::Slot(_) = army.troops.stamina {
                    state.troops.combat.write(key, Some(crate::combat::ArmyCombat { last_target: 0 }));
                }
                state.troops.army_empty_reveals.write(key, Some(0));
                state.troops.army_days.write(key, Some(1));
                state
                    .troops
                    .realm_slots
                    .write(
                        (source.game_id, home, 0), Some(crate::troops::RealmSlot { explorer_id: id, ..template_slot }),
                    );
                state.deep.army_ticks.write(key, Some(now / TICK));
                state.troops.progress.write(key, progress);
                let occupancy = crate::map::TileOccupancy {
                    entity_id: id, category: crate::troops::troop_occupier(army.troops), is_structure: false,
                };
                let tile = (source.game_id, coord.alt, coord.x, coord.y);
                assert_eq!(state.map.occupancy.read(tile), 0);
                state.map.occupancy.write(tile, crate::map::occupancy_bits(occupancy));
                state.map.entity_tiles.write(key, crate::map::position_bits(coord));
                armies.append(explorer);
            }
            armies.span()
        },
    )
}

#[test]
fn an_arrival_through_two_hundred_live_armies_fits_one_play() {
    let count = LIVE_CROWD;
    let (_, game_id, _, owner, homes) = held_deep_in(20, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *homes.at(0);
    let crowd = crowd_vector();
    let now = roll_to_point_zero(owner, game_id, home, crowd.root);
    let army = prepare_descent(owner, game_id, home, now);
    let tiles = crowd.tiles;
    let mut occupied = array![];
    for index in 0..count {
        occupied.append(crowd_tile(tiles, index));
    }
    place_deep_armies(owner, army, now, occupied.span());
    let cost = measured(owner, game_id, enter_deep(army), now);
    println!("arrival through {} armies: {} Sierra gas, {} events", count, cost.gas, cost.events);
    assert_eq!(cost.refusal, "");
    assert_eq!(super::army_activity::army(owner, army).coord, crowd_tile(tiles, count));
    assert_under_the_ceiling(cost);
}

fn enter_deep(army: ExplorerKey) -> Command {
    Command::EnterDepth(crate::commands::EnterDepth { explorer_id: army.explorer_id, depth: 3 })
}

const JUMP_ROOT: u256 = 12345;

#[derive(Drop, Serde)]
struct JumpVector {
    day_zero: (u8, u8),
    day_one: (u8, u8),
    gate: (u32, u32),
    sites: Span<(u8, u8, u32, u32)>,
}

fn jump_vector() -> JumpVector {
    let data = read_txt(@FileTrait::new("../fixtures/deep-map-jump.txt"));
    let mut fields = data.span();
    let vector: JumpVector = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    assert_eq!(vector.sites.len(), 25);
    vector
}

fn reset_guard(kind: u8, ring: u8, place: u8, start: u64) -> crate::guards::Guard {
    if place != 0 {
        return Default::default();
    }
    crate::guards::Guard {
        troops: crate::troops::Troops {
            category: if crate::logic::deep_rules::is_ranged(kind) {
                crate::troops::TroopType::Archer
            } else {
                crate::troops::TroopType::Knight
            },
            count: crate::logic::deep_rules::ring_rules(2, ring).guard,
            stamina: crate::troops::Stamina { amount: 0, settled_at: start.try_into().unwrap(), remainder: 0 }.into(),
            ..Default::default(),
        },
        ..Default::default(),
    }
}

fn expected_jump(
    d: Deployment, game_id: u32, guarded_slots: Span<GuardKey>, homes: Span<u64>, start: u64, vector: @JumpVector,
) -> felt252 {
    interact_with_state(
        d.games,
        || {
            let mut counts: core::dict::Felt252Dict<u128> = Default::default();
            let mut sites = array![];
            for index in 0..vector.sites.len() {
                let (kind, ring, x, y) = *vector.sites.at(index);
                let entity_id = crate::logic::deep_sites::site_id(game_id, index.try_into().unwrap());
                let mut guards = array![];
                for place in 0..crate::rules::DEEP_GUARD_SLOTS {
                    let beast = reset_guard(kind, ring, place, start);
                    if place == 0 {
                        counts.insert(entity_id.into(), beast.troops.count);
                    }
                    guards.append((beast, 0));
                }
                TurnSite {
                    site: Some(crate::deep::DeepSite { kind, ring, day: 1, aspect: 0 }),
                    coord: Some(crate::troops::Coord { alt: false, x, y }),
                    owner: 0.try_into().unwrap(),
                    guards: guards.span(),
                }
                    .serialize(ref sites);
            }
            let mut accounting = array![];
            for guard in guarded_slots {
                let count = if *guard.slot == 0 {
                    counts.get((*guard.structure_id).into())
                } else {
                    0
                };
                accounting.append(count.into());
                accounting.append(0);
            }
            append_accounting(ref accounting, game_id, homes);
            accounting.append((start / TICK).into());
            let guarded = core::poseidon::poseidon_hash_span(accounting.span());
            let (first, first_mirror) = *vector.day_zero;
            let (next, next_mirror) = *vector.day_one;
            let mask = crate::deep::seat_bit(first) | crate::deep::seat_bit(next);
            let game = crate::logic::game::game(game_id);
            let mut values = array![guarded, 1, game.end_at.into()];
            let unfinished: Option<crate::race::RaceResult> = None;
            unfinished.serialize(ref values);
            TurnDay { draw: Some(20), bag: mask, record: Some((1, first, first_mirror)), entries: growth_entries() }
                .serialize(ref values);
            TurnDay { draw: Some(JUMP_ROOT), bag: mask, record: Some((2, next, next_mirror)), entries: 1 }
                .serialize(ref values);
            values.append_span(sites.span());
            core::poseidon::poseidon_hash_span(values.span())
        },
    )
}

fn assert_jump(whole: bool) {
    let (d, game_id, guards, owner, homes) = comparison_board(true, true);
    assert_eq!(game_id, 1);
    set_entries(d, game_id, 0, growth_entries());
    let end = to_the_day_turn(d, game_id, 5);
    let home = *homes.at(0);
    let visitor = player(d, 2199);
    let visitor_home = interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, visitor.actor));
    let old_army = first_army(d, game_id, visitor_home);
    let spacing = crate::logic::settlement::spacing();
    let old_edge = crate::deep::to_coord(7, 8, spacing);
    battlefield_position(d, old_army, old_edge);
    let new_site = crate::deep::site_place(crate::deep::site_slot(19), spacing, crate::logic::deep_rules::rules());
    let edge_army = ExplorerKey {
        game_id,
        explorer_id: super::army_activity::slot_army(
            d, crate::troops::RealmSlotKey { game_id, structure_id: visitor_home, slot: 1 },
        ),
    };
    battlefield_position(d, edge_army, new_site);

    let vector = jump_vector();
    let root = JUMP_ROOT;
    let arrival = prepare_descent_with_root(owner, game_id, home, end, root);
    assert_eq!(phase(d, game_id, 1), (Some(root), false));
    assert!(stored_day(d, game_id, 1).is_none());
    let expected = expected_jump(d, game_id, guards, homes, end, @vector);
    if whole {
        unbudgeted_roll(d, game_id, end, 54321);
    } else {
        let cost = measured_root(owner, game_id, enter_deep(arrival), end, 54321);
        assert_eq!(cost.refusal, "Deep is settling, try again");
        assert_partial_roll(d, game_id, 1);
        assert_eq!(stored_day(d, game_id, 1).unwrap().size, 2);
        assert_eq!(phase(d, game_id, 1), (Some(root), false));
        roll_until_ready(owner, game_id, home, 1, end, 7890);
    }
    assert_first_root_draw(d, game_id, 1, root);
    let context = crate::tests::context(d.games, game_id);
    interact_with_state(
        d.games,
        || {
            crate::logic::deep::clear_expired_occupant(
                game_id, old_edge, crate::commands::ExecutionContext { timestamp: end, ..context },
            );
            assert!(crate::logic::troops::explorer(old_army).is_none());
            assert!(crate::logic::troops::explorer(edge_army).is_none());
            assert!(crate::logic::map::occupancy(crate::geometry::tile_key(game_id, old_edge)).is_none());
        },
    );
    applied(owner, game_id, enter_deep(arrival), end);
    let landed = super::army_activity::army(d, arrival).coord;
    let (x, y) = vector.gate;
    assert_eq!(landed, crate::troops::Coord { alt: false, x, y });
    assert_eq!(
        crate::deep::from_heart(landed, spacing), crate::deep::gate_radius(crate::logic::deep_rules::rules(), 2).into(),
    );
    assert_eq!(paid(d, game_id), end / TICK);
    assert_eq!(turn_digest(d, game_id, guards, homes), expected);
}

#[test]
fn the_growth_from_one_to_two_sizes_the_day_at_preparation_and_lands_on_the_size_two_gate() {
    assert_jump(false);
}

#[test]
fn a_refused_arrival_advances_rollover_without_costing_the_army() {
    let (d, game_id, _, owner, homes) = comparison_board(true, true);
    let home = *homes.at(0);
    set_entries(d, game_id, 0, growth_entries());
    let end = to_the_day_turn(d, game_id, 5);
    let arrival = prepare_descent_with_root(owner, game_id, home, end, JUMP_ROOT);
    assert_eq!(rolled_sites(d, game_id, 1), 0);
    let before = interact_with_state(
        d.games, || crate::logic::army_slots::resolve(arrival, crate::logic::troops::explorer(arrival).unwrap(), None),
    );

    let cost = measured_root(owner, game_id, enter_deep(arrival), end, 54321);

    assert_eq!(cost.refusal, "Deep is settling, try again");
    assert_partial_roll(d, game_id, 1);
    let after = interact_with_state(
        d.games, || crate::logic::army_slots::resolve(arrival, crate::logic::troops::explorer(arrival).unwrap(), None),
    );
    assert_eq!(after.troops.stamina, before.troops.stamina);
    assert_eq!(after.coord, before.coord);
    assert_eq!(after.troops.count, before.troops.count);
}

#[test]
fn the_unbudgeted_direct_jump_lands_on_the_same_derived_board() {
    assert_jump(true);
}

#[test]
fn the_deep_grows_for_good_the_day_after_the_hundred_and_fiftieth_realm_entered() {
    let (d, game_id, _, owner, homes) = held_deep_in(20, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *homes.at(0);
    let newcomer = player(d, 2055);
    set_entries(d, game_id, 0, growth_entries() - 2);
    let first = deployed(newcomer, game_id, 1, 10);
    let newcomer_home = super::army_activity::army(d, first).owner;
    let second = super::army_activity::slot_army(
        d, crate::troops::RealmSlotKey { game_id, structure_id: newcomer_home, slot: 1 },
    );
    super::deep_sites::descend(newcomer, ExplorerKey { game_id, explorer_id: second }, START);
    assert_eq!(entries(d, game_id, 0), growth_entries() - 1);

    let next = opened_day(d, owner, game_id, home, 1, 1);
    set_entries(d, game_id, 1, growth_entries() - 1);
    assert_eq!(landing_distance(owner, game_id, home, next), 15);
    assert_eq!(entries(d, game_id, 1), growth_entries());

    let grown = opened_day(d, owner, game_id, home, 2, 2);
    assert_board_matches_the_table(d, game_id, 2);
    assert_eq!(landing_distance(owner, game_id, home, grown), 20);

    set_entries(d, game_id, 2, 0);
    opened_day(d, owner, game_id, home, 3, 2);
    assert_board_matches_the_table(d, game_id, 2);
}

fn entries(d: Deployment, game_id: u32, day: u64) -> u32 {
    interact_with_state(d.games, || crate::state::read().deep.realms_entered.read((game_id, day)))
}

fn opened_day(d: Deployment, owner: Deployment, game_id: u32, home: u64, day: u64, size: u8) -> u64 {
    let start = day_start(d, game_id, day);
    roll_until_ready(owner, game_id, home, day, start, 12345 + day.into());
    assert_eq!(stored_day(d, game_id, day).unwrap().size, size);
    assert_eq!(rolled_sites(d, game_id, day), crate::deep::site_count(size));
    start
}

fn landing_distance(owner: Deployment, game_id: u32, home: u64, now: u64) -> u128 {
    let army = prepare_descent(owner, game_id, home, now);
    applied(owner, game_id, enter_deep(army), now);
    let coord = super::army_activity::army(owner, army).coord;
    crate::deep::from_heart(coord, crate::logic::settlement::spacing())
}

#[test]
fn an_army_loses_the_poison_of_its_ring_each_minute_in_the_grown_deep() {
    let board = full_grown_board(14, 0);
    let army = prepare_descent(board.d, board.game_id, board.home, board.day_start);
    applied(board.d, board.game_id, enter_deep(army), board.day_start);
    assert_an_army_loses_each_rings_poison(board.d, board.game_id, army, 2, board.day_start);
}

#[test]
fn every_core_and_mine_of_the_grown_deep_pays_its_rings_minute_shared_by_its_guards_troops() {
    let board = full_grown_board(14, 0);
    size_two_play(board, "size-two paid tick", board.day_start + TICK);
    let paid = interact_with_state(
        board.d.games,
        || {
            let mut rich = 0;
            let mut plain = 0;
            for index in 0..board.guards.len() {
                let guard = *board.guards.at(index);
                let site = crate::logic::deep_sites::site(
                    ResourceKey { game_id: board.game_id, entity_id: guard.structure_id },
                )
                    .unwrap();
                let home = ResourceKey { game_id: board.game_id, entity_id: *board.homes.at(index) };
                let resource = if crate::deep::is_core(site.kind) {
                    crate::resources::ESSENCE
                } else if crate::deep::is_mine(site.kind) {
                    crate::resources::LABOR
                } else {
                    continue;
                };
                if site.ring == 2 {
                    rich += 1;
                } else {
                    plain += 1;
                }
                let pay = crate::logic::deep_rules::ring_rules(2, site.ring).pay;
                assert_eq!(
                    crate::logic::resources::balance(home, resource), pay / crate::rules::DEEP_GUARD_SLOTS.into(),
                );
            }
            (rich, plain)
        },
    );
    assert_eq!(paid, (24, 24));
}

fn progress_of(d: Deployment, game_id: u32, home: u64) -> u128 {
    interact_with_state(d.games, || crate::logic::race::member(ResourceKey { game_id, entity_id: home }).contribution)
}

fn aspect_progress(d: Deployment, game_id: u32) -> u32 {
    interact_with_state(
        d.games, || crate::logic::race::hyperstructure(crate::race::AspectKey { game_id, aspect: 1 }).height,
    )
}

fn site_of_ring(d: Deployment, game_id: u32, kind: u8, ring: u8) -> ResourceKey {
    for index in 0..site_count(d, game_id) {
        let key = site_at(d, game_id, index);
        let row = interact_with_state(d.games, || crate::logic::deep_sites::site(key).unwrap());
        if row.kind == kind && row.ring == ring {
            return key;
        }
    }
    panic!("no site of that kind on the ring")
}

#[test]
fn two_survivors_share_the_last_minute_and_only_archives_raise_the_faction() {
    let (d, game_id, owner, home, start) = grown_deep(14);
    let unit = crate::rules::RESOURCE_PRECISION;
    let sites = array![
        (crate::rules::DEEP_FOUNDATION, 0_u8, 2 * unit), (crate::rules::DEEP_FOUNDATION, 1, unit / 2),
        (crate::rules::DEEP_ALTAR_TRAVELLER, 2, unit / 10),
    ]
        .span();
    let mut holder = 8_000_000;
    for (kind, ring, _) in sites {
        let site = site_of_ring(d, game_id, *kind, *ring);
        hold_site(d, site, home);
        let poison = poison_a_tick(d, site);
        for place in 0_u8..3 {
            distinct_home(d, game_id, home, holder);
            seat_garrison(d, slot(site, place), holder, if place == 1 {
                poison
            } else {
                2 * poison
            });
            holder += 1;
        }
    }
    let end = (start / TICK + 1) * TICK;
    end_season_at(d, game_id, end);
    play_until_caught_up(owner, game_id, home, end);
    let mut holder = 8_000_000;
    for (_, _, share) in sites {
        assert_eq!(progress_of(d, game_id, holder), *share);
        assert_eq!(progress_of(d, game_id, holder + 1), 0);
        assert_eq!(progress_of(d, game_id, holder + 2), *share);
        holder += 3;
    }
    assert_eq!(aspect_progress(d, game_id), 5);
    assert_eq!(interact_with_state(d.games, || altar_minutes(game_id, 1)), 1);
    assert_eq!(interact_with_state(d.games, || crate::logic::race::result(game_id).unwrap().winner), None);
}

#[test]
fn a_hundred_minutes_give_progress_at_archives_and_altars_only() {
    let (d, game_id, owner, home, start) = grown_deep(14);
    let pay = crate::balance::deep::DEEP_SETTINGS.building_pay;
    let minutes: u32 = 100;
    let held = array![
        (crate::rules::DEEP_FOUNDATION, 0_u8, minutes * pay.center),
        (crate::rules::DEEP_FOUNDATION, 1, minutes * pay.ring), (crate::rules::DEEP_ALTAR_TRAVELLER, 2, 20),
        (crate::rules::DEEP_CORE, 3, 0), (crate::rules::DEEP_MINE, 3, 0),
    ]
        .span();
    let mut holder = 8_000_000;
    for (kind, ring, _) in held {
        let site = site_of_ring(d, game_id, *kind, *ring);
        hold_site(d, site, home);
        distinct_home(d, game_id, home, holder);
        seat_garrison(d, slot(site, 0), holder, (Into::<u32, u128>::into(minutes) + 1) * poison_a_tick(d, site));
        holder += 1;
    }
    let end = start + Into::<u32, u64>::into(minutes) * TICK;
    play_until_caught_up(owner, game_id, home, end);
    assert_eq!(paid(d, game_id), end / TICK);
    let mut holder = 8_000_000;
    let mut contributed = 0;
    for (_, _, expected) in held {
        let progress = progress_of(d, game_id, holder);
        assert_eq!(progress, Into::<u32, u128>::into(*expected) * crate::rules::RESOURCE_PRECISION);
        contributed += progress;
        holder += 1;
    }
    assert_eq!(aspect_progress(d, game_id), minutes * (pay.center + pay.ring));
    assert_eq!(
        contributed, Into::<u32, u128>::into(aspect_progress(d, game_id) + 20) * crate::rules::RESOURCE_PRECISION,
    );
}

#[test]
fn guards_of_six_and_two_thousand_on_the_heart_share_a_hundred_minutes_as_three_to_one() {
    let shape = Shape { sites: 1, guards_per_site: 2, troops: 1, poisoned_ticks: 1 };
    let (d, game_id, guards, owner, homes) = held_deep_in(long_first_day(31), shape);
    let poison = poison_a_tick(d, site_at(d, game_id, 0));
    let troops = array![6000_u128, 2000].span();
    for minute in 1_u64..101 {
        for index in 0..guards.len() {
            seat_garrison(d, *guards.at(index), *homes.at(index), *troops.at(index) + poison);
        }
        measured(owner, game_id, nudge(*homes.at(0)), START + minute * TICK);
    }
    let whole = 100
        * Into::<u32, u128>::into(crate::balance::deep::DEEP_SETTINGS.building_pay.center)
        * crate::rules::RESOURCE_PRECISION;
    assert_eq!(progress_of(d, game_id, *homes.at(0)), whole * 3 / 4);
    assert_eq!(progress_of(d, game_id, *homes.at(1)), whole / 4);
    assert_eq!(Into::<u32, u128>::into(aspect_progress(d, game_id)) * crate::rules::RESOURCE_PRECISION, whole);
}

#[test]
fn an_aspect_one_short_of_the_goal_has_not_won_and_the_minute_it_arrives_ends_the_race() {
    let left = crate::balance::deep::DEEP_SETTINGS.building_pay.center + 1;
    let shape = Shape { poisoned_ticks: 6, ..the_rehearsal_guard() };
    let (d, game_id, _, owner, homes) = held_deep(32, left, shape);
    let home = *homes.at(0);
    measured(owner, game_id, nudge(home), START + TICK);
    assert_eq!(aspect_progress(d, game_id), full_race() - 1);
    assert!(interact_with_state(d.games, || crate::logic::race::result(game_id)).is_none());
    for minute in array![2_u64, 5] {
        measured(owner, game_id, nudge(home), START + minute * TICK);
        assert_eq!(aspect_progress(d, game_id), full_race());
        assert_eq!(progress_of(d, game_id, home), Into::<u32, u128>::into(left) * crate::rules::RESOURCE_PRECISION);
        let result = interact_with_state(d.games, || crate::logic::race::result(game_id)).unwrap();
        assert_eq!((result.winner, result.ended_at), (Some(1), (START / TICK + 2) * TICK));
    }
}

#[derive(Drop, Serde)]
struct FinishSite {
    index: u8,
    kind: u8,
    aspect: u8,
    amount: u32,
    guards: Span<(u64, u128)>,
}

#[derive(Drop, Serde)]
struct FinishVector {
    root: u256,
    before: (u32, u32, u32, u32),
    sites: Span<FinishSite>,
    winner: u8,
    after: (u32, u32, u32, u32),
    payouts: Span<(u64, u128)>,
}

fn finish_home(id: u64) -> u64 {
    8_000_000 + id
}

fn finishing_state(row: @FinishVector) {
    let (d, game_id, _, owner, homes) = held_deep_in(22, Shape { sites: 0, ..the_rehearsal_guard() });
    assert_eq!(game_id, 1);
    let home = *homes.at(0);
    let start = day_start(d, game_id, 1);
    set_entries(d, game_id, 0, growth_entries());
    set_paid(d, game_id, start / TICK);
    roll_until_ready(owner, game_id, home, 1, start, *row.root);
    assert_eq!(site_count(d, game_id), 25);
    let boundary = (start / TICK + 1) * TICK;
    let (one, two, three, four) = *row.before;
    interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            for (aspect, height) in array![(1, one), (2, two), (3, three), (4, four)] {
                state.season.aspect_heights.write((game_id, aspect), height);
            }
        },
    );
    let mut guarded = array![];
    for site in *row.sites {
        let key = site_at(d, game_id, *site.index);
        interact_with_state(
            d.games,
            || {
                let state = crate::state::write();
                let old = crate::logic::deep_sites::site(key).unwrap();
                assert_eq!(old.kind, *site.kind);
                assert_eq!(
                    crate::deep::site_pay(crate::logic::deep_rules::rules().building_pay, old.ring), *site.amount,
                );
                state
                    .deep
                    .sites
                    .write((game_id, key.entity_id), Some(crate::deep::DeepSite { aspect: *site.aspect, ..old }));
            },
        );
        let mut place = 0;
        for (holder, troops) in *site.guards {
            let guard = slot(key, place);
            let holder = finish_home(*holder);
            distinct_home(d, game_id, home, holder);
            seat_garrison(d, guard, holder, *troops + poison_a_tick(d, key));
            guarded.append(guard);
            place += 1;
        }
    }
    measured(owner, game_id, nudge(home), boundary + 2 * TICK);
    let mut paid_homes = array![];
    interact_with_state(
        d.games,
        || {
            let result = crate::logic::race::result(game_id).unwrap();
            assert_eq!(result.winner, Some(*row.winner));
            assert_eq!(result.ended_at, boundary);
            assert_eq!(crate::logic::game::game(game_id).end_at, boundary);
            let (one, two, three, four) = *row.after;
            for (aspect, height) in array![(1, one), (2, two), (3, three), (4, four)] {
                assert_eq!(
                    crate::logic::race::hyperstructure(crate::race::AspectKey { game_id, aspect }).height, height,
                );
            }
            for (home, contribution) in *row.payouts {
                let member = crate::logic::race::member(ResourceKey { game_id, entity_id: finish_home(*home) });
                assert_eq!(member.contribution, *contribution);
            }
        },
    );
    for (home, _) in *row.payouts {
        paid_homes.append(finish_home(*home));
    }
    let guarded = guarded.span();
    let paid_homes = paid_homes.span();
    assert_eq!(paid(d, game_id), boundary / TICK);
    let digest = turn_digest(d, game_id, guarded, paid_homes);
    measured(owner, game_id, nudge(home), boundary + 3 * TICK);
    assert_eq!(turn_digest(d, game_id, guarded, paid_homes), digest);
}

fn finish_from_vector(index: u32) {
    let vectors = read_txt(@FileTrait::new("../fixtures/deep-map-finish.txt"));
    let mut fields = vectors.span();
    let rows: Span<FinishVector> = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    assert_eq!(rows.len(), 9);
    finishing_state(rows.at(index));
}

#[test]
fn the_heart_and_an_archive_from_99998_beat_one_archive_from_99999() {
    finish_from_vector(0);
}

#[test]
fn a_higher_total_on_the_last_minute_beats_the_map_order() {
    finish_from_vector(1);
}

#[test]
fn a_higher_total_on_the_last_minute_beats_the_holder_of_the_heart() {
    finish_from_vector(2);
}

#[test]
fn equal_totals_on_the_last_minute_go_to_the_holder_of_the_heart() {
    finish_from_vector(3);
}

#[test]
fn equal_totals_without_the_heart_go_to_the_first_archive_of_the_map() {
    finish_from_vector(4);
}

#[test]
fn equal_totals_go_to_the_same_archive_after_swapping_aspects_while_a_third_aspect_holds_the_heart() {
    finish_from_vector(5);
}

#[test]
fn the_highest_of_three_aspects_finishing_at_once_wins() {
    finish_from_vector(6);
}

#[test]
fn a_finishing_aspect_builds_nothing_more_on_its_second_archive() {
    finish_from_vector(7);
}

#[test]
fn a_finishing_archive_credits_three_homes_by_their_surviving_troops() {
    finish_from_vector(8);
}

#[test]
fn a_midday_timeout_pays_its_final_ticks_and_does_not_prepare_another_day() {
    let (d, game_id) = super::aspects::setup_aspects_lasting(21, 7 * TICK);
    let army = deployed(d, game_id, 1, 1500);
    let home = super::army_activity::army(d, army).owner;
    let site = site_at(d, game_id, 0);
    let poison = interact_with_state(d.games, || crate::logic::deep_rules::ring_rules(1, 0).poison);
    super::deep_sites::resize(d, army, 7 * poison / crate::rules::RESOURCE_PRECISION + 100);
    let held = super::deep_sites::seize(d, army, site, 0);
    let end = START + 7 * TICK;
    let cost = measured(d, game_id, nudge(home), end);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_eq!(super::deep_sites::garrisoned(d, held), 100 * crate::rules::RESOURCE_PRECISION);
    interact_with_state(
        d.games,
        || {
            let result = crate::logic::race::result(game_id).unwrap();
            assert_eq!((result.winner, result.ended_at), (None, end));
            let member = crate::logic::race::member(ResourceKey { game_id, entity_id: home });
            let center = crate::logic::deep_rules::rules().building_pay.center;
            assert_eq!(member.contribution, 7 * Into::<u32, u128>::into(center) * crate::rules::RESOURCE_PRECISION);
        },
    );
    assert!(stored_day(d, game_id, 1).is_none());
}

#[test]
fn final_day_catch_up_finishes_after_the_last_tick_without_a_growth_roll() {
    let (d, game_id, guards, owner, homes) = held_deep_in(20, every_site_at_the_empire_cap());
    let end = day_start(d, game_id, 1) - TICK;
    end_season_at(d, game_id, end);
    set_entries(d, game_id, 0, growth_entries());
    set_paid(d, game_id, end / TICK - 40);
    let home = *homes.at(0);
    let first = measured(owner, game_id, nudge(home), end);
    assert!(first.paid_ticks < end / TICK);
    assert!(interact_with_state(d.games, || crate::logic::race::result(game_id)).is_none());
    let plays = play_until_caught_up(owner, game_id, home, end);
    assert_eq!(plays.count, 2);
    assert_eq!(paid(d, game_id), end / TICK);
    let result = interact_with_state(d.games, || crate::logic::race::result(game_id)).unwrap();
    assert_eq!((result.winner, result.ended_at), (None, end));
    assert!(stored_day(d, game_id, 1).is_none());
    assert_eq!(site_count(d, game_id), 13);
    let digest = turn_digest(d, game_id, guards, homes);
    measured(owner, game_id, nudge(home), end + TICK);
    assert_eq!(turn_digest(d, game_id, guards, homes), digest);
}

#[test]
fn settlement_waits_until_the_deep_catch_up_writes_the_race_result() {
    let (d, game_id, _, owner, _) = held_deep_in(22, every_site_at_the_empire_cap());
    let end = day_start(d, game_id, 1) - TICK;
    end_season_at(d, game_id, end);
    set_entries(d, game_id, 0, growth_entries());
    set_paid(d, game_id, end / TICK - 40);
    let mut plays: u32 = 0;
    loop {
        let cost = measured(owner, game_id, Command::MarkGameSettled(()), end);
        assert_eq!(cost.refusal, "");
        plays += 1;
        let (settled, result) = interact_with_state(
            d.games, || (crate::logic::game::game(game_id).settled, crate::logic::race::result(game_id)),
        );
        if settled {
            assert_eq!(result.unwrap().ended_at, end);
            assert_eq!(cost.paid_ticks, end / TICK);
            break;
        }
        assert!(result.is_none());
        assert!(cost.paid_ticks < end / TICK);
    }
    assert!(plays > 1);
}

fn end_season_at(d: Deployment, game_id: u32, end: u64) {
    interact_with_state(
        d.games,
        || {
            let game = crate::logic::game::game(game_id);
            crate::logic::game::write_game(game_id, crate::game::GameRegistry { end_at: end, ..game });
        },
    );
}

fn settle_once(owner: Deployment, game_id: u32, now: u64) -> bool {
    let cost = measured(owner, game_id, Command::MarkGameSettled(()), now);
    assert_eq!(cost.refusal, "");
    interact_with_state(owner.games, || crate::logic::game::game(game_id).settled)
}

fn race_standing(d: Deployment, game_id: u32, homes: Span<u64>) -> Span<u128> {
    interact_with_state(
        d.games,
        || {
            let mut values = array![];
            for home in homes {
                let member = crate::logic::race::member(ResourceKey { game_id, entity_id: *home });
                values.append(member.contribution);
                values.append(member.glory);
            }
            values.span()
        },
    )
}

fn idle_after_the_first_days_last_command(seed: felt252) -> (Deployment, u32, Deployment, Span<u64>, u64) {
    let (d, game_id, _, owner, homes) = held_deep_in(seed, one_guard_on_every_site());
    let day_end = day_start(d, game_id, 1);
    set_entries(d, game_id, 0, growth_entries());
    set_paid(d, game_id, day_end / TICK - 40);
    (d, game_id, owner, homes, day_end)
}

#[test]
fn live_garrisons_left_a_day_before_the_end_still_write_the_race_result_and_their_last_progress() {
    let (d, game_id, owner, homes, day_end) = idle_after_the_first_days_last_command(26);
    let end = day_start(d, game_id, 2) + 5 * TICK;
    end_season_at(d, game_id, end);
    let before = race_standing(d, game_id, homes);
    let now = end + 2 * TICK;
    assert!(!settle_once(owner, game_id, now));
    assert_eq!(paid(d, game_id), day_end / TICK);
    let at_day_end = race_standing(d, game_id, homes);
    assert!(*at_day_end.at(0) > *before.at(0));
    assert!(settle_once(owner, game_id, now));
    let result = interact_with_state(d.games, || crate::logic::race::result(game_id)).unwrap();
    assert_eq!((result.winner, result.ended_at), (None, end));
    assert_eq!(paid(d, game_id), end / TICK);
    assert_eq!(race_standing(d, game_id, homes), at_day_end);

    let (twin, twin_game, twin_owner, twin_homes, _) = idle_after_the_first_days_last_command(26);
    end_season_at(twin, twin_game, day_end);
    assert!(settle_once(twin_owner, twin_game, day_end + 2 * TICK));
    assert_eq!(race_standing(twin, twin_game, twin_homes), at_day_end);
}

#[test]
fn refused_settle_commands_keep_a_long_gaps_walks_until_the_deep_reaches_the_clock() {
    let (d, game_id, _, owner, _) = held_deep(32, full_race(), every_site_at_the_empire_cap());
    let now = START + 200 * TICK;
    set_paid(d, game_id, now / TICK - 34);
    let mut plays: u32 = 0;
    while paid(d, game_id) < now / TICK {
        let before = paid(d, game_id);
        let cost = measured(owner, game_id, Command::MarkGameSettled(()), now);
        assert_eq!(cost.refusal, "game has not ended");
        assert!(cost.paid_ticks > before);
        plays += 1;
    }
    assert_eq!(plays, 2);
    assert_eq!(paid(d, game_id), now / TICK);
    let (settled, result) = interact_with_state(
        d.games, || (crate::logic::game::game(game_id).settled, crate::logic::race::result(game_id)),
    );
    assert!(!settled && result.is_none());
}
