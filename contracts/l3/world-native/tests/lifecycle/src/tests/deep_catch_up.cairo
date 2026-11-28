use snforge_std::fs::{FileTrait, read_txt};
use snforge_std::{EventSpyTrait, EventsFilterTrait, interact_with_state, spy_events};
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::{TestAction, create_game, fixture_params, play};
use world_test_support::tests::resource_commands::execute_in_game;
use crate::commands::Command;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::troops::ExplorerKey;
use super::army_activity::player;
use super::deep_sites::{applied, beside, deployed, fight, garrison, slot, withdraw, wound_beast};

const TICK: u64 = 120;
const START: u64 = world_test_support::tests::play_fixture::FIXTURE_START;
const ONE_TICK_OF_POISON: u128 = 200;
const MAX_EVENTS: u32 = 1000;
const EXECUTE_MAX_SIERRA_GAS: u128 = 1100000000;
const CEILING_EVENTS: u32 = 900;
const CEILING_GAS: u128 = 880000000;
const TURN_TICKS: u64 = 30;

#[derive(Copy, Drop)]
struct Shape {
    sites: u8,
    guards_per_site: u8,
    troops: u128,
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
    crate::balance::race::RACE_RULES.stage_height * crate::race::STAGE_COUNT.into()
}

fn every_site_at_the_empire_cap() -> Shape {
    Shape { sites: 13, guards_per_site: crate::rules::DEEP_GUARD_SLOTS, troops: empire_cap() }
}

fn every_site_held_by_two_settlement_armies() -> Shape {
    Shape { sites: 13, guards_per_site: 2, troops: settlement_cap() }
}

fn one_guard_on_every_site() -> Shape {
    Shape { sites: 13, guards_per_site: 1, troops: empire_cap() }
}

fn guards_dying_on_tick(tick: u128) -> Shape {
    Shape { troops: tick * ONE_TICK_OF_POISON, ..one_guard_on_every_site() }
}

fn the_rehearsal_guard() -> Shape {
    Shape { sites: 1, guards_per_site: 1, troops: settlement_cap() }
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
        for place in 0_u8..shape.guards_per_site {
            let key = slot(site, place);
            seat_garrison(d, key, *homes.at(place.into()), shape.troops);
            guards.append(key);
        }
    }
    (d, game_id, guards.span(), *members.at(0), homes)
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
                destroyed_tick: 0,
                oaths: 0,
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
            let state = crate::state::read();
            let mut values: Array<felt252> = array![];
            for key in guards {
                values.append(crate::logic::guards::guard(*key).troops.count.into());
                values.append(crate::logic::deep_garrisons::home(*key).into());
            }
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
                values.append(state.banes.altar_bars.read((game_id, aspect)).into());
                for stage in 1_u8..crate::race::STAGE_COUNT {
                    values.append(state.season.triumph_days.read((game_id, aspect, stage)).unwrap_or(0).into());
                }
            }
            values.append(state.deep.paid_tick.read(game_id).unwrap().into());
            core::poseidon::poseidon_hash_span(values.span())
        },
    )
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
                state.deep.day_draws.read((game_id, index)).serialize(ref values);
                state.deep.seat_bags.read((game_id, index / crate::deep::SEAT_BAG_DAYS)).serialize(ref values);
                if let Some(record) = crate::logic::deep_sites::day_record(game_id, index) {
                    values.append(1);
                    values.append(record.size.into());
                    values.append(record.arrangement.into());
                    values.append(record.mirror.into());
                } else {
                    values.append(0);
                }
                state.deep.realms_entered.read((game_id, index)).serialize(ref values);
            }
            for index in 0..crate::deep::site_count(day.size) {
                let entity_id = crate::logic::deep_sites::site_id(game_id, index);
                let key = ResourceKey { game_id, entity_id };
                crate::logic::deep_sites::site(key).serialize(ref values);
                crate::logic::map::entity_coord(key).serialize(ref values);
                crate::logic::structures::owner(key).serialize(ref values);
                for place in 0..crate::rules::DEEP_GUARD_SLOTS {
                    let guard = slot(key, place);
                    crate::logic::guards::guard(guard).serialize(ref values);
                    crate::logic::deep_garrisons::home(guard).serialize(ref values);
                }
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
fn a_play_after_the_turn_rolls_sites_under_the_ceiling() {
    let shape = every_site_at_the_empire_cap();
    let (d, game_id, _, owner, homes) = held_deep_in(17, shape);
    let end = to_the_day_turn(d, game_id, 0);
    let cost = measured(owner, game_id, nudge(*homes.at(0)), end + TICK);
    report(1, shape, Plays { count: 1, gas: cost.gas, events: cost.events });
    assert_eq!(rolled_sites(d, game_id, 1), 3);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_under_the_ceiling(cost);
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
    assert_eq!(rolled_sites(d, game_id, 1), 3);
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
    assert_eq!(rolled_sites(d, game_id, 1), 3);
}

#[test]
fn a_withdrawal_cannot_save_the_previous_days_garrison_while_its_site_awaits_rollover() {
    let (d, game_id, _, owner, homes) = held_deep_in(19, every_site_at_the_empire_cap());
    let end = to_the_day_turn(d, game_id, 0);
    let last_ring = site_at(d, game_id, crate::deep::site_count(1) - 1);
    let army = fresh_army(d, first_army(d, game_id, *homes.at(0)), 9910003, end, last_ring);
    let result = measured(owner, game_id, withdraw(slot(last_ring, 0), army, crate::rules::RESOURCE_PRECISION), end);
    assert_eq!(result.refusal, "Deep is settling, try again");
    assert_eq!(rolled_sites(d, game_id, 1), 3);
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
            d, crate::troops::ArmySlotKey { game_id, structure_id: visitor_home, epoch: 0, slot: 1 },
        );
        super::deep_sites::descend(visitor, ExplorerKey { game_id, explorer_id: second }, START);
    }
    let mut seen = 0;
    let mut guards = array![];
    for index in 0..site_count(d, game_id) {
        let site = site_at(d, game_id, index);
        let kind = interact_with_state(d.games, || crate::logic::deep_sites::site(site).unwrap().kind);
        let bit = crate::deep::seat_bit(kind);
        if !all_sites && seen & bit != 0 {
            continue;
        }
        hold_site(d, site, home);
        let dies = kind == crate::rules::DEEP_CORE && seen & bit == 0;
        seen = seen | bit;
        let first = slot(site, 0);
        let second = slot(site, 1);
        seat_garrison(d, first, home, empire_cap());
        seat_garrison(d, second, mate, if dies {
            ONE_TICK_OF_POISON
        } else {
            empire_cap()
        });
        guards.append(first);
        guards.append(second);
    }
    assert_eq!(seen, 15);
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
fn a_garrison_refused_while_the_deep_catches_up_still_advances_its_cursor() {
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
    let command = garrison(army, slot(target, 3), 10 * crate::rules::RESOURCE_PRECISION);
    assert!(!execute_in_game(stranger, game_id, command, now));
    let refusal = world_test_support::tests::play_fixture::rejection(ref events, d.games);
    assert_eq!(refusal.reason, "The Deep is catching up, try again in a moment");
    assert_eq!(paid(d, game_id), START / TICK + cap(guard_count(every_site_at_the_empire_cap())));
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
        plays =
            Plays {
                count: plays.count + 1,
                gas: core::cmp::max(plays.gas, cost.gas),
                events: core::cmp::max(plays.events, cost.events),
            };
    }
    plays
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
struct SizeThree {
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

fn full_size_three(seed: felt252, dying: u32) -> SizeThree {
    let (d, game_id, _, owner, home_set) = held_deep_in(seed, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *home_set.at(0);
    let now = day_start(d, game_id, 1);
    set_entries(d, game_id, 0, 230);
    roll_until_ready(owner, game_id, home, 1, now, 987654321);
    assert_eq!(site_count(d, game_id), 43);
    let mut guards = array![];
    let mut homes = array![];
    for index in 0..site_count(d, game_id) {
        let site = site_at(d, game_id, index);
        hold_site(d, site, home);
        for place in 0..crate::rules::DEEP_GUARD_SLOTS {
            // A separate home per garrison, under the site's owner for exclusive resource sites.
            let ordinal = guards.len();
            let holder = 8_000_000 + Into::<u32, u64>::into(ordinal);
            distinct_home(d, game_id, home, holder);
            let troops = if dying == 172 || (dying == 86 && ordinal % 2 == 0) {
                ONE_TICK_OF_POISON
            } else {
                empire_cap()
            };
            let key = slot(site, place);
            seat_garrison(d, key, holder, troops);
            guards.append(key);
            homes.append(holder);
        }
    }
    SizeThree { d: owner, game_id, home, day_start: now, guards: guards.span(), homes: homes.span() }
}

fn size_three_play(board: SizeThree, case_name: ByteArray, now: u64) -> Cost {
    let cost = measured(board.d, board.game_id, nudge(board.home), now);
    println!("{}: {} Sierra gas, {} events", case_name, cost.gas, cost.events);
    assert_eq!(cost.refusal, "");
    cost
}

#[test]
fn every_guard_dying_on_the_first_tick_at_size_three_fits_one_play() {
    let board = full_size_three(14, 172);
    let now = board.day_start + TICK;
    let cost = size_three_play(board, "172 deaths", now);
    assert_eq!(cost.paid_ticks, now / TICK);
    interact_with_state(
        board.d.games,
        || {
            for key in board.guards {
                assert_eq!(crate::logic::deep_garrisons::home(*key), 0);
            }
            for home in board.homes {
                let key = ResourceKey { game_id: board.game_id, entity_id: *home };
                assert_eq!(crate::logic::race::member(key).glory, 0);
            }
        },
    );
    assert_under_the_ceiling(cost);
}

#[test]
fn one_tick_with_every_site_full_at_size_three_fits_one_play() {
    let board = full_size_three(14, 0);
    let now = board.day_start + TICK;
    let cost = size_three_play(board, "172 survivors", now);
    assert_eq!(cost.paid_ticks, now / TICK);
    interact_with_state(
        board.d.games,
        || {
            for key in board.guards {
                assert_eq!(
                    crate::logic::guards::guard(*key).troops.count,
                    (empire_cap() - ONE_TICK_OF_POISON) * crate::rules::RESOURCE_PRECISION,
                );
            }
        },
    );
    assert_under_the_ceiling(cost);
}

#[test]
fn a_mixed_death_and_survival_tick_at_size_three_fits_one_play() {
    let board = full_size_three(14, 86);
    let now = board.day_start + TICK;
    let cost = size_three_play(board, "86 deaths and 86 survivors", now);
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
fn the_capped_play_with_every_site_full_at_size_three_fits() {
    let board = full_size_three(14, 0);
    let now = board.day_start + 8 * TICK;
    let cost = size_three_play(board, "size-three capped tick payment", now);
    assert_eq!(cost.paid_ticks, board.day_start / TICK + cap(board.guards.len().into()));
    assert_under_the_ceiling(cost);
}

#[test]
fn the_day_turn_play_at_size_three_pays_its_last_ticks_and_rolls_nothing() {
    let board = full_size_three(14, 0);
    let end = day_start(board.d, board.game_id, 2);
    set_paid(board.d, board.game_id, end / TICK - 5);
    let cost = size_three_play(board, "size-three exact boundary payment", end);
    assert_eq!(cost.paid_ticks, end / TICK);
    assert_eq!(rolled_sites(board.d, board.game_id, 2), 0);
    assert_under_the_ceiling(cost);
}

#[test]
fn the_play_after_the_turn_at_size_three_rolls_under_the_ceiling() {
    let board = full_size_three(14, 0);
    let end = day_start(board.d, board.game_id, 2);
    set_paid(board.d, board.game_id, end / TICK - 5);
    let before = measured(board.d, board.game_id, nudge(board.home), end);
    assert_eq!(rolled_sites(board.d, board.game_id, 2), 0);
    let cost = size_three_play(board, "size-three roll at the exact boundary", end);
    assert_eq!(cost.paid_ticks, before.paid_ticks);
    assert_eq!(rolled_sites(board.d, board.game_id, 2), 3);
    assert_under_the_ceiling(cost);
}

#[test]
fn every_play_of_a_one_to_three_rollover_fits() {
    let (d, game_id, _, owner, homes) = held_deep_in(20, every_site_at_the_empire_cap());
    set_entries(d, game_id, 0, 230);
    let end = to_the_day_turn(d, game_id, 0);
    assert!(
        crate::logic::deep_sites::site_roll_cost(
            crate::rules::DEEP_GUARD_SLOTS.into(), true,
        ) <= crate::rules::DEEP_CATCH_UP_GUARD_TICKS,
    );
    let home = *homes.at(0);
    let costs = roll_until_ready(owner, game_id, home, 1, end, 4321);
    println!("size-one to size-three: {} plays, max {} Sierra gas and {} events", costs.count, costs.gas, costs.events);
    budget_headroom(costs.gas, costs.events);
    assert_eq!(rolled_sites(d, game_id, 1), 43);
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
    let outer = site_at(d, game_id, 42);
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
                let kinds = crate::deep::ring_kinds(draw, record.size, slot.ring);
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
    let (glory, height, altar) = interact_with_state(
        d.games,
        || {
            let mut glory = 0;
            let mut height = 0;
            for member in homes {
                let row = crate::logic::race::member(ResourceKey { game_id, entity_id: *member });
                glory += row.glory;
                height += row.contribution;
            }
            (glory, height, crate::state::read().banes.altar_bars.read((game_id, 1)))
        },
    );
    let (expected_glory, expected_height) = played_day_pay(game_id, 20);
    assert_eq!(glory, expected_glory * ticks.into() * crate::rules::RESOURCE_PRECISION);
    assert_eq!(height, expected_height * ticks.into() * crate::rules::RESOURCE_PRECISION);
    assert_eq!(altar.into(), (expected_glory - expected_height) * ticks.into());
    for member in homes {
        let row = interact_with_state(
            d.games, || crate::logic::race::member(ResourceKey { game_id, entity_id: *member }),
        );
        assert_eq!(row.glory, glory / 2);
        assert_eq!(row.contribution, height / 2);
    }
    let digest = turn_digest(d, game_id, guards, homes);
    measured_root(owner, game_id, nudge(home), final_now, 9999);
    assert_eq!(turn_digest(d, game_id, guards, homes), digest);
    digest
}

fn played_day_pay(game_id: u32, seed: u256) -> (u128, u128) {
    let settings = crate::logic::deep_sites::rules();
    let mut glory = 0;
    let mut height = 0;
    for ring in 0_u8..3 {
        let pay: u128 = crate::deep::site_pay(settings.building_pay, ring).into();
        for kind in crate::deep::ring_kinds(crate::deep::ring_draw(seed, game_id, ring, 0), 1, ring) {
            if *kind == crate::rules::DEEP_FOUNDATION {
                height += pay;
                glory += pay;
            } else if *kind == crate::rules::DEEP_ALTAR {
                glory += pay;
            }
        }
    }
    (glory, height)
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

fn prepare_descent(d: Deployment, game_id: u32, home: u64, day: u64, now: u64) -> ExplorerKey {
    let count = 10;
    world_test_support::tests::resource_commands::grant(
        d,
        ResourceKey { game_id, entity_id: home },
        crate::troops::stock_resource(crate::troops::TroopType::Knight, crate::troops::TroopTier::T1),
        count * crate::rules::RESOURCE_PRECISION,
    );
    applied(d, game_id, super::army_activity::muster(home, 0, 0, count), now);
    let explorer_id = super::army_activity::slot_army(
        d, crate::troops::ArmySlotKey { game_id, structure_id: home, epoch: day, slot: 0 },
    );
    let army = ExplorerKey { game_id, explorer_id };
    let explorer = super::army_activity::army(d, army);
    let spacing = crate::logic::settlement::spacing();
    let coord = crate::troops::Coord { y: explorer.coord.y + 2 * spacing, ..explorer.coord };
    battlefield_position(d, army, coord);
    let key = crate::spires::ExpeditionSpireKey { game_id, structure_id: home, epoch: day, depth: 2 };
    let spire = crate::geometry::neighbor(coord, 0);
    interact_with_state(d.games, || {
        while !crate::logic::spires::discover(key, spire, 0) {}
    });
    army
}

fn enter_deep(army: ExplorerKey) -> Command {
    Command::EnterDepth(crate::commands::EnterDepth { explorer_id: army.explorer_id, depth: 3 })
}

fn jump(whole: bool) -> felt252 {
    let (d, game_id, guards, owner, homes) = comparison_board(false, true);
    set_entries(d, game_id, 0, 230);
    let end = to_the_day_turn(d, game_id, 0);
    let home = *homes.at(0);
    let visitor = player(d, 2199);
    let visitor_home = interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, visitor.actor));
    let old_army = first_army(d, game_id, visitor_home);
    let spacing = crate::logic::settlement::spacing();
    assert_eq!(spacing, 100);
    let old_edge = crate::deep::to_coord(12, 12, spacing);
    battlefield_position(d, old_army, old_edge);
    let new_site = crate::deep::site_place(crate::deep::site_slot(37), spacing, crate::logic::deep_sites::rules());
    let edge_army = ExplorerKey {
        game_id,
        explorer_id: super::army_activity::slot_army(
            d, crate::troops::ArmySlotKey { game_id, structure_id: visitor_home, epoch: 0, slot: 1 },
        ),
    };
    battlefield_position(d, edge_army, new_site);
    let outside = crate::deep::to_coord(15, 15, spacing);
    assert!(!interact_with_state(d.games, || crate::logic::deep::on_map(game_id, outside)));

    // Use the same first root and final timestamp in both runs. Only the rollover is unbudgeted in the reference.
    let root = 12345;
    if whole {
        unbudgeted_roll(d, game_id, end, root);
    } else {
        measured_root(owner, game_id, nudge(home), end, root);
        assert_eq!(stored_day(d, game_id, 1).unwrap().size, 3);
        assert!(!day_ready(d, game_id, 1));
        assert!(interact_with_state(d.games, || crate::logic::deep::on_map(game_id, outside)));
        let record = stored_day(d, game_id, 1);
        let rolled = rolled_sites(d, game_id, 1);
        assert!(rolled > 0);
        let arrival = prepare_descent(owner, game_id, home, 1, end);
        let cost = measured_root(owner, game_id, enter_deep(arrival), end, 54321);
        assert_eq!(cost.refusal, "Deep is settling, try again");
        assert!(rolled_sites(d, game_id, 1) > rolled);
        assert_eq!(stored_day(d, game_id, 1), record);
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
    let arrival = if whole {
        prepare_descent(owner, game_id, home, 1, end)
    } else {
        ExplorerKey {
            game_id,
            explorer_id: super::army_activity::slot_army(
                owner, crate::troops::ArmySlotKey { game_id, structure_id: home, epoch: 1, slot: 0 },
            ),
        }
    };
    applied(owner, game_id, enter_deep(arrival), end);
    let landed = super::army_activity::army(d, arrival).coord;
    assert_eq!(landed, super::deep_sites::gate(d, game_id, 1));
    assert_eq!(crate::deep::from_heart(landed, spacing), 30);
    assert_eq!(paid(d, game_id), end / TICK);
    turn_digest(d, game_id, guards, homes)
}

#[test]
fn a_direct_jump_from_one_to_three_widens_at_preparation_and_lands_on_the_size_three_gate() {
    assert_eq!(jump(false), jump(true));
}

#[test]
fn growth_moves_the_edge_with_the_day() {
    let (d, game_id, _, owner, homes) = held_deep_in(20, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *homes.at(0);
    let army = first_army(d, game_id, home);
    let spacing = crate::logic::settlement::spacing();
    let edge = crate::deep::to_coord(12, 12, spacing);
    let outside = crate::geometry::neighbor(edge, 0);
    let outside_key = crate::geometry::tile_key(game_id, outside);
    battlefield_position(d, army, edge);
    let command = Command::Move(crate::commands::Move { explorer_id: army.explorer_id, directions: array![0].span() });
    assert_eq!(measured(owner, game_id, command, START).refusal, "movement leaves Deep");
    let before = interact_with_state(d.games, || crate::logic::map::tile(outside_key)).unwrap().data;
    assert!(interact_with_state(d.games, || crate::logic::map::occupancy(outside_key)).is_none());
    let biome: u128 = Into::<u8, u128>::into(crate::biome::Biome::Underground.into());
    assert_eq!(before / crate::map::BIOME_SCALE % crate::map::BYTE_RANGE, biome);

    set_entries(d, game_id, 0, 99);
    let tomorrow = day_start(d, game_id, 1);
    roll_until_ready(owner, game_id, home, 1, tomorrow, 12345);
    assert_eq!(stored_day(d, game_id, 1).unwrap().size, 1);
    set_entries(d, game_id, 1, 100);
    let next = day_start(d, game_id, 2);
    roll_until_ready(owner, game_id, home, 2, next, 54321);
    assert_eq!(stored_day(d, game_id, 2).unwrap().size, 2);
    assert_eq!(interact_with_state(d.games, || crate::logic::map::tile(outside_key)).unwrap().data, before);
    let arrival = prepare_descent(owner, game_id, home, 2, next);
    applied(owner, game_id, enter_deep(arrival), next);
    battlefield_position(d, arrival, edge);
    applied(
        owner,
        game_id,
        Command::Move(crate::commands::Move { explorer_id: arrival.explorer_id, directions: array![0].span() }),
        next,
    );
    assert_eq!(super::army_activity::army(d, arrival).coord, outside);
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
    before: (u32, u32, u32, u32),
    sites: Span<FinishSite>,
    winner: u8,
    finishers: Span<u8>,
    after: (u32, u32, u32, u32),
    payouts: Span<(u64, u128, u128)>,
}

fn finish_home(id: u64) -> u64 {
    8_000_000 + id
}

fn finishing_state(row: @FinishVector, cuts: u64) -> felt252 {
    let (d, game_id, _, owner, homes) = held_deep_in(22, Shape { sites: 0, ..the_rehearsal_guard() });
    let home = *homes.at(0);
    let boundary = START + 4 * TICK;
    for cut in 1..cuts {
        let now = START + 3 * TICK * cut / (cuts - 1);
        measured(owner, game_id, nudge(home), now);
    }
    set_paid(d, game_id, boundary / TICK - 1);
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
                assert_eq!(
                    crate::deep::site_pay(crate::logic::deep_sites::rules().building_pay, old.ring), *site.amount,
                );
                state
                    .deep
                    .sites
                    .write(
                        (game_id, key.entity_id),
                        Some(crate::deep::DeepSite { kind: *site.kind, aspect: *site.aspect, ..old }),
                    );
            },
        );
        let mut place = 0;
        for (holder, troops) in *site.guards {
            let guard = slot(key, place);
            let holder = finish_home(*holder);
            distinct_home(d, game_id, home, holder);
            seat_garrison(d, guard, holder, *troops + ONE_TICK_OF_POISON);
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
            assert_eq!(*(*row.finishers).at(0), *row.winner);
            assert_eq!(result.ended_at, boundary);
            assert_eq!(crate::logic::game::game(game_id).end_at, boundary);
            let (one, two, three, four) = *row.after;
            for (aspect, height) in array![(1, one), (2, two), (3, three), (4, four)] {
                assert_eq!(
                    crate::logic::race::hyperstructure(crate::race::AspectKey { game_id, aspect }).height, height,
                );
            }
            for (home, glory, contribution) in *row.payouts {
                let member = crate::logic::race::member(ResourceKey { game_id, entity_id: finish_home(*home) });
                assert_eq!(member.glory, *glory);
                assert_eq!(member.contribution, *contribution);
            }
        },
    );
    for (home, _, _) in *row.payouts {
        paid_homes.append(finish_home(*home));
    }
    let guarded = guarded.span();
    let paid_homes = paid_homes.span();
    assert_eq!(paid(d, game_id), boundary / TICK);
    let digest = turn_digest(d, game_id, guarded, paid_homes);
    measured(owner, game_id, nudge(home), boundary + 3 * TICK);
    assert_eq!(turn_digest(d, game_id, guarded, paid_homes), digest);
    digest
}

fn finish_from_vector(index: u32, cuts: u64) {
    // Finishing ticks and expected payments from deep-update-vectors.json.
    let vectors = read_txt(@FileTrait::new("../fixtures/deep-map-finish.txt"));
    let mut fields = vectors.span();
    let rows: Span<FinishVector> = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    assert_eq!(rows.len(), 5);
    let row = rows.at(index);
    assert_eq!(finishing_state(row, cuts), finishing_state(row, 1));
}

#[test]
fn two_aspects_finishing_on_one_tick_record_one_winner_and_pay_once() {
    finish_from_vector(0, 2);
}

#[test]
fn a_finishing_tie_between_ring_archives_follows_slot_order() {
    finish_from_vector(1, 3);
}

#[test]
fn a_finishing_tie_uses_the_same_slot_after_swapping_aspects() {
    finish_from_vector(2, 2);
}

#[test]
fn a_finishing_aspect_still_earns_glory_on_its_second_archive() {
    finish_from_vector(3, 2);
}

#[test]
fn a_finishing_archive_credits_three_homes_by_their_surviving_troops() {
    finish_from_vector(4, 3);
}

#[test]
fn a_midday_timeout_pays_its_final_ticks_and_does_not_prepare_another_day() {
    let (d, game_id) = super::aspects::setup_aspects_lasting(21, 7 * TICK);
    let army = deployed(d, game_id, 1, 1500);
    let home = super::army_activity::army(d, army).owner;
    let site = site_at(d, game_id, 0);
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
            assert_eq!(member.glory, 14 * crate::rules::RESOURCE_PRECISION);
        },
    );
    assert!(stored_day(d, game_id, 1).is_none());
}

#[test]
fn final_day_catch_up_finishes_after_the_last_tick_without_a_growth_roll() {
    let (d, game_id, guards, owner, homes) = held_deep_in(20, every_site_at_the_empire_cap());
    let end = day_start(d, game_id, 1) - TICK;
    interact_with_state(
        d.games,
        || {
            let game = crate::logic::game::game(game_id);
            crate::logic::game::write_game(game_id, crate::game::GameRegistry { end_at: end, ..game });
        },
    );
    set_entries(d, game_id, 0, 230);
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
