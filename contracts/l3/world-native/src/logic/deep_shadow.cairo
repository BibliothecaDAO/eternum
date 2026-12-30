use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::deep::{DeepShadow, DeepShadowKey};
use crate::expeditions::{ExpeditionSite, SiteClear};
use crate::logic::expedition_rules::deep_shadow_rules;
use crate::logic::expeditions;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::Coord;

pub fn key_at(game_id: u32, coord: Coord) -> DeepShadowKey {
    let spacing = crate::logic::settlement::spacing();
    DeepShadowKey {
        game_id,
        aspect: (coord.x / spacing + 1).try_into().unwrap(),
        day: crate::expeditions::region_day(coord, spacing),
    }
}

pub fn read(key: DeepShadowKey) -> DeepShadow {
    let (site_id, beaten, joining) = crate::state::read().deep.shadows.read((key.game_id, key.aspect, key.day));
    DeepShadow { site_id, beaten, joining }
}

pub fn open(key: DeepShadowKey, site_id: u64) {
    write(key, DeepShadow { site_id, ..read(key) });
}

pub fn assert_beaten(home: ResourceKey, day: u64) {
    assert!(read(key_of(home, day)).beaten, "the Deep Shadow still stands");
}

pub fn troops_at_dawn(key: DeepShadowKey) -> u128 {
    let size = crate::logic::deep_sites::size_at_dawn(key.game_id, key.day);
    let guards = site_guards(size) * deep_shadow_rules().guards_percent.into() / 100;
    if key.day == 0 {
        guards
    } else {
        guards + dead_share(read(DeepShadowKey { day: key.day - 1, ..key }).joining)
    }
}

pub fn site_guards(size: u8) -> u128 {
    let mut troops = 0;
    for ring in 0..size + 2 {
        let rules = crate::logic::deep_rules::ring_rules(size, ring);
        troops += rules.guard * rules.count.into();
    }
    troops
}

fn dead_share(troops: u128) -> u128 {
    troops * deep_shadow_rules().dead_percent.into() / 100
}

pub fn went_down(home: ResourceKey, day: u64, troops: u128) {
    let key = key_of(home, day);
    let shadow = read(key);
    write(key, DeepShadow { joining: shadow.joining + troops, ..shadow });
}

pub fn killed_in_fight(home: ResourceKey, day: u64, troops: u128) {
    leave(key_of(home, day), troops);
}

pub fn came_home(home: ResourceKey, day: u64, troops: u128) {
    if troops == 0 {
        return;
    }
    let key = key_of(home, day);
    let next = read(DeepShadowKey { day: day + 1, ..key });
    if next.site_id == 0 {
        leave(key, troops);
    } else if !next.beaten {
        let site = ResourceKey { game_id: home.game_id, entity_id: next.site_id };
        let troops = dead_share(troops);
        leave_standing(site, troops, crate::logic::boon_effects::foes_sent(home, day + 1, troops));
    }
}

fn leave(key: DeepShadowKey, troops: u128) {
    let shadow = read(key);
    write(key, DeepShadow { joining: shadow.joining - troops, ..shadow });
}

fn leave_standing(site: ResourceKey, troops: u128, sent: u128) {
    let standing = expeditions::site_troops(site);
    let left = core::cmp::max(standing - core::cmp::min(standing, sent), core::cmp::min(standing, RESOURCE_PRECISION));
    let row = expeditions::expedition_site(site).expect('missing Deep Shadow site');
    let taken = standing - left;
    let counted = if taken == sent {
        troops
    } else {
        taken
    };
    expeditions::recount_site(site, row.initial_guard_count - counted, left);
}

pub fn site_fell(key: ResourceKey, site: ExpeditionSite, by: SiteClear, tick: u64) {
    let coord = Coord { alt: site.alt, x: site.col, y: site.row };
    if expeditions::depth_at(key.game_id, coord) != crate::expeditions::HOLLOW {
        return;
    }
    let shadow_key = key_at(key.game_id, coord);
    let shadow = read(shadow_key);
    if site.category == crate::taxonomy::DEEP_SHADOW_CATEGORY {
        fall(shadow_key, shadow);
    } else if !shadow.beaten {
        let standing = ResourceKey { game_id: key.game_id, entity_id: shadow.site_id };
        if weaken(standing, straggler_share(site.initial_guard_count), tick) == 0 {
            expeditions::close_site(standing, SiteClear { reward: None, ..by });
            fall(shadow_key, shadow);
        }
    }
}

fn fall(key: DeepShadowKey, shadow: DeepShadow) {
    write(key, DeepShadow { beaten: true, ..shadow });
}

fn straggler_share(troops: u128) -> u128 {
    troops / RESOURCE_PRECISION * deep_shadow_rules().straggler_percent.into() / 100 * RESOURCE_PRECISION
}

fn weaken(site: ResourceKey, troops: u128, tick: u64) -> u128 {
    let standing = crate::logic::boss_powers::settle_guard(expeditions::site_slot(site), tick).troops.count;
    let left = standing - core::cmp::min(standing, troops);
    expeditions::write_site_troops(site, left);
    left
}

fn key_of(home: ResourceKey, day: u64) -> DeepShadowKey {
    DeepShadowKey { game_id: home.game_id, aspect: crate::logic::aspects::home_aspect(home), day }
}

fn write(key: DeepShadowKey, shadow: DeepShadow) {
    crate::state::write()
        .deep
        .shadows
        .write((key.game_id, key.aspect, key.day), (shadow.site_id, shadow.beaten, shadow.joining));
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    shadow.serialize(ref values);
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'DeepShadow', keys: keys.span(), values: values.span() },
        ),
    );
}
