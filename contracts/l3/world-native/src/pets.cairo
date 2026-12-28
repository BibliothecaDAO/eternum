use crate::troops::{Coord, TroopType};

pub const HERD_PET: u8 = 1;
pub const BAND_PET: u8 = 4;
pub const CAMP_PET: u8 = 7;
pub const RIFT_PET: u8 = 10;
pub const RUIN_PET: u8 = 13;
pub const HOLLOW_PET_RING: u8 = 3;
pub const TARRASQUE: u8 = 3;
pub const BANSHEE: u8 = 5;
pub const LICH: u8 = 6;
pub const GOLEM: u8 = 8;
pub const ETTIN: u8 = 9;
pub const MINOTAUR: u8 = 15;
pub const BASILISK: u8 = 16;
pub const PET_LAYERS: u8 = 3;
pub const PET_FAMILIES: u8 = 5;
const EVERY_MISS: u64 = 0x10;

const RANGE_8: u128 = 0x100;
const RANGE_24: u128 = 0x1000000;
const RANGE_40: u128 = 0x10000000000;
const RANGE_64: u128 = 0x10000000000000000;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct PetKey {
    pub game_id: u32,
    pub pet_id: u64,
}

#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct Pet {
    pub home_id: u64,
    pub kind: u8,
    pub looks: u64,
    pub born_at: u64,
    pub first_parent: u64,
    pub second_parent: u64,
    pub inner_col: u32,
    pub inner_row: u32,
    pub strength_bps: u16,
}

#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct PetsFreed {
    pub kinds: u64,
    pub misses: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Beast {
    pub kind: u8,
    pub boss: bool,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct PetFreed {
    pub structure_id: u64,
    pub explorer_id: u64,
    pub site_id: u64,
    pub pet_id: u64,
    pub kind: u8,
    pub looks: u64,
}

#[derive(Copy, Drop, Serde)]
pub struct PetNumbers {
    pub chance_bps: u16,
    pub new_chance_bps: u16,
    pub new_by_win: u8,
    pub kind_bps: u16,
    pub family_bps: u16,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct HousePet {
    pub structure_id: u64,
    pub pet_id: u64,
    pub pasture: Option<Coord>,
}

#[starknet::interface]
pub trait IPets<T> {
    fn house_pet(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: HousePet,
        context: crate::commands::ActionContext,
    );
    fn free_beast(
        ref self: T,
        site: crate::resources::ResourceKey,
        explorer_id: u64,
        home_id: u64,
        beast: Beast,
        context: crate::commands::ActionContext,
    );
}

pub fn pack_pet(pet: Pet) -> felt252 {
    let low: u128 = pet.home_id.into() + pet.looks.into() * RANGE_64;
    let place: u128 = pet.inner_col.into() + pet.inner_row.into() * RANGE_8;
    let rest: u128 = pet.kind.into() + place * RANGE_8 + pet.strength_bps.into() * RANGE_24;
    let high: u128 = pet.born_at.into() + rest * RANGE_40;
    u256 { low, high }.try_into().unwrap()
}

pub fn unpack_pet(packed: felt252, parents: u128) -> Pet {
    let packed: u256 = packed.into();
    let rest = packed.high / RANGE_40;
    Pet {
        home_id: (packed.low % RANGE_64).try_into().unwrap(),
        looks: (packed.low / RANGE_64).try_into().unwrap(),
        born_at: (packed.high % RANGE_40).try_into().unwrap(),
        kind: (rest % RANGE_8).try_into().unwrap(),
        inner_col: (rest / RANGE_8 % RANGE_8).try_into().unwrap(),
        inner_row: (rest / RANGE_8 / RANGE_8 % RANGE_8).try_into().unwrap(),
        strength_bps: (rest / RANGE_24).try_into().unwrap(),
        first_parent: (parents % RANGE_64).try_into().unwrap(),
        second_parent: (parents / RANGE_64).try_into().unwrap(),
    }
}

pub fn pack_parents(pet: Pet) -> u128 {
    pet.first_parent.into() + pet.second_parent.into() * RANGE_64
}

pub fn kind_bit(kind: u8) -> u64 {
    assert!(kind != 0 && kind <= BASILISK, "unknown pet kind");
    power(2, kind - 1)
}

pub fn has_kind(kinds: u64, kind: u8) -> bool {
    kinds / kind_bit(kind) % 2 == 1
}

pub fn count_kinds(kinds: u64) -> u16 {
    let mut count = 0;
    for kind in 1..=BASILISK {
        if has_kind(kinds, kind) {
            count += 1;
        }
    }
    count
}

pub fn count_families(kinds: u64) -> u16 {
    let mut count = 0;
    for family in 0..PET_FAMILIES {
        let first = family * PET_LAYERS + 1;
        if has_kind(kinds, first) && has_kind(kinds, first + 1) && has_kind(kinds, first + 2) {
            count += 1;
        }
    }
    count
}

pub fn misses_of(freed: PetsFreed, kind: u8) -> u8 {
    (freed.misses / power(EVERY_MISS, kind - 1) % EVERY_MISS).try_into().unwrap()
}

pub fn with_miss(freed: PetsFreed, kind: u8) -> PetsFreed {
    PetsFreed { misses: freed.misses + power(EVERY_MISS, kind - 1), ..freed }
}

pub fn with_kind(freed: PetsFreed, kind: u8) -> PetsFreed {
    let misses: u64 = misses_of(freed, kind).into();
    PetsFreed { kinds: freed.kinds | kind_bit(kind), misses: freed.misses - misses * power(EVERY_MISS, kind - 1) }
}

pub fn pack_freed(freed: PetsFreed) -> u128 {
    freed.kinds.into() + freed.misses.into() * RANGE_64
}

pub fn unpack_freed(packed: u128) -> PetsFreed {
    PetsFreed { kinds: (packed % RANGE_64).try_into().unwrap(), misses: (packed / RANGE_64).try_into().unwrap() }
}

pub fn surface_pet(family: u8, ring: u8) -> u8 {
    if ring == crate::expeditions::DARK {
        return if family == RIFT_PET {
            BANSHEE
        } else {
            family + 2
        };
    }
    if family == CAMP_PET && ring == 2 {
        return GOLEM;
    }
    if family == CAMP_PET && ring == 3 {
        return MINOTAUR;
    }
    if family == BAND_PET && ring == 3 {
        return LICH;
    }
    family
}

pub fn straggler_pet(troop: TroopType) -> u8 {
    match troop {
        TroopType::Knight => TARRASQUE,
        TroopType::Paladin => ETTIN,
        TroopType::Archer => BANSHEE,
    }
}

pub fn boss_pet(boss: crate::veil_boss::VeilBossKind) -> u8 {
    match boss {
        crate::veil_boss::VeilBossKind::Hydra => HERD_PET + 1,
        crate::veil_boss::VeilBossKind::Wyvern => RUIN_PET,
        crate::veil_boss::VeilBossKind::Ammit => RUIN_PET + 1,
        crate::veil_boss::VeilBossKind::Kappa => RIFT_PET + 1,
        crate::veil_boss::VeilBossKind::Kitsune => RIFT_PET + 2,
        crate::veil_boss::VeilBossKind::Basilisk => BASILISK,
    }
}

fn power(base: u64, times: u8) -> u64 {
    let mut result = 1;
    for _ in 0..times {
        result *= base;
    }
    result
}
