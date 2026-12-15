use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
use crate::balance::map::EDGE_STEPS;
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
