use core::num::traits::Bounded;
use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
use crate::balance::map::{EDGE_STEPS, EMPTY_REALM_PLACES, REALM_PLACES};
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

#[derive(Copy, Drop)]
pub struct Find {
    pub discovery: crate::discovery::Discovery,
    pub count: u32,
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

pub fn share_of(center: Coord, tile: Coord) -> Option<u32> {
    let places = REALM_PLACES.span();
    let mut nearest = 0;
    let mut shortest: u128 = Bounded::MAX;
    let mut shared = false;
    for index in 0..places.len() {
        let distance = crate::geometry::distance(coord(center, *places.at(index).place), tile);
        if distance == shortest {
            shared = true;
        } else if distance < shortest {
            nearest = index;
            shortest = distance;
            shared = false;
        }
    }
    if shared {
        None
    } else {
        Some(nearest)
    }
}

pub fn assert_inside(game_id: u32, destination: Coord) {
    assert!(crate::geometry::distance(center(game_id), destination) <= EDGE_STEPS.into(), "edge of the map");
}

pub fn lay_out(game_id: u32) {
    let context = crate::commands::load_context(game_id, 0, starknet::get_block_timestamp());
    let biomes = crate::commands::biome_context(context);
    let center = center(game_id);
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
