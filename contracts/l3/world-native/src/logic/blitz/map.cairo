use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
use crate::balance::map::{EDGE_STEPS, EMPTY_REALM_PLACES, HYPERSTRUCTURE_PLACES};
use crate::map::{BIOME_SCALE, BYTE_RANGE, TileKey};
use crate::troops::Coord;

#[derive(Copy, Drop)]
pub struct Place {
    pub east: i32,
    pub north_east: i32,
}

#[derive(Copy, Drop)]
pub struct RealmPlace {
    pub place: Place,
    pub army_direction: u8,
}

#[derive(Copy, Drop)]
pub struct HyperstructurePlace {
    pub place: Place,
    pub points_per_second: u128,
}

pub fn center(game_id: u32) -> Coord {
    crate::settlement_grid::map_center(crate::state::read().games.overrides.entry(game_id).map_center_offset.read())
}

pub fn coord(center: Coord, place: Place) -> Coord {
    let center_row: i128 = center.y.into();
    let row = center_row + place.north_east.into();
    let column = center.x.into() - (center_row + center_row % 2) / 2 + place.east.into();
    Coord { alt: center.alt, x: (column + (row + row % 2) / 2).try_into().unwrap(), y: row.try_into().unwrap() }
}

pub fn assert_inside(game_id: u32, destination: Coord) {
    assert!(crate::geometry::distance(center(game_id), destination) <= EDGE_STEPS.into(), "edge of the map");
}

pub fn lay_out(game_id: u32) {
    let context = crate::commands::load_context(game_id, 0, starknet::get_block_timestamp());
    let biomes = crate::commands::biome_context(context);
    let center = center(game_id);
    for site in HYPERSTRUCTURE_PLACES.span() {
        reserve(
            crate::geometry::tile_key(game_id, coord(center, *site.place)),
            crate::taxonomy::RESERVED_HYPERSTRUCTURE_OCCUPIER,
            biomes,
        );
    }
    for place in EMPTY_REALM_PLACES.span() {
        reserve(
            crate::geometry::tile_key(game_id, coord(center, *place)), crate::taxonomy::EMPTY_REALM_OCCUPIER, biomes,
        );
    }
}

fn reserve(key: TileKey, occupier: u8, biomes: crate::commands::BiomeContext) {
    if !revealed(key) {
        crate::logic::map::MapState::reveal(key, crate::logic::map::biome(key, biomes));
    }
    crate::logic::map::MapState::reserve(key, occupier);
}

fn revealed(key: TileKey) -> bool {
    match crate::logic::map::tile(key) {
        Some(tile) => tile.data / BIOME_SCALE % BYTE_RANGE != 0,
        None => false,
    }
}
