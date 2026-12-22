use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess};
use crate::commands::ExecutionContext;
use crate::expeditions::{ExpeditionDiscoveryKey, ExpeditionSite};
use crate::logic::expedition_rules::veil_boss_rules;
use crate::resources::ResourceKey;
use crate::troops::Coord;
use crate::veil_boss::{VeilBoss, VeilBossKind};

pub fn read(key: ExpeditionDiscoveryKey) -> Option<VeilBoss> {
    let (site_id, beaten, points, troops_counted) = stored(key);
    if site_id == 0 {
        return None;
    }
    let kind = kind_in(key.game_id, crate::entity_ids::namespace(key.structure_id), key.epoch);
    Some(VeilBoss { kind, points, troops_counted, site_id, beaten })
}

pub fn outpost(key: ExpeditionDiscoveryKey) -> Option<u64> {
    let (site_id, beaten, _, _) = stored(key);
    if beaten {
        Some(site_id)
    } else {
        None
    }
}

fn stored(key: ExpeditionDiscoveryKey) -> (u64, bool, u8, u128) {
    crate::state::read().map_rules.veil_bosses.read((key.game_id, key.structure_id, key.epoch))
}

pub fn kind_at(game_id: u32, coord: Coord) -> VeilBossKind {
    let spacing = crate::logic::settlement::spacing();
    kind_in(game_id, coord.x / spacing + 1, crate::expeditions::region_day(coord, spacing))
}

fn kind_in(game_id: u32, region_id: u32, day: u64) -> VeilBossKind {
    crate::veil_boss::kind_of_day(crate::state::read().games.games.entry(game_id).seed.read(), region_id, day)
}

pub fn troops_of(points: u8) -> u128 {
    points.into() * veil_boss_rules().troops_per_point.into()
}

pub fn open(key: ExpeditionDiscoveryKey, site_id: u64) {
    let kind = kind_in(key.game_id, crate::entity_ids::namespace(key.structure_id), key.epoch);
    let boss = VeilBoss { kind, points: veil_boss_rules().points_base, troops_counted: 0, site_id, beaten: false };
    write(key, boss);
    crate::logic::boss_powers::fill_boss_shield(ResourceKey { game_id: key.game_id, entity_id: site_id }, boss);
}

pub fn guard_beaten(home: ResourceKey, site: ExpeditionSite, coord: Coord, context: ExecutionContext) {
    let day = crate::expeditions::region_day(coord, crate::logic::settlement::spacing());
    let key = ExpeditionDiscoveryKey { game_id: home.game_id, structure_id: home.entity_id, epoch: day };
    let boss = read(key).expect('missing Veil boss');
    if site.category == crate::taxonomy::VEIL_BOSS_CATEGORY {
        beat(key, boss, context);
    } else {
        strengthen(key, boss, counted_troops(site.initial_guard_count, coord));
    }
}

fn counted_troops(troops: u128, coord: Coord) -> u128 {
    if crate::logic::expeditions::ring_at(coord) == 1 {
        troops * veil_boss_rules().first_ring_percent.into() / 100
    } else {
        troops
    }
}

fn beat(key: ExpeditionDiscoveryKey, boss: VeilBoss, context: ExecutionContext) {
    write(key, VeilBoss { beaten: true, ..boss });
    let home = ResourceKey { game_id: key.game_id, entity_id: key.structure_id };
    crate::logic::boss_powers::fill_home_shields(home, key.epoch, boss, context);
    crate::logic::fragments::add(key.game_id, crate::logic::structures::owner(home), boss.points.into());
    crate::logic::achievements::record(home, crate::achievements::SLAYER, 1);
    if boss.points == veil_boss_rules().points_limit {
        crate::logic::achievements::record(home, crate::achievements::CONQUEROR, 1);
    }
}

fn strengthen(key: ExpeditionDiscoveryKey, boss: VeilBoss, troops: u128) {
    let site = ResourceKey { game_id: key.game_id, entity_id: boss.site_id };
    let standing = crate::logic::expeditions::expedition_site(site).expect('missing Veil boss site');
    if standing.clear.is_some() {
        return;
    }
    let stronger = crate::veil_boss::count_beaten(boss, troops, veil_boss_rules());
    if stronger == boss {
        return;
    }
    write(key, stronger);
    if stronger.points != boss.points {
        let troops = troops_of(stronger.points - boss.points) * crate::rules::RESOURCE_PRECISION;
        let home = ResourceKey { game_id: key.game_id, entity_id: key.structure_id };
        crate::logic::expeditions::recount_site(
            site,
            standing.initial_guard_count + troops,
            crate::logic::expeditions::site_troops(site)
                + crate::logic::boon_effects::foes_sent(home, key.epoch, troops),
        );
        crate::logic::boss_powers::fill_boss_shield(site, stronger);
    }
}

fn write(key: ExpeditionDiscoveryKey, boss: VeilBoss) {
    crate::state::write()
        .map_rules
        .veil_bosses
        .write(
            (key.game_id, key.structure_id, key.epoch), (boss.site_id, boss.beaten, boss.points, boss.troops_counted),
        );
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    boss.serialize(ref values);
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'VeilBoss', keys: keys.span(), values: values.span() },
        ),
    );
}
