use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::spires::{ExpeditionSpire, ExpeditionSpireKey};
use crate::troops::Coord;

pub fn discover_on_reveal(key: ExpeditionSpireKey, coord: Coord, lore: u16, seed: u256) -> bool {
    if lore < crate::research::LORE_SPIRES.into() {
        return false;
    }
    discover(key, coord, seed)
}

pub fn read(key: ExpeditionSpireKey) -> Option<ExpeditionSpire> {
    crate::state::read()
        .map_rules
        .expedition_spires
        .read((key.game_id, key.structure_id, key.epoch, key.depth))
        .map(
            |row| {
                let (reveals, location) = row;
                ExpeditionSpire {
                    reveals, location: location.map(|point| {
                        let (x, y) = point;
                        Coord { alt: false, x, y }
                    }),
                }
            },
        )
}

pub fn discover(key: ExpeditionSpireKey, coord: Coord, seed: u256) -> bool {
    assert!(key.depth == 0 && !coord.alt, "spires require an upper layer");
    let previous = read(key).unwrap_or(ExpeditionSpire { reveals: 0, location: None });
    if previous.location.is_some() {
        return false;
    }
    let next = crate::spires::discover(previous, coord, seed);
    write(key, next);
    next.location.is_some()
}

pub fn raise(game_id: u32, coord: Coord, home: u64, context: crate::commands::BiomeContext) {
    let key = crate::geometry::tile_key(game_id, coord);
    if crate::logic::map::occupancy(key).is_some() {
        return;
    }
    if crate::logic::map::tile(key).is_none() {
        crate::logic::map::MapState::reveal(key, crate::logic::map::biome(key, context));
    }
    crate::logic::map::MapState::occupy(
        key, crate::entity_ids::allocate_home(game_id, home), crate::taxonomy::SPIRE_OCCUPIER, false,
    );
}

pub fn place(key: ExpeditionSpireKey, coord: Coord) {
    if read(key).is_none() {
        write(key, ExpeditionSpire { reveals: 0, location: Some(coord) });
    }
}

fn write(key: ExpeditionSpireKey, next: ExpeditionSpire) {
    crate::state::write()
        .map_rules
        .expedition_spires
        .write(
            (key.game_id, key.structure_id, key.epoch, key.depth),
            Some((next.reveals, next.location.map(|point| (point.x, point.y)))),
        );
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    next.serialize(ref values);
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'ExpeditionSpire', keys: keys.span(), values: values.span() },
        ),
    );
}

pub fn descent_origin(key: ExpeditionSpireKey, army: Coord, target_depth: u8) -> Coord {
    assert!(key.depth < 3 && target_depth == key.depth + 1, "spire leads one layer down");
    let spire = if key.depth == crate::expeditions::HOLLOW {
        crate::expeditions::region_center(army, crate::logic::settlement::spacing())
    } else {
        read(key).and_then(|row| row.location).expect('spire has not been found')
    };
    assert!(army == spire || crate::geometry::adjacent(army, spire), "army must be at its realm's spire");
    spire
}

pub fn land(
    game_id: u32, home: u64, aspect: u8, above: Coord, depth: u8, day: u64, context: crate::commands::ExecutionContext,
) -> Coord {
    let biome = crate::commands::biome_context(context);
    let spacing = crate::logic::settlement::spacing();
    let below = if depth == crate::expeditions::VEIL {
        Coord { y: above.y + spacing, ..above }
    } else {
        crate::expeditions::hollow(spacing, aspect, day)
    };
    let corner = crate::logic::expeditions::landing_corner(above, below);
    let center = crate::expeditions::region_center(below, spacing);
    if depth == crate::expeditions::VEIL {
        place(ExpeditionSpireKey { game_id, structure_id: home, epoch: day, depth }, corner);
        raise(game_id, corner, home, biome);
    }
    crate::discovery::ILayerGuardiansDispatcherTrait::raise_guardian(
        crate::discovery::ILayerGuardiansLibraryDispatcher {
            class_hash: crate::logic::release::class_of(game_id, crate::slots::CONSTRUCTION),
        },
        crate::resources::ResourceKey { game_id, entity_id: home },
        center,
        crate::commands::action_context(context),
    );
    nearest_free_arrival(game_id, corner)
}

fn nearest_free_arrival(game_id: u32, corner: Coord) -> Coord {
    if is_free_landing(game_id, corner, corner) {
        return corner;
    }
    for radius in 1..2 * crate::expeditions::RING_COUNT * crate::logic::expedition_rules::ring_width() + 1 {
        for direction in 0_u8..6 {
            for step in 0..radius {
                let Some(point) = crate::geometry::checked_neighbor_at_distance(corner, direction, radius)
                    .and_then(
                        |side| crate::geometry::checked_neighbor_at_distance(side, (direction + 2) % 6, step),
                    ) else {
                    continue;
                };
                if is_free_landing(game_id, corner, point) {
                    return point;
                }
            }
        }
    }
    panic!("destination layer is full")
}

fn is_free_landing(game_id: u32, corner: Coord, point: Coord) -> bool {
    crate::expeditions::inside_region(corner, point, crate::logic::settlement::spacing())
        && !crate::logic::expedition_rules::is_dark(point)
        && crate::logic::map::occupancy(crate::geometry::tile_key(game_id, point)).is_none()
}
