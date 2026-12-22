use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::expeditions::*;
use crate::logic::expedition_rules::{depth_rules, ring_rules, ring_width};
use crate::troops::Coord;

pub fn expedition_site(key: crate::resources::ResourceKey) -> Option<ExpeditionSite> {
    crate::state::read().structures.expedition_sites.read((key.game_id, key.entity_id))
}

pub fn create_site(key: crate::resources::ResourceKey, guards: Span<crate::troops::Troops>) {
    let coord = crate::structures::structure_coord(key);
    let category = crate::logic::structures::record(key).base.category;
    assert!(crate::expeditions::is_site_category(category), "not a guarded site");
    assert!(expedition_site(key).is_none(), "site already initialized");
    let mut initial_guard_count = 0;
    for guard in guards {
        initial_guard_count += *guard.count;
    }
    assert!(initial_guard_count != 0, "empty site guard");
    write_site(
        key, ExpeditionSite { category, initial_guard_count, alt: coord.alt, col: coord.x, row: coord.y, clear: None },
    );
}

pub fn clear_site(key: crate::resources::ResourceKey, result: SiteClear, tick: u64) {
    let site = close_site(key, result);
    if crate::rules::DEEP_IN_PLAY {
        crate::logic::deep_shadow::site_fell(key, site, result, tick);
    }
}

pub fn close_site(key: crate::resources::ResourceKey, result: SiteClear) -> ExpeditionSite {
    let mut site = expedition_site(key).expect('missing expedition site');
    assert!(site.clear.is_none(), "site already cleared");
    site.clear = Some(result);
    write_site(key, site);
    crate::logic::map::MapState::clear_expedition_site(key);
    crate::logic::structures::StructureState::remove(key);
    site
}

pub fn reinforce_site(key: crate::resources::ResourceKey, troops: u128) {
    let site = expedition_site(key).expect('missing expedition site');
    recount_site(key, site, site_troops(key) + troops * crate::rules::RESOURCE_PRECISION);
}

pub fn recount_site(key: crate::resources::ResourceKey, site: ExpeditionSite, troops: u128) {
    let initial_guard_count = site.initial_guard_count + troops - site_troops(key);
    write_site(key, ExpeditionSite { initial_guard_count, ..site });
    write_site_troops(key, troops);
}

pub fn site_troops(key: crate::resources::ResourceKey) -> u128 {
    crate::logic::guards::guard(site_slot(key)).troops.count
}

pub fn write_site_troops(key: crate::resources::ResourceKey, troops: u128) {
    let mut guard = crate::logic::guards::guard(site_slot(key));
    guard.troops.count = troops;
    crate::logic::guards::GuardState::save(site_slot(key), guard);
}

pub fn site_slot(key: crate::resources::ResourceKey) -> crate::guards::GuardKey {
    crate::guards::GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot: 0 }
}

fn write_site(key: crate::resources::ResourceKey, site: ExpeditionSite) {
    crate::state::write().structures.expedition_sites.write((key.game_id, key.entity_id), Some(site));
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    site.serialize(ref values);
    crate::logic::structures::StructureState::emit(
        crate::logic::structures::StructureState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'ExpeditionSite', keys: keys.span(), values: values.span() },
        ),
    );
}

pub fn depth_rules_at(game_id: u32, coord: Coord) -> DepthRules {
    depth_rules(depth_at(game_id, coord))
}

pub fn depth_at(game_id: u32, coord: Coord) -> u8 {
    crate::expeditions::layer(coord, crate::logic::settlement::spacing())
}

pub fn ring_at(coord: Coord) -> u8 {
    crate::expeditions::ring(coord, crate::logic::settlement::spacing(), ring_width())
}

pub fn ring_rules_at(game_id: u32, coord: Coord) -> RingRules {
    ring_rules(depth_at(game_id, coord), ring_at(coord))
}

pub fn holds_spire(coord: Coord) -> bool {
    crate::expeditions::layer(coord, crate::logic::settlement::spacing()) == 0 && ring_at(coord) == 3
}

pub fn ambushes(coord: Coord, troop: crate::troops::TroopType) -> bool {
    let ring = ring_at(coord);
    ring == DARK || (ring == 3 && troop == crate::troops::TroopType::Archer)
}

pub fn landing_corner(spire: Coord, below: Coord) -> Coord {
    crate::expeditions::landing_corner(spire, below, crate::logic::settlement::spacing(), ring_width())
}

pub fn site_guard(
    game_id: u32, coord: Coord, category: u8, band: bool, seed: u256, rules: crate::rules::SliceRules, timestamp: u64,
) -> crate::troops::Troops {
    if category == crate::taxonomy::DEEP_SHADOW_CATEGORY {
        let shadow = crate::logic::deep_shadow::key_at(game_id, coord);
        return crate::troops::Troops {
            count: crate::logic::deep_shadow::troops_at_dawn(shadow),
            ..crate::troops::discovered_guard(
                crate::troops::TroopType::Knight, crate::troops::TroopTier::T1, 0, rules, timestamp,
            ),
        };
    }
    let count = if category == crate::taxonomy::VEIL_BOSS_CATEGORY {
        crate::logic::veil_boss::troops_of(crate::logic::expedition_rules::veil_boss_rules().points_base)
    } else {
        found_guard_count(game_id, coord, seed)
    };
    let depth = depth_at(game_id, coord);
    let troop = if depth == VEIL {
        crate::veil_boss::troop_of(crate::logic::veil_boss::kind_at(game_id, coord))
    } else if depth == HOLLOW {
        straggler(ring_at(coord), seed)
    } else if band || category == crate::taxonomy::RIFT_CATEGORY {
        crate::troops::TroopType::Archer
    } else {
        crate::troops::TroopType::Knight
    };
    crate::troops::discovered_guard(troop, crate::troops::TroopTier::T1, count, rules, timestamp)
}

fn found_guard_count(game_id: u32, coord: Coord, seed: u256) -> u128 {
    let opened = if ring_at(coord) == DARK {
        dark(dark_key(game_id, coord)).opened
    } else {
        0
    };
    guard_count(ring_rules_at(game_id, coord), opened, seed)
}

pub fn is_band(key: crate::resources::ResourceKey) -> bool {
    let site = expedition_site(key).expect('missing expedition site');
    let guard = crate::logic::guards::guard(
        crate::guards::GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot: 0 },
    );
    site.category == crate::taxonomy::BEASTS_CATEGORY
        && guard.troops.category == crate::troops::TroopType::Archer
        && crate::expeditions::layer(
            Coord { alt: site.alt, x: site.col, y: site.row }, crate::logic::settlement::spacing(),
        ) == 0
}

pub fn dark_key(game_id: u32, coord: Coord) -> crate::map::TileKey {
    crate::geometry::tile_key(game_id, crate::expeditions::region_center(coord, crate::logic::settlement::spacing()))
}

pub fn dark(key: crate::map::TileKey) -> ExpeditionDark {
    ExpeditionDark { opened: crate::state::read().map_rules.dark_opened.read((key.game_id, key.col, key.row)) }
}

pub fn open_dark(key: crate::map::TileKey) {
    let next = ExpeditionDark { opened: dark(key).opened + 1 };
    crate::state::write().map_rules.dark_opened.write((key.game_id, key.col, key.row), next.opened);
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    next.serialize(ref values);
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'ExpeditionDark', keys: keys.span(), values: values.span() },
        ),
    );
}


pub fn discovery(key: ExpeditionDiscoveryKey) -> Option<ExpeditionDiscovery> {
    crate::state::read()
        .map_rules
        .ruin_cleared
        .read(ruin_key(key))
        .map(|ruin_cleared| ExpeditionDiscovery { ruin_cleared })
}

fn ruin_key(key: ExpeditionDiscoveryKey) -> (u32, u64, u64) {
    (key.game_id, crate::entity_ids::namespace(key.structure_id).into(), key.epoch)
}

pub fn record_realm_reveal(key: ExpeditionDiscoveryKey) {
    let state = crate::state::write();
    if state.map_rules.ruin_cleared.read(ruin_key(key)).is_some() {
        return;
    }
    state.map_rules.ruin_cleared.write(ruin_key(key), Some(false));
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'ExpeditionDiscovery', keys: keys.span(), values: array![0].span(),
            },
        ),
    );
}
