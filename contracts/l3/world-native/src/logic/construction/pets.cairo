use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::structures::{PETS, PET_STRENGTHS, PLACE_NUMBERS};
use crate::pets::{
    BAND_PET, Beast, CAMP_PET, HERD_PET, HOLLOW_PET_RING, Pet, PetFreed, PetKey, PetsFreed, RIFT_PET, boss_pet,
    count_families, count_kinds, has_kind, misses_of, pack_freed, pack_parents, pack_pet, straggler_pet, surface_pet,
    unpack_freed, unpack_pet, with_kind, with_miss,
};
use crate::resources::ResourceKey;
use crate::troops::{Coord, TroopType};

const WHOLE_BPS: u128 = 10000;
const EVERY_LOOK: u128 = 0x10000000000000000;

pub fn pet(key: PetKey) -> Option<Pet> {
    let storage = crate::state::read().buildings;
    let packed = storage.pets.read((key.game_id, key.pet_id));
    if packed == 0 {
        None
    } else {
        Some(unpack_pet(packed, storage.pet_parents.read((key.game_id, key.pet_id))))
    }
}

pub fn freed(home: ResourceKey) -> PetsFreed {
    unpack_freed(crate::state::read().buildings.pets_freed.read((home.game_id, home.entity_id)))
}

pub fn collection_bps(home: ResourceKey) -> u16 {
    let kinds = freed(home).kinds;
    count_kinds(kinds) * PETS.kind_bps + count_families(kinds) * PETS.family_bps
}

pub fn fill_bps(home: ResourceKey, coord: Coord) -> u16 {
    crate::state::read().buildings.pasture_fill.read(pasture_key(home, coord))
}

pub fn kind_strength(kind: u8) -> u16 {
    *PET_STRENGTHS.span().at((kind - 1).into())
}

pub fn free_beast(
    site: ResourceKey, explorer_id: u64, home: ResourceKey, beast: Beast, seed: u256, timestamp: u64,
) -> bool {
    let known = freed(home);
    let is_new = !has_kind(known.kinds, beast.kind);
    if !follows_home(known, beast, seed) {
        if is_new {
            write_freed(home, with_miss(known, beast.kind));
        }
        return false;
    }
    let pet_id = crate::entity_ids::allocate_home(home.game_id, home.entity_id);
    let looks: u64 = crate::random::range(seed, 'pet looks', EVERY_LOOK).try_into().unwrap();
    write_pet(
        PetKey { game_id: home.game_id, pet_id },
        Pet {
            home_id: home.entity_id,
            kind: beast.kind,
            looks,
            born_at: timestamp,
            strength_bps: kind_strength(beast.kind),
            ..Default::default(),
        },
    );
    tell_freed(
        site,
        PetFreed {
            structure_id: home.entity_id, explorer_id, site_id: site.entity_id, pet_id, kind: beast.kind, looks,
        },
        timestamp,
    );
    if is_new {
        let collected = with_kind(known, beast.kind);
        write_freed(home, collected);
        record_collection(home, collected.kinds);
    }
    is_new
}

pub fn beast_at(site: ResourceKey) -> Option<Beast> {
    let found = crate::logic::expeditions::expedition_site(site)?;
    let coord = Coord { alt: found.alt, x: found.col, y: found.row };
    if found.category == crate::taxonomy::VEIL_BOSS_CATEGORY {
        return Some(Beast { kind: boss_pet(crate::logic::veil_boss::kind_at(site.game_id, coord)), boss: true });
    }
    let depth = crate::logic::expeditions::depth_at(site.game_id, coord);
    if depth == crate::expeditions::VEIL && found.category == crate::taxonomy::BEASTS_CATEGORY {
        return Some(Beast { kind: boss_pet(crate::logic::veil_boss::kind_at(site.game_id, coord)), boss: false });
    }
    if depth == crate::expeditions::HOLLOW {
        return hollow_beast(site, found.category, crate::logic::expeditions::ring_at(coord));
    }
    if depth != crate::expeditions::SURFACE {
        return None;
    }
    let family = surface_family(site, found.category)?;
    Some(Beast { kind: surface_pet(family, crate::logic::expeditions::ring_at(coord)), boss: false })
}

pub fn house(home: ResourceKey, pet_id: u64, pasture: Option<Coord>) {
    let key = PetKey { game_id: home.game_id, pet_id };
    let mut housed = pet(key).expect('unknown pet');
    assert!(housed.home_id == home.entity_id, "this pet lives in another realm");
    if housed.inner_col != 0 {
        leave_room(home, pet_id, housed);
    }
    let coord = match pasture {
        Some(coord) => {
            let coord = Coord { alt: false, ..coord };
            take_room(home, pet_id, housed, coord);
            coord
        },
        None => Coord { alt: false, x: 0, y: 0 },
    };
    housed.inner_col = coord.x;
    housed.inner_row = coord.y;
    write_pet(key, housed);
}

pub fn empty_pasture(home: ResourceKey, coord: Coord) {
    for room in 0..PLACE_NUMBERS.rooms {
        let pet_id = room_at(home, coord, room);
        if pet_id != 0 {
            house(home, pet_id, None);
        }
    }
}

fn hollow_beast(site: ResourceKey, category: u8, ring: u8) -> Option<Beast> {
    if category != crate::taxonomy::BEASTS_CATEGORY || ring < HOLLOW_PET_RING {
        None
    } else {
        Some(Beast { kind: straggler_pet(guard_troop(site)), boss: false })
    }
}

fn surface_family(site: ResourceKey, category: u8) -> Option<u8> {
    if category == crate::taxonomy::CAMP_CATEGORY {
        Some(CAMP_PET)
    } else if category == crate::taxonomy::RIFT_CATEGORY {
        Some(RIFT_PET)
    } else if category != crate::taxonomy::BEASTS_CATEGORY {
        None
    } else if guard_troop(site) == TroopType::Archer {
        Some(BAND_PET)
    } else {
        Some(HERD_PET)
    }
}

fn guard_troop(site: ResourceKey) -> TroopType {
    crate::logic::guards::guard(crate::logic::expeditions::site_slot(site)).troops.category
}

fn follows_home(known: PetsFreed, beast: Beast, seed: u256) -> bool {
    if beast.boss || known.kinds == 0 {
        return true;
    }
    let chance = if has_kind(known.kinds, beast.kind) {
        PETS.chance_bps
    } else if misses_of(known, beast.kind) + 1 >= PETS.new_by_win {
        return true;
    } else {
        PETS.new_chance_bps
    };
    crate::random::range(seed, 'pet chance', WHOLE_BPS) < chance.into()
}

fn record_collection(home: ResourceKey, kinds: u64) {
    crate::logic::achievements::record_best(home, crate::achievements::KEEPER, count_kinds(kinds).into());
    crate::logic::achievements::record_best(home, crate::achievements::SHEPHERD, count_families(kinds).into());
}

fn write_freed(home: ResourceKey, freed: PetsFreed) {
    crate::state::write().buildings.pets_freed.write((home.game_id, home.entity_id), pack_freed(freed));
    crate::logic::boons::emit('PetsFreed', home, freed);
}

fn tell_freed(site: ResourceKey, pet: PetFreed, timestamp: u64) {
    let home = ResourceKey { game_id: site.game_id, entity_id: pet.structure_id };
    crate::logic::stories::emit_entity_story(
        site, crate::logic::structures::owner(home), crate::ownership::Story::PetFreed(pet), timestamp,
    );
}

fn take_room(home: ResourceKey, pet_id: u64, pet: Pet, coord: Coord) {
    assert!(
        crate::logic::construction::building_output::category_at(home, coord) == crate::research::PASTURE,
        "no pasture stands here",
    );
    for room in 0..PLACE_NUMBERS.rooms {
        if room_at(home, coord, room) == 0 {
            write_room(home, coord, room, pet_id);
            write_fill(home, coord, fill_bps(home, coord) + pet.strength_bps);
            return;
        }
    }
    panic!("this pasture is full")
}

fn leave_room(home: ResourceKey, pet_id: u64, pet: Pet) {
    let coord = Coord { alt: false, x: pet.inner_col, y: pet.inner_row };
    for room in 0..PLACE_NUMBERS.rooms {
        if room_at(home, coord, room) == pet_id {
            write_room(home, coord, room, 0);
        }
    }
    write_fill(home, coord, fill_bps(home, coord) - pet.strength_bps);
}

fn room_at(home: ResourceKey, coord: Coord, room: u8) -> u64 {
    crate::state::read().buildings.pasture_rooms.read((home.game_id, home.entity_id, coord.x, coord.y, room))
}

fn write_room(home: ResourceKey, coord: Coord, room: u8, pet_id: u64) {
    crate::state::write().buildings.pasture_rooms.write((home.game_id, home.entity_id, coord.x, coord.y, room), pet_id);
}

fn write_fill(home: ResourceKey, coord: Coord, fill: u16) {
    crate::state::write().buildings.pasture_fill.write(pasture_key(home, coord), fill);
}

fn pasture_key(home: ResourceKey, coord: Coord) -> (u32, u64, u32, u32) {
    (home.game_id, home.entity_id, coord.x, coord.y)
}

fn write_pet(key: PetKey, pet: Pet) {
    let storage = crate::state::write().buildings;
    storage.pets.write((key.game_id, key.pet_id), pack_pet(pet));
    let parents = pack_parents(pet);
    if parents != 0 {
        storage.pet_parents.write((key.game_id, key.pet_id), parents);
    }
    crate::logic::boons::emit('Pet', key, pet);
}
