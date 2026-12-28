use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::structures::{FISH, FISH_CHANCES, FISH_STRENGTHS, PLACE_NUMBERS};
use crate::fishing::{
    FISH_SIZES, Fish, FishLine, LAKE_SIZES, PondFish, SPECIES_A_SIZE, fish_at, pack_fish, pack_line, size_group,
    species_of, unpack_line, with_fish, with_species,
};
use crate::resources::ResourceKey;
use crate::troops::Coord;

const WHOLE_BPS: u128 = 10000;

pub fn line(home: ResourceKey) -> FishLine {
    unpack_line(crate::state::read().buildings.fish_lines.read((home.game_id, home.entity_id)))
}

pub fn pond(home: ResourceKey, coord: Coord) -> u64 {
    crate::state::read().buildings.pond_fish.read((home.game_id, home.entity_id, coord.x, coord.y))
}

pub fn fill_bps(home: ResourceKey, coord: Coord) -> u16 {
    let held = pond(home, coord);
    let mut fill = 0;
    for room in 0..PLACE_NUMBERS.rooms {
        let fish = fish_at(held, room);
        if fish != 0 {
            fill += *FISH_STRENGTHS.span().at(size_group(species_of(fish)).into());
        }
    }
    fill
}

pub fn catch_fish(home: ResourceKey, coord: Coord, lake_tiles: u32, seed: u256, timestamp: u64) -> bool {
    let last = line(home);
    assert!(
        last.caught_at == 0 || timestamp >= last.caught_at + FISH.wait_seconds.into(), "the water is still settling",
    );
    let fish = pack_fish(draw(lake_tiles, seed));
    let held = pond(home, coord);
    let room = free_room(held);
    if let Some(room) = room {
        write_pond(home, coord, with_fish(held, room, fish));
    }
    let kinds = with_species(last.kinds, species_of(fish));
    write_line(home, FishLine { caught_at: timestamp, fish, waiting: room.is_none(), kinds });
    if kinds != last.kinds {
        let caught = crate::pets::count_kinds(kinds.into());
        crate::logic::achievements::record_best(home, crate::achievements::ANGLER, caught.into());
    }
    room.is_some()
}

pub fn keep_fish(home: ResourceKey, coord: Coord, room: u8) {
    let caught = line(home);
    assert!(caught.waiting, "no fish waits on the line");
    write_pond(home, coord, with_fish(pond(home, coord), room, caught.fish));
    write_line(home, FishLine { waiting: false, ..caught });
}

pub fn empty_pond(home: ResourceKey, coord: Coord) {
    if pond(home, coord) != 0 {
        write_pond(home, coord, 0);
    }
}

pub fn draw(lake_tiles: u32, seed: u256) -> Fish {
    let lake: u8 = core::cmp::min(lake_tiles, LAKE_SIZES.into()).try_into().unwrap();
    let kind = drawn(seed, 'fish kind', SPECIES_A_SIZE.into());
    Fish {
        species: size_drawn(lake, seed) * SPECIES_A_SIZE + kind + 1,
        size: drawn(seed, 'fish size', FISH_SIZES.into()),
        shimmer: crate::random::range(seed, 'fish shimmer', WHOLE_BPS) < FISH.shimmer_bps.into(),
    }
}

fn size_drawn(lake: u8, seed: u256) -> u8 {
    let mut rolled = crate::random::range(seed, 'fish group', WHOLE_BPS);
    for group in 0..LAKE_SIZES {
        let chance: u128 = (*FISH_CHANCES.span().at(((lake - 1) * LAKE_SIZES + group).into())).into();
        if rolled < chance {
            return group;
        }
        rolled -= chance;
    }
    panic!("the fish of a lake add up to its whole draw")
}

fn drawn(seed: u256, salt: u128, upper_bound: u128) -> u8 {
    crate::random::range(seed, salt, upper_bound).try_into().unwrap()
}

fn free_room(held: u64) -> Option<u8> {
    for room in 0..PLACE_NUMBERS.rooms {
        if fish_at(held, room) == 0 {
            return Some(room);
        }
    }
    None
}

fn write_pond(home: ResourceKey, coord: Coord, fish: u64) {
    crate::state::write().buildings.pond_fish.write((home.game_id, home.entity_id, coord.x, coord.y), fish);
    crate::logic::boons::emit('PondFish', crate::logic::buildings::building_key(home, coord), PondFish { fish });
}

fn write_line(home: ResourceKey, line: FishLine) {
    crate::state::write().buildings.fish_lines.write((home.game_id, home.entity_id), pack_line(line));
    crate::logic::boons::emit('FishLine', home, line);
}
