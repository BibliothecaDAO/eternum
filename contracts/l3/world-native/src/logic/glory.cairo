use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::glory::{GloryRules, GloryWin, IGloryWinsDispatcherTrait, IGloryWinsLibraryDispatcher};
use crate::resources::ResourceKey;

pub fn rules() -> GloryRules {
    crate::balance::glory::GLORY_RULES
}

pub fn credit(key: ResourceKey, glory: u128, contribution: u128, timestamp: u64) {
    if glory == 0 && contribution == 0 {
        return;
    }
    let mut value = crate::logic::race::member(key);
    let won = past_the_daily_line(key, glory, timestamp);
    value.glory += won;
    value.contribution += contribution;
    crate::state::write().season.race_members.write((key.game_id, key.entity_id), (value.glory, value.contribution));
    crate::logic::race::emit('RaceMember', key, value);
    add_lifetime(crate::logic::structures::owner(key), won);
}

pub fn carry(carry: crate::glory::GloryCarry) {
    assert!(carry.glory != 0, "invalid glory amount");
    assert!(carry.account != 0.try_into().unwrap(), "invalid account");
    if crate::state::read().season.carried_glory.read(carry.account) != 0 {
        return;
    }
    crate::state::write().season.carried_glory.write(carry.account, carry.glory);
    add_lifetime(carry.account, carry.glory);
}

pub fn lifetime(account: starknet::ContractAddress) -> u128 {
    crate::state::read().season.account_glory.read(account)
}

fn add_lifetime(account: starknet::ContractAddress, glory: u128) {
    if glory == 0 {
        return;
    }
    assert!(account != 0.try_into().unwrap(), "invalid account");
    let won = lifetime(account) + glory;
    crate::state::write().season.account_glory.write(account, won);
    crate::logic::race::emit('AccountGlory', account, won);
}

pub fn win(home: ResourceKey, win: GloryWin, timestamp: u64) {
    IGloryWinsLibraryDispatcher { class_hash: crate::logic::release::class_of(home.game_id, crate::slots::PRIZES) }
        .win_glory(home, win, timestamp);
}

pub fn settle_win(home: ResourceKey, win: GloryWin, timestamp: u64) {
    match win {
        GloryWin::Ruin(cache) => ruin_cleared(home, cache, timestamp),
        GloryWin::Band(depth) => band_beaten(home, depth, timestamp),
        GloryWin::Site((site, held_by)) => site_taken(home, site, held_by, timestamp),
    }
}

fn ruin_cleared(home: ResourceKey, cache: u128, timestamp: u64) {
    if cache == 0 || !take_daily(home, crate::glory::RUIN_SOURCE, rules().ruins_a_day, timestamp) {
        return;
    }
    credit(home, cache * crate::rules::RESOURCE_PRECISION, 0, timestamp);
}

fn band_beaten(home: ResourceKey, depth: u8, timestamp: u64) {
    let rules = rules();
    let glory = crate::glory::band_glory(rules, depth);
    if glory == 0 || !take_daily(home, crate::glory::BAND_SOURCE, rules.bands_a_day, timestamp) {
        return;
    }
    credit(home, Into::<u32, u128>::into(glory) * crate::rules::RESOURCE_PRECISION, 0, timestamp);
}

fn site_taken(home: ResourceKey, site_id: u64, held_by: u8, timestamp: u64) {
    let site = ResourceKey { game_id: home.game_id, entity_id: site_id };
    if held_by == crate::logic::aspects::home_aspect(home) {
        return;
    }
    let rules = rules();
    let held_since = crate::state::read().season.site_held_at.read((site.game_id, site.entity_id));
    crate::state::write().season.site_held_at.write((site.game_id, site.entity_id), timestamp);
    if rules.site_take == 0 || held_by == 0 || timestamp < held_since
        + rules.site_held_seconds || !take_daily(home, crate::glory::site_tag(site.entity_id), 1, timestamp) {
        return;
    }
    credit(home, Into::<u32, u128>::into(rules.site_take) * crate::rules::RESOURCE_PRECISION, 0, timestamp);
}

pub fn bane_day_done(home: ResourceKey, timestamp: u64) {
    credit(home, Into::<u32, u128>::into(rules().bane_day) * crate::rules::RESOURCE_PRECISION, 0, timestamp);
}

fn past_the_daily_line(key: ResourceKey, glory: u128, timestamp: u64) -> u128 {
    if glory == 0 {
        return 0;
    }
    let today = day(key.game_id, timestamp);
    let (counted, won) = crate::state::read().season.glory_days.read((key.game_id, key.entity_id));
    let won_today = if counted == today {
        won
    } else {
        0
    };
    crate::state::write().season.glory_days.write((key.game_id, key.entity_id), (today, won_today + glory));
    crate::logic::race::emit('GloryDay', key, (today, won_today + glory));
    let line = Into::<u32, u128>::into(rules().daily_line) * crate::rules::RESOURCE_PRECISION;
    crate::glory::past_the_line(won_today, glory, line)
}

fn take_daily(home: ResourceKey, source: felt252, limit: u16, timestamp: u64) -> bool {
    let key = (home.game_id, home.entity_id, source, day(home.game_id, timestamp));
    let taken = crate::state::read().season.glory_caps.read(key);
    if taken >= limit {
        return false;
    }
    crate::state::write().season.glory_caps.write(key, taken + 1);
    true
}

pub fn day(game_id: u32, timestamp: u64) -> u64 {
    let game = crate::logic::game::game(game_id);
    crate::days::day_of(game, crate::clock::day_unit_seconds(game), core::cmp::min(timestamp, game.end_at - 1)).index
}
