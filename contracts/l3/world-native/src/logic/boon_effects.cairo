use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
use crate::boons::{
    BoonDayKey, BoonKind, BoonWindow, IBoonEffectsDispatcherTrait, IBoonEffectsLibraryDispatcher, RateWindow,
    percent_on, step_of,
};
use crate::logic::construction::building_output::{CASTLE_PLOT, category_at, production_percent};
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;

const WHOLE_BPS: u128 = 10000;

pub fn percent(key: BoonDayKey, kind: BoonKind) -> u16 {
    percent_on(crate::logic::boons::on_day(key), kind, step_of(crate::balance::boons::BOON_RULES, kind))
}

pub fn home_percent(home: ResourceKey, day: u64, kind: BoonKind) -> u16 {
    percent(BoonDayKey { game_id: home.game_id, aspect: crate::logic::aspects::home_aspect(home), day }, kind)
}

pub fn foes_sent(home: ResourceKey, day: u64, troops: u128) -> u128 {
    let percent: u128 = home_percent(home, day, BoonKind::Warrior).into();
    if percent == 100 {
        return troops;
    }
    troops * percent / 100 / RESOURCE_PRECISION * RESOURCE_PRECISION
}

pub fn traveller_windows(home: ResourceKey, from: u64, until: u64) -> Span<BoonWindow> {
    dispatcher(home.game_id).traveller_windows(home, from, until)
}

pub fn worker_rates(home: ResourceKey, resource_types: Span<u8>, from: u64, until: u64) -> Span<Span<RateWindow>> {
    dispatcher(home.game_id).worker_rates(home, resource_types, from, until)
}

fn dispatcher(game_id: u32) -> IBoonEffectsLibraryDispatcher {
    IBoonEffectsLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::BRIDGE) }
}

pub fn read_windows(home: ResourceKey, kind: BoonKind, from: u64, until: u64) -> Span<BoonWindow> {
    if from >= until || !is_realm(home) {
        return array![].span();
    }
    let game = crate::logic::game::game(home.game_id);
    let unit = crate::clock::day_unit_seconds(game);
    let until = core::cmp::min(until, game.end_at);
    let mut cursor = core::cmp::max(from, game.start_main_at);
    let mut windows = array![];
    while cursor < until {
        let day = crate::days::day_of(game, unit, cursor);
        let percent = home_percent(home, day.index, kind);
        if percent != 100 {
            windows.append(BoonWindow { percent, start: cursor, end: core::cmp::min(day.end, until) });
        }
        cursor = day.end;
    }
    windows.span()
}

fn is_realm(home: ResourceKey) -> bool {
    assert!(crate::logic::structures::exists(home), "missing structure");
    let base = crate::state::read().structures.structures.entry((home.game_id, home.entity_id)).base.read();
    base.category == crate::taxonomy::REALM_CATEGORY
}

pub fn read_worker_rates(home: ResourceKey, resource_types: Span<u8>, from: u64, until: u64) -> Span<Span<RateWindow>> {
    let windows = read_windows(home, BoonKind::Worker, from, until);
    let mut rates = array![];
    for resource_type in resource_types {
        rates.append(rates_in(windows, home, *resource_type));
    }
    rates.span()
}

fn rates_in(windows: Span<BoonWindow>, home: ResourceKey, resource_type: u8) -> Span<RateWindow> {
    if windows.is_empty() {
        return array![].span();
    }
    let output = realm_output_of(home, resource_type);
    let mut rates = array![];
    for window in windows {
        rates
            .append(
                RateWindow {
                    rate: rate_at(output, *window.percent),
                    start: (*window.start).try_into().unwrap(),
                    end: (*window.end).try_into().unwrap(),
                },
            );
    }
    rates.span()
}

#[derive(Copy, Drop)]
struct RealmOutput {
    castle: u64,
    sum: u128,
    doctrine_bps: u128,
    clock_scale: u64,
}

fn realm_output_of(home: ResourceKey, resource_type: u8) -> RealmOutput {
    let clock_scale = crate::clock::per_second(home.game_id, 1);
    let castle = castle_labor(home, resource_type);
    let doctrine_bps = production_percent(home, resource_type);
    let running: u128 = (crate::logic::resources::production(home, resource_type).production_rate / clock_scale).into();
    let made_by_buildings = running - core::cmp::min(running, castle.into());
    let whole = WHOLE_BPS + doctrine_bps;
    RealmOutput { castle, sum: (made_by_buildings * WHOLE_BPS + whole - 1) / whole, doctrine_bps, clock_scale }
}

fn castle_labor(home: ResourceKey, resource_type: u8) -> u64 {
    if resource_type != crate::resources::LABOR || category_at(home, CASTLE_PLOT) != crate::research::WORKSHOP {
        return 0;
    }
    crate::logic::resources::level_labor_rate(crate::logic::structures::record(home).base.level)
}

fn rate_at(output: RealmOutput, percent: u16) -> u64 {
    let raised = output.sum * (output.doctrine_bps + Into::<u16, u128>::into(percent) * 100) / WHOLE_BPS;
    (output.castle + raised.try_into().unwrap()) * output.clock_scale
}
