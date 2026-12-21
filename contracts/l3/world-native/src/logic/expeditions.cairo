use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::expeditions::*;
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

pub fn clear_site(key: crate::resources::ResourceKey, result: SiteClear) {
    let mut site = expedition_site(key).expect('missing expedition site');
    assert!(site.clear.is_none(), "site already cleared");
    site.clear = Some(result);
    write_site(key, site);
    crate::logic::map::MapState::clear_expedition_site(key);
    crate::logic::guards::GuardState::reset(key);
    crate::logic::structures::StructureState::remove(key);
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

#[cfg(feature: "blitz")]
pub fn is_dark(_coord: Coord) -> bool {
    false
}

#[cfg(not(feature: "blitz"))]
pub fn is_dark(coord: Coord) -> bool {
    crate::expeditions::is_dark(coord, crate::logic::settlement::spacing(), ring_width())
}

#[cfg(feature: "blitz")]
pub fn ring_width() -> u32 {
    panic!("Blitz has no rings")
}

#[cfg(not(feature: "blitz"))]
pub fn ring_width() -> u32 {
    crate::balance::expeditions::RING_WIDTH
}

#[cfg(feature: "blitz")]
pub fn ring_guard(_layer: u8, _ring: u8) -> RingGuard {
    panic!("Blitz has no rings")
}

#[cfg(not(feature: "blitz"))]
pub fn ring_guard(layer: u8, ring: u8) -> RingGuard {
    assert!(layer < 3 && ring >= 1 && ring <= DARK, "no guard on this ring");
    *crate::balance::expeditions::RING_GUARDS.span().at((layer * DARK + ring - 1).into())
}

pub fn ring_at(coord: Coord) -> u8 {
    crate::expeditions::ring(coord, crate::logic::settlement::spacing(), ring_width())
}

pub fn holds_spire(coord: Coord) -> bool {
    crate::expeditions::layer(coord, crate::logic::settlement::spacing()) == 0 && ring_at(coord) == 3
}

pub fn landing_corner(spire: Coord, below: Coord) -> Coord {
    crate::expeditions::landing_corner(spire, below, crate::logic::settlement::spacing(), ring_width())
}

pub fn site_guard(
    game_id: u32,
    coord: Coord,
    category: u8,
    band: bool,
    seed: u256,
    rules: crate::rules::SliceRules,
    timestamp: u64,
) -> crate::troops::Troops {
    let ring = ring_at(coord);
    let opened = if ring == DARK {
        dark(dark_key(game_id, coord)).opened
    } else {
        0
    };
    let count = guard_count(ring_guard(depth_at(game_id, coord), ring), opened, seed);
    let troop = if band || category == crate::taxonomy::RIFT_CATEGORY {
        crate::troops::TroopType::Archer
    } else {
        crate::troops::TroopType::Knight
    };
    crate::troops::discovered_guard(troop, crate::troops::TroopTier::T1, count, rules, timestamp)
}

pub fn is_band(key: crate::resources::ResourceKey) -> bool {
    let site = expedition_site(key).expect('missing expedition site');
    let guard = crate::logic::guards::guard(
        crate::guards::GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot: 0 },
    );
    site.category == crate::taxonomy::BEASTS_CATEGORY && guard.troops.category == crate::troops::TroopType::Archer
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

#[cfg(feature: "blitz")]
pub fn depth_rules(depth: u8) -> DepthRules {
    panic!("Blitz has no depth rules")
}

#[cfg(not(feature: "blitz"))]
pub fn depth_rules(depth: u8) -> DepthRules {
    *crate::balance::expeditions::DEPTH_RULES.span().at(depth.into())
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
