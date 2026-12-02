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
    let spacing = crate::logic::settlement::spacing();
    (coord.y / spacing % 4).try_into().unwrap()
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
