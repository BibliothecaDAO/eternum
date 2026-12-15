use snforge_std::interact_with_state;
use starknet::storage::StorageMapWriteAccess;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;

const SITE: u64 = 777;

fn rules() -> crate::glory::GloryRules {
    crate::balance::glory::GLORY_RULES
}

fn glory(amount: u32) -> u128 {
    amount.into() * RESOURCE_PRECISION
}

fn realm() -> (super::Deployment, ResourceKey) {
    let d = super::registrar::setup();
    let (_, home, _) = super::registrar::expedition_home(d);
    (d, home)
}

fn day(d: super::Deployment, home: ResourceKey, index: u64) -> u64 {
    super::registrar::day_start(d, home.game_id, index)
}

fn won(d: super::Deployment, home: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::race::member(home).glory)
}

fn credit(d: super::Deployment, home: ResourceKey, amount: u32, timestamp: u64) {
    interact_with_state(d.games, || crate::logic::glory::credit(home, glory(amount), 0, timestamp));
}

fn clear_ruin(d: super::Deployment, home: ResourceKey, cache: u128, timestamp: u64) {
    interact_with_state(d.games, || crate::logic::glory::win(home, crate::glory::GloryWin::Ruin(cache), timestamp));
}

fn beat_band(d: super::Deployment, home: ResourceKey, depth: u8, timestamp: u64) {
    interact_with_state(d.games, || crate::logic::glory::win(home, crate::glory::GloryWin::Band(depth), timestamp));
}

fn take(d: super::Deployment, home: ResourceKey, held_by: u8, timestamp: u64) {
    interact_with_state(
        d.games, || crate::logic::glory::win(home, crate::glory::GloryWin::Site((SITE, held_by)), timestamp),
    );
}

fn held_since(d: super::Deployment, home: ResourceKey, timestamp: u64) {
    interact_with_state(d.games, || crate::state::write().season.site_held_at.write((home.game_id, SITE), timestamp));
}

fn aspects(d: super::Deployment, home: ResourceKey) -> (u8, u8) {
    let own = interact_with_state(d.games, || crate::logic::aspects::home_aspect(home));
    (own, own % 4 + 1)
}

#[test]
fn past_the_daily_line_a_realm_wins_half_until_the_next_day() {
    let (d, home) = realm();
    let line = rules().daily_line;
    let (today, tomorrow) = (day(d, home, 1), day(d, home, 2));
    credit(d, home, line - 100, today);
    credit(d, home, 300, today + 1);
    assert_eq!(won(d, home), glory(line + 100));
    credit(d, home, 300, tomorrow);
    assert_eq!(won(d, home), glory(line + 400));
}

#[test]
fn ruin_caches_pay_their_glory_up_to_the_day_cap() {
    let (d, home) = realm();
    let (today, tomorrow) = (day(d, home, 1), day(d, home, 2));
    let cap: u32 = rules().ruins_a_day.into();
    for _ in 0..cap {
        clear_ruin(d, home, 12, today);
    }
    assert_eq!(won(d, home), glory(12 * cap));
    clear_ruin(d, home, 12, today);
    assert_eq!(won(d, home), glory(12 * cap));
    clear_ruin(d, home, 12, tomorrow);
    assert_eq!(won(d, home), glory(12 * cap + 12));
}

#[test]
fn strong_beast_bands_pay_by_depth_up_to_the_day_cap() {
    let (d, home) = realm();
    let (today, tomorrow) = (day(d, home, 1), day(d, home, 2));
    let rules = rules();
    beat_band(d, home, 0, today);
    assert_eq!(won(d, home), 0);
    beat_band(d, home, 1, today);
    beat_band(d, home, 2, today);
    assert_eq!(won(d, home), glory(rules.veil_band + rules.hollow_band));
    let cap: u32 = rules.bands_a_day.into();
    for _ in 2..cap {
        beat_band(d, home, 1, today);
    }
    let capped = won(d, home);
    assert_eq!(capped, glory(rules.hollow_band + rules.veil_band * (cap - 1)));
    beat_band(d, home, 2, today);
    assert_eq!(won(d, home), capped);
    beat_band(d, home, 2, tomorrow);
    assert_eq!(won(d, home), capped + glory(rules.hollow_band));
}

#[test]
fn taking_a_site_a_rival_aspect_held_long_enough_pays_once_a_day() {
    let (d, home) = realm();
    let (_, rival) = aspects(d, home);
    let rules = rules();
    let (today, tomorrow) = (day(d, home, 1), day(d, home, 2));
    held_since(d, home, today);
    take(d, home, rival, today + rules.site_held_seconds);
    assert_eq!(won(d, home), glory(rules.site_take));
    held_since(d, home, today);
    take(d, home, rival, today + 2 * rules.site_held_seconds);
    assert_eq!(won(d, home), glory(rules.site_take));
    held_since(d, home, tomorrow);
    take(d, home, rival, tomorrow + rules.site_held_seconds);
    assert_eq!(won(d, home), glory(2 * rules.site_take));
}

#[test]
fn taking_a_site_held_briefly_by_own_aspect_or_by_beasts_pays_nothing() {
    let (d, home) = realm();
    let (own, rival) = aspects(d, home);
    let rules = rules();
    let today = day(d, home, 1);
    held_since(d, home, today);
    take(d, home, rival, today + rules.site_held_seconds - 1);
    take(d, home, own, today + 3 * rules.site_held_seconds);
    take(d, home, 0, today + 4 * rules.site_held_seconds);
    assert_eq!(won(d, home), 0);
}

#[test]
fn a_world_bane_day_done_pays_its_glory() {
    let (d, home) = realm();
    let today = day(d, home, 1);
    interact_with_state(d.games, || crate::logic::glory::bane_day_done(home, today));
    assert_eq!(won(d, home), glory(rules().bane_day));
}
