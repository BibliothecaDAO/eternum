use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
use crate::deep::{self, DeepDay, DeepSite};
use crate::resources::ResourceKey;
use super::{
    DayKindsTrait, DeepDayRecord, create_site, day_record, is_ready, reset_beast, site, site_coord, site_count, site_id,
};

pub fn roll_sites(game_id: u32, context: ExecutionContext, budget: u64) -> bool {
    let game = context.game.unbox();
    if context.timestamp < game.start_main_at || context.timestamp >= game.end_at {
        return true;
    }
    let unit = crate::clock::day_unit_seconds(game);
    let day = crate::days::day_of(game, unit, context.timestamp);
    if is_ready(game_id, day.index) {
        return true;
    }
    let record = prepare_day(game_id, day.index, context.raw_root);
    let state = crate::state::read();
    let root = state.deep.day_draws.read((game_id, day.index)).expect('missing Deep day draw');
    let mut kinds = DayKindsTrait::new(root, game_id, day.index, record.size);
    let cursor = state.deep.paid_tick.read(game_id).expect('missing Deep cursor');
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let mut spent = 0;
    for index in 0..site_count(record.size) {
        let key = ResourceKey { game_id, entity_id: site_id(game_id, index) };
        let old = site(key);
        if old.map(|row| row.day == day.index).unwrap_or(false) {
            continue;
        }
        let guards = if old.is_some() {
            crate::logic::deep_garrisons::count(key)
        } else {
            0
        };
        let cost = site_roll_cost(guards, old.is_none());
        if spent != 0 && spent + cost > budget {
            return false;
        }
        spent += cost;

        let slot = deep::site_slot(index);
        if let Some(previous) = old {
            if guards != 0 {
                let last_payable = crate::days::day_at_index(game, unit, previous.day).end / interval;
                assert!(cursor >= last_payable, "Deep garrison is still owed ticks");
            }
            crate::logic::deep_garrisons::clear(key, 0.try_into().unwrap());
        } else {
            let coord = site_coord(slot);
            crate::logic::deep::clear_expired_occupant(game_id, coord, context);
            assert!(
                crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)).is_none(),
                "new Deep site is occupied",
            );
            create_site(key, coord, day.start);
        }
        reset_beast(key, DeepSite { kind: kinds.at(slot), ring: slot.ring, day: day.index, aspect: 0 }, day.start);
    }
    true
}

fn site_roll_cost(guards: u64, new_site: bool) -> u64 {
    let creation = if new_site {
        crate::rules::DEEP_CATCH_UP_SITE_TICKS
    } else {
        0
    };
    guards * crate::rules::DEEP_CATCH_UP_DEATH_TICKS + 1 + creation
}

pub fn record_day_draw(game_id: u32, day: u64, raw_root: u256) -> u256 {
    let state = crate::state::write();
    if let Some(draw) = state.deep.day_draws.read((game_id, day)) {
        return draw;
    }
    state.deep.day_draws.write((game_id, day), Some(raw_root));
    raw_root
}

pub fn prepare_day(game_id: u32, day: u64, incoming_root: u256) -> DeepDayRecord {
    let root = record_day_draw(game_id, day, incoming_root);
    if let Some(record) = day_record(game_id, day) {
        return record;
    }
    let state = crate::state::write();
    let size = next_size(game_id);
    let bag = day / deep::SEAT_BAG_DAYS;
    let used = state.deep.seat_bags.read((game_id, bag));
    let (arrangement, mirror) = deep::seat(deep::seat_draw(root, game_id, day), used);
    let record = DeepDayRecord { size, arrangement, mirror };
    state.deep.days.write((game_id, day), Some(record));
    state.deep.seat_bags.write((game_id, bag), used | deep::seat_bit(arrangement));
    state.deep.latest_day.write(game_id, Some(day));
    emit_day(game_id, day, record);
    record
}

pub fn size_at_dawn(game_id: u32, day: u64) -> u8 {
    match day_record(game_id, day) {
        Some(record) => record.size,
        None => next_size(game_id),
    }
}

fn next_size(game_id: u32) -> u8 {
    let state = crate::state::read();
    let Some(previous) = state.deep.latest_day.read(game_id) else {
        return 1;
    };
    let old_size = day_record(game_id, previous).expect('missing Deep day record').size;
    let entries = state.deep.realms_entered.read((game_id, previous));
    let mut size = 1_u8;
    for threshold in crate::balance::deep::DEEP_GROWTH.span() {
        if entries < *threshold {
            break;
        }
        size += 1;
    }
    core::cmp::max(old_size, size)
}

fn emit_day(game_id: u32, day: u64, record: DeepDayRecord) {
    let mut points = array![];
    for aspect in 1_u8..5 {
        points.append(deep::point_of(record.arrangement, record.mirror, aspect));
    }
    let mut values = array![];
    DeepDay { size: record.size, points: points.span() }.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'DeepDay', keys: array![game_id.into(), day.into()].span(), values: values.span(),
            },
        ),
    );
}
