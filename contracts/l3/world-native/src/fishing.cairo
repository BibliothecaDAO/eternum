use crate::troops::Coord;

pub const LAKE_SIZES: u8 = 3;
pub const SPECIES_A_SIZE: u8 = 4;
pub const FISH_SIZES: u8 = 64;

const RANGE_4: u16 = 0x10;
const RANGE_10: u16 = 0x400;
const RANGE_16: u64 = 0x10000;
const LINE_FISH: u128 = 0x10000000000;
const LINE_WAITING: u128 = 0x100000000000000;
const LINE_KINDS: u128 = 0x200000000000000;

#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct Fish {
    pub species: u8,
    pub size: u8,
    pub shimmer: bool,
}

#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct PondFish {
    pub fish: u64,
}

#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct FishLine {
    pub caught_at: u64,
    pub fish: u16,
    pub waiting: bool,
    pub kinds: u16,
}

#[derive(Copy, Drop, Serde)]
pub struct FishNumbers {
    pub wait_seconds: u8,
    pub shimmer_bps: u16,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct CatchFish {
    pub structure_id: u64,
    pub pond: Coord,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct KeepFish {
    pub structure_id: u64,
    pub pond: Coord,
    pub room: u8,
}

#[starknet::interface]
pub trait IFishing<T> {
    fn catch_fish(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: CatchFish,
        context: crate::commands::ActionContext,
    );
    fn keep_fish(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: KeepFish,
        context: crate::commands::ActionContext,
    );
}

pub fn pack_fish(fish: Fish) -> u16 {
    let shimmer = if fish.shimmer {
        RANGE_10
    } else {
        0
    };
    fish.species.into() + fish.size.into() * RANGE_4 + shimmer
}

pub fn species_of(fish: u16) -> u8 {
    (fish % RANGE_4).try_into().unwrap()
}

pub fn with_species(kinds: u16, species: u8) -> u16 {
    if crate::pets::has_kind(kinds.into(), species) {
        kinds
    } else {
        kinds + crate::pets::kind_bit(species).try_into().unwrap()
    }
}

pub fn size_group(species: u8) -> u8 {
    (species - 1) / SPECIES_A_SIZE
}

pub fn fish_at(pond: u64, room: u8) -> u16 {
    (pond / room_base(room) % RANGE_16).try_into().unwrap()
}

pub fn with_fish(pond: u64, room: u8, fish: u16) -> u64 {
    let base = room_base(room);
    pond - fish_at(pond, room).into() * base + fish.into() * base
}

pub fn pack_line(line: FishLine) -> u128 {
    let waiting = if line.waiting {
        LINE_WAITING
    } else {
        0
    };
    line.caught_at.into() + line.fish.into() * LINE_FISH + waiting + line.kinds.into() * LINE_KINDS
}

pub fn unpack_line(packed: u128) -> FishLine {
    let before_kinds = packed % LINE_KINDS;
    FishLine {
        caught_at: (packed % LINE_FISH).try_into().unwrap(),
        fish: (before_kinds % LINE_WAITING / LINE_FISH).try_into().unwrap(),
        waiting: before_kinds >= LINE_WAITING,
        kinds: (packed / LINE_KINDS).try_into().unwrap(),
    }
}

fn room_base(room: u8) -> u64 {
    match room {
        0 => 1,
        1 => 0x10000,
        2 => 0x100000000,
        3 => 0x1000000000000,
        _ => panic!("a pond has no such room"),
    }
}
