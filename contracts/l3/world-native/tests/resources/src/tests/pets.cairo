use snforge_std::fs::{FileTrait, read_txt};
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::building_commands::*;
use crate::balance::structures::{PETS, PLACE_NUMBERS};
use crate::logic::construction::pets as kept;
use crate::pets::{
    BAND_PET, BASILISK, Beast, CAMP_PET, HERD_PET, HousePet, Pet, PetKey, PetsFreed, RIFT_PET, RUIN_PET, boss_pet,
    kind_bit, misses_of, pack_parents, pack_pet, straggler_pet, surface_pet, unpack_pet,
};
use crate::research::{BARRACKS, FARM, PASTURE};
use crate::resources::WHEAT;
use crate::troops::TroopType;
use super::nature_places::{base_of, build, coord_of, demolish, part};
use super::play_fixture::FIXTURE_START;

const NOW: u64 = FIXTURE_START + 40;
const KNIGHT: u8 = 26;

fn give(d: super::Deployment, home: ResourceKey, pet_id: u64, kind: u8) {
    give_strong(d, home, pet_id, kind, kept::kind_strength(kind));
}

fn give_strong(d: super::Deployment, home: ResourceKey, pet_id: u64, kind: u8, strength_bps: u16) {
    let pet = Pet { home_id: home.entity_id, kind, looks: pet_id, born_at: NOW, strength_bps, ..Default::default() };
    snforge_std::interact_with_state(
        d.games, || crate::state::write().buildings.pets.write((home.game_id, pet_id), pack_pet(pet)),
    );
}

fn free(d: super::Deployment, home: ResourceKey, kinds: u64) {
    snforge_std::interact_with_state(
        d.games, || crate::state::write().buildings.pets_freed.write((home.game_id, home.entity_id), kinds.into()),
    );
}

fn read(d: super::Deployment, home: ResourceKey, pet_id: u64) -> Pet {
    snforge_std::interact_with_state(d.games, || kept::pet(PetKey { game_id: home.game_id, pet_id }).unwrap())
}

fn fill(d: super::Deployment, home: ResourceKey, coord: Coord) -> u16 {
    snforge_std::interact_with_state(d.games, || kept::fill_bps(home, coord))
}

fn house(home: ResourceKey, pet_id: u64, pasture: Option<Coord>) -> Command {
    Command::HousePet(HousePet { structure_id: home.entity_id, pet_id, pasture })
}

fn send(d: super::Deployment, home: ResourceKey, pet_id: u64, pasture: Option<Coord>) {
    super::resource_commands::assert_executes(d, home.game_id, house(home, pet_id, pasture), NOW);
}

#[test]
fn a_pet_reads_back_whole_from_its_stored_word() {
    let greatest = 0xffffffffffffffff_u64;
    let pet = Pet {
        home_id: greatest,
        kind: 15,
        looks: greatest,
        born_at: 0xffffffffff,
        first_parent: greatest,
        second_parent: greatest - 1,
        inner_col: 20,
        inner_row: 19,
        strength_bps: 0xffff,
    };
    assert_eq!(unpack_pet(pack_pet(pet), pack_parents(pet)), pet);
}

#[test]
fn each_pet_in_a_pasture_makes_it_stronger_until_its_rooms_are_full() {
    let (d, home) = research_world();
    build(d, home, BARRACKS, array![0_u8].span(), NOW);
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    let pasture = coord_of(array![0_u8, 0].span());
    let base = base_of(BARRACKS);
    let mut strength = 0_u64;
    assert_eq!(rate(d, home, KNIGHT), base + part(BARRACKS, strength));
    for pet_id in 1_u64..PLACE_NUMBERS.rooms.into() + 2 {
        give(d, home, pet_id, HERD_PET);
    }
    for pet_id in 1_u64..PLACE_NUMBERS.rooms.into() + 1 {
        send(d, home, pet_id, Some(pasture));
        strength += kept::kind_strength(HERD_PET).into();
        assert_eq!(rate(d, home, KNIGHT), base + part(BARRACKS, strength));
    }
    assert_terminal_rejection(d, house(home, PLACE_NUMBERS.rooms.into() + 1, Some(pasture)), NOW);
    assert_eq!(rate(d, home, KNIGHT), base + part(BARRACKS, strength));
}

#[test]
fn housed_pets_add_their_three_tiers() {
    let (d, home) = research_world();
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    let pasture = coord_of(array![0_u8, 0].span());
    give(d, home, 1, HERD_PET);
    give(d, home, 2, HERD_PET + 2);
    send(d, home, 1, Some(pasture));
    assert_eq!(fill(d, home, pasture), kept::kind_strength(HERD_PET));
    send(d, home, 2, Some(pasture));
    assert_eq!(fill(d, home, pasture), 300);
    give(d, home, 3, BASILISK);
    send(d, home, 3, Some(pasture));
    assert_eq!(fill(d, home, pasture), 600);
}

#[test]
fn housing_uses_the_strength_saved_with_each_pet() {
    let (d, home) = research_world();
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    let pasture = coord_of(array![0_u8, 0].span());
    let strong = kept::kind_strength(HERD_PET) + 50;
    give_strong(d, home, 1, HERD_PET, strong);
    give(d, home, 2, HERD_PET);
    send(d, home, 1, Some(pasture));
    send(d, home, 2, Some(pasture));
    assert_eq!(fill(d, home, pasture), strong + kept::kind_strength(HERD_PET));
    send(d, home, 1, None);
    assert_eq!(fill(d, home, pasture), kept::kind_strength(HERD_PET));
    assert_eq!(read(d, home, 1).strength_bps, strong);
}

#[test]
fn a_pet_moves_between_pastures_is_called_home_and_comes_back_when_its_pasture_is_torn_down() {
    let (d, home) = research_world();
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    build(d, home, PASTURE, array![3_u8, 3].span(), NOW);
    let first = coord_of(array![0_u8, 0].span());
    let second = coord_of(array![3_u8, 3].span());
    give(d, home, 1, HERD_PET);
    send(d, home, 1, Some(first));
    send(d, home, 1, Some(second));
    assert_eq!((fill(d, home, first), fill(d, home, second)), (0, kept::kind_strength(HERD_PET)));
    let housed = read(d, home, 1);
    assert_eq!((housed.inner_col, housed.inner_row), (second.x, second.y));
    send(d, home, 1, None);
    assert_eq!(fill(d, home, second), 0);
    assert_eq!(read(d, home, 1).inner_col, 0);
    send(d, home, 1, Some(first));
    demolish(d, home, first, NOW);
    assert_eq!(fill(d, home, first), 0);
    assert_eq!(read(d, home, 1).inner_col, 0);
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    assert_eq!(fill(d, home, first), 0);
}

#[test]
fn a_pet_goes_only_to_a_pasture_of_its_own_realm() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    let pasture = coord_of(array![0_u8, 0].span());
    give(d, home, 1, HERD_PET);
    give(d, ResourceKey { entity_id: 999999, ..home }, 2, HERD_PET);
    assert_terminal_rejection(d, house(home, 1, Some(coord_of(array![0_u8].span()))), NOW);
    assert_terminal_rejection(d, house(home, 2, Some(pasture)), NOW);
    assert_terminal_rejection(d, house(home, 3, Some(pasture)), NOW);
    assert_eq!(fill(d, home, pasture), 0);
}

#[test]
fn housed_pets_boost_distant_producers() {
    let (d, home) = research_world();
    build(d, home, BARRACKS, array![0_u8].span(), NOW);
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    build(d, home, PASTURE, array![0_u8, 0, 0].span(), NOW);
    give(d, home, 1, HERD_PET);
    give(d, home, 2, HERD_PET);
    let outer = coord_of(array![0_u8, 0, 0].span());
    send(d, home, 1, Some(outer));
    send(d, home, 2, Some(outer));
    assert_eq!(rate(d, home, KNIGHT), base_of(BARRACKS) + part(BARRACKS, 200));
}

#[test]
fn a_saved_pasture_starts_giving_output_when_the_castle_opens_it() {
    let (d, home) = building_world();
    build(d, home, FARM, array![4_u8].span(), NOW);
    build(d, home, PASTURE, array![1_u8].span(), NOW);
    super::building_commands::restore_east_plot(d, home, PASTURE);
    for direction in 0_u8..4 {
        if direction >= 2 {
            level_up(d, home, NOW);
            build(d, home, PASTURE, array![direction].span(), NOW);
        }
        let id = Into::<u8, u64>::into(direction) + 1;
        give(d, home, id, HERD_PET);
        send(d, home, id, Some(coord_of(array![direction].span())));
        if direction == 1 {
            assert_eq!(rate(d, home, WHEAT), base_of(FARM) + part(FARM, 100));
            level_up(d, home, NOW);
        }
        assert_eq!(rate(d, home, WHEAT), base_of(FARM) + part(FARM, 100 * id));
    }
}

#[test]
fn a_saved_fifth_pasture_gives_nothing_and_releases_its_pets_when_removed() {
    let (d, home) = research_world();
    for direction in 1_u8..5 {
        build(d, home, PASTURE, array![direction].span(), NOW);
    }
    super::building_commands::restore_east_plot(d, home, PASTURE);
    build(d, home, FARM, array![5_u8].span(), NOW);
    let fifth = coord_of(array![4_u8].span());
    give(d, home, 1, HERD_PET);
    send(d, home, 1, Some(fifth));
    assert_eq!(fill(d, home, fifth), 100);
    assert_eq!(rate(d, home, WHEAT), base_of(FARM));
    demolish(d, home, fifth, NOW);
    assert_eq!(read(d, home, 1).inner_col, 0);
    assert_eq!(rate(d, home, WHEAT), base_of(FARM));
}

#[test]
fn unhoused_pets_give_no_production() {
    let (d, home) = research_world();
    free(d, home, kind_bit(HERD_PET) | kind_bit(RUIN_PET) | kind_bit(RUIN_PET + 1) | kind_bit(RUIN_PET + 2));
    build(d, home, FARM, array![0_u8].span(), NOW);
    assert_eq!(rate(d, home, WHEAT), base_of(FARM));
}

fn win(d: super::Deployment, home: ResourceKey, kind: u8, boss: bool, sample: u64) -> bool {
    let site = ResourceKey { entity_id: 5000 + sample, ..home };
    let before = freed(d, home);
    let seed: u256 = core::poseidon::poseidon_hash_span(array!['win', sample.into()].span()).into();
    snforge_std::interact_with_state(d.games, || kept::free_beast(site, 9, home, Beast { kind, boss }, seed, NOW));
    freed(d, home).kinds != before.kinds
}

fn freed(d: super::Deployment, home: ResourceKey) -> PetsFreed {
    snforge_std::interact_with_state(d.games, || kept::freed(home))
}

#[test]
fn the_first_beast_and_every_boss_are_freed_for_certain() {
    let (d, home) = research_world();
    assert!(win(d, home, HERD_PET, false, 1));
    for (kind, sample) in array![(BASILISK, 2_u64), (HERD_PET + 1, 3), (RUIN_PET, 4)] {
        assert!(win(d, home, kind, true, sample));
    }
}

fn collected(d: super::Deployment, home: ResourceKey) -> (u128, u128) {
    let count = |achievement| {
        let key = crate::achievements::AchievementKey { game_id: home.game_id, entity_id: home.entity_id, achievement };
        snforge_std::interact_with_state(d.games, || crate::logic::achievements::count(key))
    };
    (count(crate::achievements::KEEPER), count(crate::achievements::SHEPHERD))
}

#[test]
fn each_new_kind_fills_keeper_and_each_whole_family_shepherd_and_a_known_kind_fills_neither() {
    let (d, home) = research_world();
    let wins = array![
        (HERD_PET, (1_u128, 0_u128)), (HERD_PET, (1, 0)), (HERD_PET + 1, (2, 0)), (HERD_PET + 2, (3, 1)),
        (BASILISK, (4, 1)), (HERD_PET + 1, (4, 1)),
    ];
    let mut sample = 0;
    for (kind, expected) in wins {
        win(d, home, kind, true, sample);
        assert_eq!(collected(d, home), expected);
        sample += 1;
    }
}

#[test]
fn each_straggler_hides_a_second_tier_pet() {
    let second_tier = kept::kind_strength(HERD_PET + 2);
    let mut kinds = 0;
    for troop in array![TroopType::Knight, TroopType::Paladin, TroopType::Archer] {
        let kind = straggler_pet(troop);
        assert_eq!(kept::kind_strength(kind), second_tier);
        kinds = kinds | kind_bit(kind);
    }
    assert_eq!(kinds, kind_bit(HERD_PET + 2) | kind_bit(CAMP_PET + 2) | kind_bit(BAND_PET + 1));
}

#[test]
fn each_kind_keeps_its_tier_when_freed() {
    let (d, home) = research_world();
    for kind in 1_u8..=BASILISK {
        let strength = kept::kind_strength(kind);
        assert!(win(d, home, kind, true, kind.into()));
        let newest = snforge_std::interact_with_state(
            d.games, || crate::entity_ids::allocate_home(home.game_id, home.entity_id) - 1,
        );
        let pet = read(d, home, newest);
        assert_eq!((pet.kind, pet.strength_bps), (kind, strength));
    }
}

#[test]
fn a_kind_not_yet_freed_is_freed_by_the_fourth_win_at_the_latest() {
    let (d, home) = research_world();
    assert!(win(d, home, HERD_PET, false, 0));
    let mut sample = 100;
    let mut waited = 0;
    for kind in 2..BASILISK {
        let mut wins = 1_u8;
        while !win(d, home, kind, false, sample) {
            assert_eq!(misses_of(freed(d, home), kind), wins);
            sample += 1;
            wins += 1;
        }
        sample += 1;
        assert!(wins <= PETS.new_by_win);
        assert_eq!(misses_of(freed(d, home), kind), 0);
        waited += wins;
    }
    assert!(waited > BASILISK, "a new kind is not freed at every first win");
}

#[derive(Drop, Serde)]
struct PetKinds {
    surface: Span<u8>,
    bosses: Span<u8>,
}

#[test]
fn the_beast_beaten_is_the_pet_freed_as_the_client_names_it() {
    let mut encoded = read_txt(@FileTrait::new("../fixtures/pet-kinds.txt")).span();
    let kinds: PetKinds = Serde::deserialize(ref encoded).unwrap();
    assert!(encoded.is_empty());
    let mut surface = kinds.surface;
    for family in array![HERD_PET, BAND_PET, CAMP_PET, RIFT_PET] {
        for ring in 1..=crate::expeditions::DARK {
            assert_eq!(surface_pet(family, ring), *surface.pop_front().unwrap());
        }
    }
    let mut bosses = kinds.bosses;
    for boss in crate::veil_boss::VEIL_BOSS_KINDS.span() {
        assert_eq!(boss_pet(*boss), *bosses.pop_front().unwrap());
    }
    assert!(surface.is_empty() && bosses.is_empty());
}
