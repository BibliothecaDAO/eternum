use world_test_support::tests::building_commands::*;
use crate::balance::structures::{FISH, FISH_CHANCES, FISH_STRENGTHS, PLACE_NUMBERS};
use crate::fishing::{
    CatchFish, Fish, FishLine, KeepFish, fish_at, pack_fish, pack_line, size_group, species_of, unpack_line, with_fish,
    with_species,
};
use crate::logic::construction::fishing as fished;
use crate::research::{FARM, POND};
use crate::resources::WHEAT;
use super::nature_places::{base_of, build, coord_of, demolish, part};
use super::play_fixture::FIXTURE_START;

const NOW: u64 = FIXTURE_START + 40;

fn cast(home: ResourceKey, pond: Coord) -> Command {
    Command::CatchFish(CatchFish { structure_id: home.entity_id, pond })
}

fn keep(home: ResourceKey, pond: Coord, room: u8) -> Command {
    Command::KeepFish(KeepFish { structure_id: home.entity_id, pond, room })
}

fn line(d: super::Deployment, home: ResourceKey) -> FishLine {
    snforge_std::interact_with_state(d.games, || fished::line(home))
}

fn pond(d: super::Deployment, home: ResourceKey, coord: Coord) -> u64 {
    snforge_std::interact_with_state(d.games, || fished::pond(home, coord))
}

fn time_of_cast(cast: u8) -> u64 {
    NOW + cast.into() * FISH.wait_seconds.into()
}

fn fill_pond(d: super::Deployment, home: ResourceKey, coord: Coord) {
    for index in 0..PLACE_NUMBERS.rooms {
        super::resource_commands::assert_executes(d, home.game_id, cast(home, coord), time_of_cast(index));
    }
}

#[test]
fn a_fish_and_the_line_read_back_whole_from_their_words() {
    let fish = pack_fish(Fish { species: 12, size: 63, shimmer: true });
    assert_eq!(species_of(fish), 12);
    let mut held = 0;
    for room in 0_u8..4 {
        held = with_fish(held, room, fish);
    }
    held = with_fish(held, 1, 5);
    assert_eq!((fish_at(held, 0), fish_at(held, 1), fish_at(held, 2), fish_at(held, 3)), (fish, 5, fish, fish));
    for waiting in array![true, false] {
        let line = FishLine { caught_at: 0xffffffffff, fish: 0xffff, waiting, kinds: 0xffff };
        assert_eq!(unpack_line(pack_line(line)), line);
    }
}

#[test]
fn each_fish_kept_makes_the_pond_stronger_until_its_four_rooms_are_full() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    let coord = coord_of(array![0_u8, 0].span());
    let base = base_of(FARM);
    for index in 0..PLACE_NUMBERS.rooms {
        super::resource_commands::assert_executes(d, home.game_id, cast(home, coord), time_of_cast(index));
        assert!(!line(d, home).waiting);
        let strength = 500 + (index.into() + 1) * 500;
        assert_eq!(rate(d, home, WHEAT), base + part(FARM, strength));
    }
}

#[test]
fn a_fish_caught_at_a_full_pond_waits_and_takes_the_room_the_player_picks_once() {
    let (d, home) = research_world();
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    let coord = coord_of(array![0_u8, 0].span());
    fill_pond(d, home, coord);
    let full = pond(d, home, coord);
    super::resource_commands::assert_executes(d, home.game_id, cast(home, coord), time_of_cast(4));
    let caught = line(d, home);
    assert!(caught.waiting);
    assert_eq!(pond(d, home, coord), full);
    super::resource_commands::assert_executes(d, home.game_id, keep(home, coord, 2), time_of_cast(4));
    assert_eq!(pond(d, home, coord), with_fish(full, 2, caught.fish));
    assert_terminal_rejection(d, keep(home, coord, 1), time_of_cast(4));
}

fn angled(d: super::Deployment, home: ResourceKey) -> u128 {
    let key = crate::achievements::AchievementKey {
        game_id: home.game_id, entity_id: home.entity_id, achievement: crate::achievements::ANGLER,
    };
    snforge_std::interact_with_state(d.games, || crate::logic::achievements::count(key))
}

fn cast_on_root(d: super::Deployment, home: ResourceKey, coord: Coord, index: u8) {
    let action = super::play_fixture::TestAction { game_id: home.game_id, actor: d.actor, command: cast(home, coord) };
    assert!(super::play_fixture::play(d.games, action, 1000 + index.into(), time_of_cast(index)));
}

#[test]
fn angler_counts_each_kind_of_fish_once_even_one_let_go() {
    let (d, home) = research_world();
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    let coord = coord_of(array![0_u8, 0].span());
    let mut seen = 0_u16;
    let mut kinds = 0_u128;
    for index in 0_u8..12 {
        cast_on_root(d, home, coord, index);
        let caught = line(d, home);
        let after = with_species(seen, species_of(caught.fish));
        if after != seen {
            kinds += 1;
        }
        seen = after;
        assert_eq!(caught.kinds, seen);
        assert_eq!(angled(d, home), kinds);
    }
    assert!(kinds > 1 && kinds <= 4);
}

#[test]
fn a_second_cast_waits_its_fifteen_seconds_whichever_pond_it_is() {
    let (d, home) = research_world();
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    build(d, home, POND, array![3_u8, 3].span(), NOW);
    let first = coord_of(array![0_u8, 0].span());
    let second = coord_of(array![3_u8, 3].span());
    super::resource_commands::assert_executes(d, home.game_id, cast(home, first), NOW);
    assert_terminal_rejection(d, cast(home, second), NOW + FISH.wait_seconds.into() - 1);
    super::resource_commands::assert_executes(d, home.game_id, cast(home, second), NOW + FISH.wait_seconds.into());
}

#[test]
fn only_a_pond_holds_fish_and_one_torn_down_loses_them() {
    let (d, home) = research_world();
    build(d, home, FARM, array![0_u8].span(), NOW);
    build(d, home, POND, array![0_u8, 0].span(), NOW);
    let coord = coord_of(array![0_u8, 0].span());
    assert_terminal_rejection(d, cast(home, coord_of(array![0_u8].span())), NOW);
    super::resource_commands::assert_executes(d, home.game_id, cast(home, coord), NOW);
    assert_ne!(pond(d, home, coord), 0);
    demolish(d, home, coord, NOW);
    assert_eq!(pond(d, home, coord), 0);
}

#[test]
fn a_lake_draws_only_the_fish_of_its_size_about_as_often_as_told() {
    for tiles in 1_u32..5 {
        let lake = core::cmp::min(tiles, 3) - 1;
        let mut counts = array![0_u32, 0, 0].span();
        for sample in 0_u64..400 {
            let seed: u256 = core::poseidon::poseidon_hash_span(array!['lake', tiles.into(), sample.into()].span())
                .into();
            let fish = fished::draw(tiles, seed);
            assert!(fish.species >= 1 && fish.species <= 12 && fish.size < 64);
            let group: u32 = size_group(fish.species).into();
            let mut next = array![];
            for index in 0_u32..3 {
                next.append(*counts.at(index) + if index == group {
                    1
                } else {
                    0
                });
            }
            counts = next.span();
        }
        for group in 0_u32..3 {
            let expected: u32 = (*FISH_CHANCES.span().at(lake * 3 + group)).into() * 400 / 10000;
            let drawn = *counts.at(group);
            assert!(drawn <= expected + 40 && drawn + 40 >= expected, "lake {} group {}: {}", tiles, group, drawn);
            assert!(expected != 0 || drawn == 0);
        }
    }
    assert_eq!(FISH_STRENGTHS, [500, 700, 900]);
}
