use snforge_std::interact_with_state;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::{FIXTURE_SEASON_SECONDS, FIXTURE_START, fixture_params};
use world_test_support::tests::registrar::{CreateGameParams, day_start};
use world_test_support::tests::resource_commands::grant;
use crate::balance::boons::BOON_RULES;
use crate::balance::deep::DEEP_SETTINGS;
use crate::boons::{
    AltarMinutes, BOON_KINDS, BoonDay, BoonDayKey, BoonKind, BoonWindow, SentBane, percent_on, step_of,
};
use crate::commands::Command;
use crate::discovery::Discovery;
use crate::logic::altars::AltarBarsTrait;
use crate::race::AspectKey;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlotKey};
use super::army_activity::{army, found, muster, player, slot_army};
use super::deep_sites::{applied, deployed, seize, site};

const NOTHING: AltarMinutes = AltarMinutes { traveller: 0, hunter: 0, worker: 0, warrior: 0 };

fn game(scale: u8) -> (Deployment, u32) {
    super::aspects::setup_aspects_with(
        CreateGameParams {
            seed: 5,
            clock_scale: scale,
            dev_mode_on: scale != 1,
            duration_seconds: FIXTURE_SEASON_SECONDS / scale.into(),
            ..fixture_params('boons'),
        },
    )
}

pub fn give_boon(d: Deployment, game_id: u32, aspect: u8, day: u64, kind: BoonKind) {
    interact_with_state(d.games, || crate::logic::boons::bless(BoonDayKey { game_id, aspect, day }, kind));
}

pub fn send_bane(d: Deployment, game_id: u32, aspect: u8, day: u64, kind: BoonKind, sender: u8) {
    interact_with_state(
        d.games, || crate::logic::boons::curse(BoonDayKey { game_id, aspect, day }, SentBane { kind, sender }),
    );
}

fn on_day(d: Deployment, game_id: u32, aspect: u8, day: u64) -> BoonDay {
    interact_with_state(d.games, || crate::logic::boons::on_day(BoonDayKey { game_id, aspect, day }))
}

fn sent(kind: BoonKind, sender: u8) -> BoonDay {
    BoonDay { boon: None, banes: array![SentBane { kind, sender }].span() }
}

fn given(kind: BoonKind) -> BoonDay {
    BoonDay { boon: Some(kind), banes: array![].span() }
}

fn nothing() -> BoonDay {
    BoonDay { boon: None, banes: array![].span() }
}

fn bar(d: Deployment, game_id: u32, aspect: u8) -> AltarMinutes {
    interact_with_state(d.games, || crate::logic::altars::minutes(AspectKey { game_id, aspect }))
}

fn hold(d: Deployment, game_id: u32, aspect: u8, bar: AltarMinutes) {
    interact_with_state(
        d.games,
        || {
            let minutes = crate::state::write().banes.altar_minutes;
            let free_day = minutes.read((game_id, aspect)) / 0x10000000000000000;
            let packed: u128 = bar.traveller.into()
                + bar.hunter.into() * 0x10000
                + bar.worker.into() * 0x100000000
                + bar.warrior.into() * 0x1000000000000;
            minutes.write((game_id, aspect), free_day * 0x10000000000000000 + packed);
        },
    );
}

fn raise(d: Deployment, game_id: u32, aspect: u8, height: u32) {
    interact_with_state(d.games, || crate::state::write().season.aspect_heights.write((game_id, aspect), height));
}

fn nudge(d: Deployment, home: ResourceKey, now: u64) {
    applied(
        d,
        home.game_id,
        Command::SetEntityName(crate::names::SetEntityName { entity_id: home.entity_id, name: 'boon proof' }),
        now,
    );
}

fn tick_seconds(d: Deployment, game_id: u32) -> u64 {
    interact_with_state(d.games, || crate::clock::armies_tick_seconds(crate::logic::game::game(game_id)))
}

fn altar_held(d: Deployment, game_id: u32) -> ResourceKey {
    let key = deployed(d, game_id, 1, 1500);
    let home = ResourceKey { game_id, entity_id: army(d, key).owner };
    seize(d, key, site(d, game_id, crate::rules::DEEP_ALTAR_HUNTER), 0);
    home
}

fn homes_of_every_aspect(d: Deployment, game_id: u32) -> Span<ResourceKey> {
    let mut homes = array![];
    for aspect in 1_u8..5 {
        let member = player(d, 7100 + aspect.into());
        homes.append(ResourceKey { game_id, entity_id: found(member, game_id, aspect) });
    }
    homes.span()
}

#[test]
fn two_altars_fill_the_bar_in_fifteen_hundred_minutes_and_the_kind_that_gave_most_decides() {
    let (d, game_id) = game(1);
    raise(d, game_id, 3, 40);
    raise(d, game_id, 4, 20);
    assert_eq!(DEEP_SETTINGS.altar_threshold, 3000);
    interact_with_state(
        d.games,
        || {
            let mut bars = AltarBarsTrait::load(game_id);
            for minute in 0_u32..1500 {
                assert!(!bars.is_full(1));
                bars.hold(1, BoonKind::Hunter);
                bars.hold(1, if minute < 100 {
                    BoonKind::Hunter
                } else {
                    BoonKind::Worker
                });
            }
            assert!(bars.is_full(1));
            assert_eq!(bars.minutes(1), AltarMinutes { hunter: 1600, worker: 1400, ..NOTHING });
            bars.give_filled(1, 0, array![0, 0, 40, 20].span());
            bars.save();
        },
    );
    assert_eq!(bar(d, game_id, 1), NOTHING);
    assert_eq!(on_day(d, game_id, 1, 1), given(BoonKind::Hunter));
    assert_eq!(on_day(d, game_id, 3, 1), sent(BoonKind::Hunter, 1));
    for (aspect, day) in array![(1_u8, 0_u64), (3, 0), (2, 1), (4, 1), (1, 2), (3, 2)] {
        assert_eq!(on_day(d, game_id, aspect, day), nothing());
    }
}

#[test]
fn kinds_that_gave_the_same_and_rivals_as_high_go_by_their_order() {
    let half = DEEP_SETTINGS.altar_threshold / 2;
    for (source, minutes, kind, rival) in array![
        (1_u8, AltarMinutes { traveller: half, warrior: half, ..NOTHING }, BoonKind::Traveller, 2_u8),
        (2, AltarMinutes { hunter: half, warrior: half, ..NOTHING }, BoonKind::Hunter, 1),
        (3, AltarMinutes { worker: half, warrior: half, ..NOTHING }, BoonKind::Worker, 1),
        (4, AltarMinutes { warrior: 2 * half, ..NOTHING }, BoonKind::Warrior, 1),
    ] {
        let (d, game_id) = game(1);
        hold(d, game_id, source, minutes);
        interact_with_state(
            d.games,
            || {
                let mut bars = AltarBarsTrait::load(game_id);
                bars.give_filled(source, 0, array![0, 0, 0, 0].span());
                bars.save();
            },
        );
        assert_eq!(on_day(d, game_id, source, 1), given(kind));
        assert_eq!(on_day(d, game_id, rival, 1), sent(kind, source));
    }
}

fn a_held_altar_fills_the_bar(scale: u8) {
    let (d, game_id) = game(scale);
    let home = altar_held(d, game_id);
    raise(d, game_id, 2, 10);
    let full = DEEP_SETTINGS.altar_threshold;
    hold(d, game_id, 1, AltarMinutes { traveller: full - 2, ..NOTHING });
    let interval = tick_seconds(d, game_id);
    let boundary = (FIXTURE_START / interval + 1) * interval;
    nudge(d, home, boundary);
    assert_eq!(bar(d, game_id, 1), AltarMinutes { traveller: full - 2, hunter: 1, ..NOTHING });
    nudge(d, home, boundary + interval - 1);
    assert_eq!(bar(d, game_id, 1), AltarMinutes { traveller: full - 2, hunter: 1, ..NOTHING });
    nudge(d, home, boundary + interval);
    assert_eq!(bar(d, game_id, 1), NOTHING);
    assert_eq!(on_day(d, game_id, 1, 0), nothing());
    assert_eq!(on_day(d, game_id, 1, 1), given(BoonKind::Traveller));
    assert_eq!(on_day(d, game_id, 2, 1), sent(BoonKind::Traveller, 1));
    nudge(d, home, boundary + 2 * interval);
    assert_eq!(bar(d, game_id, 1), AltarMinutes { hunter: 1, ..NOTHING });
}

#[test]
fn a_minute_on_an_altar_gives_the_bar_one_of_its_kind_and_the_last_gives_tomorrows_boon() {
    a_held_altar_fills_the_bar(1);
}

#[test]
fn the_bar_counts_the_games_minutes_at_twelve_times_the_speed() {
    a_held_altar_fills_the_bar(12);
}

fn a_night_nobody_acts(scale: u8, somebody_acted_today: bool) {
    let (d, game_id) = game(scale);
    let home = altar_held(d, game_id);
    hold(d, game_id, 1, AltarMinutes { worker: DEEP_SETTINGS.altar_threshold - 1, ..NOTHING });
    let morning = day_start(d, game_id, 1) + 10 * tick_seconds(d, game_id);
    if somebody_acted_today {
        interact_with_state(d.games, || crate::logic::altars::close_day_to_boons(game_id, 1));
    }
    nudge(d, home, morning);
    let (first, untouched) = if somebody_acted_today {
        (2, 1)
    } else {
        (1, 2)
    };
    for _ in 0_u8..2 {
        assert_eq!(on_day(d, game_id, 1, first), given(BoonKind::Worker));
        assert_eq!(on_day(d, game_id, 2, first), sent(BoonKind::Worker, 1));
        for aspect in 1_u8..3 {
            assert_eq!(on_day(d, game_id, aspect, untouched), nothing());
            assert_eq!(on_day(d, game_id, aspect, 3), nothing());
        }
        nudge(d, home, morning + tick_seconds(d, game_id));
    }
    nudge(d, home, day_start(d, game_id, 2));
    assert_eq!(on_day(d, game_id, 1, 3), nothing());
}

#[test]
fn a_bar_filled_on_a_quiet_night_gives_its_boon_that_morning() {
    a_night_nobody_acts(1, false);
    a_night_nobody_acts(12, false);
}

#[test]
fn a_bar_filled_yesterday_and_paid_after_somebody_acted_gives_its_boon_the_first_day_nobody_has_acted_on() {
    a_night_nobody_acts(1, true);
    a_night_nobody_acts(12, true);
}

fn a_second_bar_the_same_day(scale: u8) {
    let (d, game_id) = game(scale);
    let home = altar_held(d, game_id);
    let full = DEEP_SETTINGS.altar_threshold;
    hold(d, game_id, 1, AltarMinutes { hunter: full - 1, ..NOTHING });
    let interval = tick_seconds(d, game_id);
    let boundary = (FIXTURE_START / interval + 1) * interval;
    nudge(d, home, boundary);
    assert_eq!(on_day(d, game_id, 1, 1), given(BoonKind::Hunter));
    let second = AltarMinutes { warrior: full - 1, hunter: 1, ..NOTHING };
    hold(d, game_id, 1, AltarMinutes { hunter: 0, ..second });
    nudge(d, home, boundary + interval);
    nudge(d, home, boundary + 2 * interval);
    assert_eq!(bar(d, game_id, 1), second);
    assert_eq!(on_day(d, game_id, 1, 2), nothing());
    nudge(d, home, day_start(d, game_id, 1));
    assert_eq!(on_day(d, game_id, 1, 1), given(BoonKind::Hunter));
    assert_eq!(on_day(d, game_id, 1, 2), given(BoonKind::Warrior));
    assert_eq!(on_day(d, game_id, 2, 2), sent(BoonKind::Warrior, 1));
    assert_eq!(bar(d, game_id, 1), NOTHING);
}

#[test]
fn a_second_bar_filled_the_same_day_waits_full_and_gives_the_day_after() {
    a_second_bar_the_same_day(1);
    a_second_bar_the_same_day(12);
}

#[test]
fn each_kind_moves_its_own_rate_for_the_aspect_and_its_rival_and_no_other() {
    let (d, game_id) = game(1);
    let homes = homes_of_every_aspect(d, game_id);
    let steps = array![(1_u64, 25_u16), (2, 25), (3, 25), (4, 15)];
    for index in 0_u32..4 {
        let kind = *BOON_KINDS.span().at(index);
        let (day, step) = *steps.at(index);
        assert_eq!(step_of(BOON_RULES, kind), step);
        give_boon(d, game_id, 1, day, kind);
        send_bane(d, game_id, 2, day, kind, 1);
        let (blessed, cursed) = if kind == BoonKind::Warrior {
            (100 - step, 100 + step)
        } else {
            (100 + step, 100 - step)
        };
        for other in BOON_KINDS.span() {
            let expected = if *other == kind {
                array![blessed, cursed, 100, 100]
            } else {
                array![100, 100, 100, 100]
            };
            for place in 0_u32..4 {
                let home = *homes.at(place);
                let read = interact_with_state(
                    d.games, || crate::logic::boon_effects::home_percent(home, day, *other),
                );
                assert_eq!(read, *expected.at(place));
            }
        }
    }
}

#[test]
fn two_banes_of_a_kind_count_once_and_a_boon_of_that_kind_cancels_them() {
    let step = 25;
    let banes = array![
        SentBane { kind: BoonKind::Hunter, sender: 2 }, SentBane { kind: BoonKind::Hunter, sender: 3 },
        SentBane { kind: BoonKind::Worker, sender: 4 },
    ]
        .span();
    assert_eq!(percent_on(BoonDay { boon: None, banes }, BoonKind::Hunter, step), 75);
    assert_eq!(percent_on(BoonDay { boon: Some(BoonKind::Hunter), banes }, BoonKind::Hunter, step), 100);
    assert_eq!(percent_on(BoonDay { boon: Some(BoonKind::Hunter), banes }, BoonKind::Worker, step), 75);
    assert_eq!(percent_on(BoonDay { boon: Some(BoonKind::Hunter), banes }, BoonKind::Traveller, step), 100);
}

#[test]
fn an_aspect_keeps_one_boon_and_every_rivals_bane_of_a_day() {
    let (d, game_id) = game(1);
    give_boon(d, game_id, 4, 7, BoonKind::Warrior);
    for (sender, kind) in array![(1_u8, BoonKind::Traveller), (3, BoonKind::Warrior), (2, BoonKind::Worker)] {
        send_bane(d, game_id, 4, 7, kind, sender);
    }
    let banes = array![
        SentBane { kind: BoonKind::Traveller, sender: 1 }, SentBane { kind: BoonKind::Worker, sender: 2 },
        SentBane { kind: BoonKind::Warrior, sender: 3 },
    ]
        .span();
    assert_eq!(on_day(d, game_id, 4, 7), BoonDay { boon: Some(BoonKind::Warrior), banes });
}

fn production_across_a_boon_day(scale: u8) {
    let (d, game_id) = game(scale);
    let homes = homes_of_every_aspect(d, game_id);
    let day = 2;
    give_boon(d, game_id, 1, day, BoonKind::Worker);
    send_bane(d, game_id, 2, day, BoonKind::Worker, 1);
    let (dawn, nightfall) = (day_start(d, game_id, day), day_start(d, game_id, day + 1));
    let base = 100 * Into::<u8, u64>::into(scale);
    for (place, percent) in array![(0_u32, 125_u64), (1, 75), (2, 100)] {
        let home = *homes.at(place);
        let settled = interact_with_state(
            d.games,
            || {
                let windows = crate::logic::boon_effects::read_windows(
                    home, BoonKind::Worker, dawn - 50, nightfall + 100,
                );
                let expected = if percent == 100 {
                    array![]
                } else {
                    array![BoonWindow { percent: percent.try_into().unwrap(), start: dawn, end: nightfall }]
                };
                assert_eq!(windows, expected.span());
                let mut resource = crate::resources::SettledResource {
                    balance: 0,
                    production: crate::resources::Production {
                        building_count: 1,
                        production_rate: base,
                        output_amount_left: crate::resources::UNLIMITED_OUTPUT,
                        last_settled_at: (dawn - 50).try_into().unwrap(),
                        remainder: 0,
                    },
                    weight: crate::resources::Weight { capacity: crate::resources::UNLIMITED_OUTPUT, weight: 0 },
                    limit: None,
                };
                let slot = (game_id, home.entity_id, crate::resources::WHEAT);
                crate::state::write().resources.productions.write(slot, resource.production);
                let rates = crate::logic::boon_effects::read_worker_rates(
                    home, array![crate::resources::WHEAT].span(), dawn - 50, nightfall + 100,
                );
                crate::resources::settle_windows(
                    crate::resources::WHEAT, ref resource, 0, (nightfall + 100).try_into().unwrap(), *rates.at(0),
                );
                resource.balance
            },
        );
        let through = base * (150 + (nightfall - dawn) * percent / 100);
        assert_eq!(settled, through.into());
    }
}

#[test]
fn production_settled_days_later_changes_rate_at_dawn_and_at_nightfall_exactly() {
    production_across_a_boon_day(1);
    production_across_a_boon_day(12);
}

fn stamina_across_a_boon_day(scale: u8) {
    let (d, game_id) = game(scale);
    let homes = homes_of_every_aspect(d, game_id);
    give_boon(d, game_id, 1, 1, BoonKind::Traveller);
    send_bane(d, game_id, 2, 1, BoonKind::Traveller, 1);
    let dawn = day_start(d, game_id, 1);
    let interval = tick_seconds(d, game_id);
    let gain: u64 = crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_gain_per_tick.into();
    let refilled = |home: ResourceKey, coord: crate::troops::Coord| -> u64 {
        interact_with_state(
            d.games,
            || {
                let mut bar = crate::troops::Stamina {
                    amount: 0, settled_at: (dawn - 4 * interval).try_into().unwrap(), remainder: 0,
                };
                let mut boosts = Default::default();
                crate::logic::stamina_effects::refill(
                    home,
                    coord,
                    ref bar,
                    ref boosts,
                    1000000,
                    10000,
                    0,
                    crate::troops::StaminaRefill {
                        stamina_config: crate::balance::rules::TROOP_STAMINA_CONFIG,
                        armies_tick_in_seconds: interval,
                        timestamp: dawn + 8 * interval,
                    },
                );
                bar.amount
            },
        )
    };
    let surface = crate::troops::Coord { alt: false, x: 100, y: 100 };
    let deep = crate::deep::center(crate::balance::settlement::SETTLEMENT_SPACING_STEPS);
    for (place, ticks) in array![(0_u32, 14_u64), (1, 10), (2, 12), (3, 12)] {
        assert_eq!(refilled(*homes.at(place), surface), ticks * gain);
        assert_eq!(refilled(*homes.at(place), deep), 12 * gain);
    }
}

#[test]
fn stamina_comes_back_a_quarter_faster_or_slower_from_dawn_above_the_deep() {
    stamina_across_a_boon_day(1);
    stamina_across_a_boon_day(12);
}

#[derive(Copy, Drop)]
struct Cleared {
    sent: u128,
    counted: u128,
    paid: u128,
    base: u128,
}

fn clear_in_the_third_ring(kind: BoonKind, blessed: bool) -> Cleared {
    let (d, game_id) = game(1);
    let home = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    applied(
        d,
        game_id,
        world_test_support::tests::building_commands::create(home, crate::research::BARRACKS),
        FIXTURE_START,
    );
    if blessed {
        give_boon(d, game_id, 1, 1, kind);
    } else {
        send_bane(d, game_id, 1, 1, kind, 2);
    }
    let now = day_start(d, game_id, 1);
    grant(d, home, crate::resources::WHEAT, 10000 * RESOURCE_PRECISION);
    applied(d, game_id, muster(home.entity_id, 0, 0, 40), now);
    let key = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home.entity_id, slot: 0 }),
    };
    world_test_support::tests::registrar::stand_in_ring(d, key, 0, 3);
    let destination = crate::geometry::neighbor(army(d, key).coord, 0);
    let root = world_test_support::tests::registrar::discovery_root(
        game_id, world_test_support::tests::registrar::next_finds(d, key), 0, Discovery::Camp,
    );
    assert!(world_test_support::tests::registrar::explore_with_root(d, game_id, key.explorer_id, root, now));
    let site = interact_with_state(
        d.games,
        || ResourceKey {
            game_id,
            entity_id: crate::logic::map::occupancy(crate::geometry::tile_key(game_id, destination)).unwrap().entity_id,
        },
    );
    let sent = super::deep_sites::beast(d, site);
    let found = interact_with_state(d.games, || crate::logic::expeditions::expedition_site(site).unwrap());
    world_test_support::tests::registrar::strong_frontier_army(d, game_id, key);
    for stock in array![crate::resources::LABOR, crate::resources::WHEAT] {
        world_test_support::tests::frontier_economy::drain(d, home, stock, now + 60);
    }
    applied(
        d,
        game_id,
        Command::BattleGuard(
            crate::commands::Battle { attacker_id: key.explorer_id, defender_id: site.entity_id },
        ),
        now + 60,
    );
    interact_with_state(
        d.games,
        || {
            let receipt = crate::logic::expeditions::expedition_site(site).unwrap().clear.unwrap();
            let pay_percent = crate::logic::expedition_rules::ring_rules(0, 3).pay_percent;
            let base = crate::expeditions::site_reward(found.category, found, false, pay_percent).unwrap();
            Cleared {
                sent, counted: found.initial_guard_count, paid: receipt.reward.unwrap().amount, base: base.amount,
            }
        },
    )
}

#[test]
fn the_hunters_boon_pays_a_surface_clear_a_quarter_more_and_its_bane_a_quarter_less() {
    for (blessed, percent) in array![(true, 125_u128), (false, 75)] {
        let cleared = clear_in_the_third_ring(BoonKind::Hunter, blessed);
        assert_eq!(cleared.sent, cleared.counted);
        assert_eq!(cleared.paid, cleared.base * percent / 100);
    }
}

#[test]
fn the_warrior_changes_the_troops_of_a_guard_and_never_its_pay() {
    for (blessed, percent) in array![(true, 85_u128), (false, 115)] {
        let cleared = clear_in_the_third_ring(BoonKind::Warrior, blessed);
        assert_eq!(cleared.sent, cleared.counted * percent / 100 / RESOURCE_PRECISION * RESOURCE_PRECISION);
        assert_eq!(cleared.paid, cleared.base);
    }
}

#[test]
fn a_guard_of_four_thousand_is_sent_with_three_thousand_four_hundred() {
    let (d, game_id) = game(1);
    let homes = homes_of_every_aspect(d, game_id);
    give_boon(d, game_id, 1, 1, BoonKind::Warrior);
    send_bane(d, game_id, 2, 1, BoonKind::Warrior, 1);
    for (place, troops) in array![(0_u32, 3400_u128), (1, 4600), (2, 4000), (3, 4000)] {
        let home = *homes.at(place);
        interact_with_state(
            d.games,
            || {
                let sent = crate::logic::boon_effects::foes_sent(home, 1, 4000 * RESOURCE_PRECISION);
                assert_eq!(sent, troops * RESOURCE_PRECISION);
                let other_day = crate::logic::boon_effects::foes_sent(home, 2, 4000 * RESOURCE_PRECISION);
                assert_eq!(other_day, 4000 * RESOURCE_PRECISION);
            },
        );
    }
}

fn no_boon_changes_the_deep(kind: BoonKind) {
    let (d, game_id) = game(1);
    give_boon(d, game_id, 1, 0, kind);
    let key = deployed(d, game_id, 1, 1500);
    let home = ResourceKey { game_id, entity_id: army(d, key).owner };
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    let ring = super::deep_sites::ring_of(d, mine);
    assert_eq!(super::deep_sites::beast(d, mine), ring.guard);
    let held = seize(d, key, mine, 0);
    interact_with_state(
        d.games,
        || {
            let productions = crate::state::write().resources.productions;
            let labor = (game_id, home.entity_id, crate::resources::LABOR);
            productions
                .write(labor, crate::resources::Production { production_rate: 0, ..productions.read(labor) });
        },
    );
    let labor = |now: u64| -> u128 {
        world_test_support::tests::frontier_economy::settle(d, home, crate::resources::LABOR, now);
        interact_with_state(d.games, || crate::logic::resources::balance(home, crate::resources::LABOR))
    };
    let interval = tick_seconds(d, game_id);
    let boundary = (FIXTURE_START / interval + 1) * interval;
    let before = labor(FIXTURE_START);
    nudge(d, home, boundary);
    assert_eq!(labor(boundary) - before, ring.pay);
    assert_eq!(super::deep_sites::garrisoned(d, held), 1500 * RESOURCE_PRECISION - ring.poison);
}

#[test]
fn no_boon_changes_a_deep_sites_beast_its_pay_or_its_poison() {
    for kind in BOON_KINDS.span() {
        no_boon_changes_the_deep(*kind);
    }
}

#[test]
fn a_boon_never_falls_on_a_day_after_the_season() {
    let (d, game_id) = game(1);
    let last = interact_with_state(
        d.games,
        || {
            let game = crate::logic::game::game(game_id);
            crate::days::day_of(game, crate::clock::day_unit_seconds(game), game.end_at - 1).index
        },
    );
    hold(d, game_id, 1, AltarMinutes { hunter: DEEP_SETTINGS.altar_threshold, ..NOTHING });
    interact_with_state(
        d.games,
        || {
            let mut bars = AltarBarsTrait::load(game_id);
            bars.give_filled(1, last, array![0, 0, 0, 0].span());
            bars.save();
        },
    );
    assert_eq!(on_day(d, game_id, 1, last + 1), nothing());
    assert_eq!(bar(d, game_id, 1), AltarMinutes { hunter: DEEP_SETTINGS.altar_threshold, ..NOTHING });
}
