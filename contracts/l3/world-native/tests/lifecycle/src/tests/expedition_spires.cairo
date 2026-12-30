use snforge_std::{interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::resource_commands::execute_in_game;
use crate::commands::Command;
use crate::resources::ResourceKey;
use crate::spires::ExpeditionSpireKey;
use crate::troops::{Coord, ExplorerKey, RealmSlotKey};
use super::army_activity::{army, found, slot_army};

pub fn applied(d: Deployment, game_id: u32, command: Command, now: u64) {
    let mut events = spy_events();
    if !execute_in_game(d, game_id, command, now) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
}

pub fn root_for_spire(game_id: u32) -> u256 {
    for value in 1_u64..1000 {
        let root: u256 = value.into();
        let mut remaining = root;
        let seed = crate::random::game_root(ref remaining, game_id);
        if crate::random::range(seed, 0x5350495245, 10000) < 10000 / crate::rules::SPIRE_REVEAL_LIMIT.into() {
            return root;
        }
    }
    panic!("missing first-reveal Spire draw")
}

fn explore_free_neighbor(d: Deployment, key: ExplorerKey, now: u64) {
    let origin = army(d, key).coord;
    let direction = interact_with_state(
        d.games,
        || {
            let mut direction = 0_u8;
            while direction < 6 {
                let destination = crate::geometry::neighbor(origin, direction);
                if crate::logic::map::occupancy(crate::geometry::tile_key(key.game_id, destination)).is_none() {
                    return direction;
                }
                direction += 1;
            }
            panic!("fixture army has no free neighbor");
        },
    );
    let mut events = spy_events();
    if !world_test_support::tests::play_fixture::play(
        d.games,
        world_test_support::tests::play_fixture::TestAction {
            game_id: key.game_id,
            actor: d.actor,
            command: Command::Explore(crate::commands::Explore { explorer_id: key.explorer_id, direction }),
        },
        root_for_spire(key.game_id),
        now,
    ) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
}

pub fn refused(d: Deployment, game_id: u32, command: Command, now: u64) -> ByteArray {
    let mut events = spy_events();
    assert!(!execute_in_game(d, game_id, command, now));
    world_test_support::tests::play_fixture::rejection(ref events, d.games).reason
}

pub fn enter(explorer_id: u64, depth: u8) -> Command {
    Command::EnterDepth(crate::commands::EnterDepth { explorer_id, depth })
}

fn spacing(d: Deployment) -> u32 {
    interact_with_state(d.games, || crate::logic::settlement::spacing())
}

pub fn stand(d: Deployment, key: ExplorerKey, coord: Coord) {
    let mut troops = army(d, key);
    troops.coord = coord;
    world_test_support::tests::resource_commands::set_explorer_fixture(d.games, key, troops);
}

pub fn occupier(d: Deployment, game_id: u32, coord: Coord) -> Option<crate::map::TileOccupancy> {
    interact_with_state(d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)))
}

fn ring(d: Deployment, coord: Coord) -> u8 {
    interact_with_state(d.games, || crate::logic::expeditions::ring_at(coord))
}

fn dark(d: Deployment, coord: Coord) -> bool {
    interact_with_state(d.games, || crate::logic::expedition_rules::is_dark(coord))
}

#[derive(Copy, Drop)]
pub struct Expedition {
    pub d: Deployment,
    pub game_id: u32,
    pub home: u64,
    pub key: ExplorerKey,
    pub surface: Coord,
    pub day: u64,
}

pub fn expedition(d: Deployment, game_id: u32, aspect: u8) -> Expedition {
    let home = found(d, game_id, aspect);
    world_test_support::tests::registrar::learn_spire_lore(
        d, ResourceKey { game_id, entity_id: home }, world_test_support::tests::play_fixture::FIXTURE_START,
    );
    let key = ExplorerKey { game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home, slot: 0 }) };
    let surface = crate::expeditions::region_center(army(d, key).coord, spacing(d));
    Expedition { d, game_id, home, key, surface, day: crate::expeditions::region_day(surface, spacing(d)) }
}

pub fn find_spire(expedition: Expedition, side: u8, now: u64) -> Coord {
    let d = expedition.d;
    stand(d, expedition.key, crate::geometry::neighbor_at_distance(expedition.surface, side, 13));
    explore_free_neighbor(d, expedition.key, now);
    let spire_key = ExpeditionSpireKey {
        game_id: expedition.game_id, structure_id: expedition.home, epoch: expedition.day, depth: 0,
    };
    let found = interact_with_state(d.games, || crate::logic::spires::read(spire_key)).unwrap();
    assert_eq!(found.reveals, 1);
    let spire = found.location.unwrap();
    assert_eq!(ring(d, spire), 3);
    assert!(crate::geometry::adjacent(army(d, expedition.key).coord, spire));
    assert_eq!(occupier(d, expedition.game_id, spire).unwrap().category, crate::taxonomy::SPIRE_OCCUPIER);
    spire
}

fn hollow_corner(expedition: Expedition, aspect: u8, side: u8) -> Coord {
    let hollow = crate::expeditions::hollow(spacing(expedition.d), aspect, expedition.day);
    crate::geometry::neighbor_at_distance(hollow, side, 15)
}

#[test]
fn a_spire_found_on_the_third_ring_leads_by_the_veils_corner_and_the_hollows_to_the_deep() {
    let (d, game_id) = super::aspects::setup_aspects(93);
    let expedition = expedition(d, game_id, 1);
    let key = expedition.key;
    let mut now = world_test_support::tests::play_fixture::FIXTURE_START + 600;
    assert!(!execute_in_game(d, game_id, enter(key.explorer_id, 1), now));
    stand(d, key, crate::geometry::neighbor_at_distance(expedition.surface, 1, 9));
    explore_free_neighbor(d, key, now);
    let surface_key = ExpeditionSpireKey { game_id, structure_id: expedition.home, epoch: expedition.day, depth: 0 };
    assert!(interact_with_state(d.games, || crate::logic::spires::read(surface_key)).is_none());

    now += 600;
    let spire = find_spire(expedition, 1, now);
    assert_eq!(refused(d, game_id, enter(key.explorer_id, 2), now), "spire leads one layer down");
    applied(d, game_id, enter(key.explorer_id, 1), now);
    let veil = Coord { y: expedition.surface.y + spacing(d), ..expedition.surface };
    let corner = crate::geometry::neighbor_at_distance(veil, 1, 15);
    let veil_key = ExpeditionSpireKey { depth: 1, ..surface_key };
    assert_eq!(interact_with_state(d.games, || crate::logic::spires::read(veil_key)).unwrap().location, Some(corner));
    assert_eq!(occupier(d, game_id, corner).unwrap().category, crate::taxonomy::SPIRE_OCCUPIER);
    let landed = army(d, key).coord;
    assert!(crate::geometry::adjacent(landed, corner));
    assert_eq!(ring(d, landed), 1);
    assert!(!dark(d, landed));

    let follower = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: expedition.home, slot: 1 }),
    };
    let mut side = 0_u8;
    while occupier(d, game_id, crate::geometry::neighbor(spire, side)).is_some() {
        side += 1;
    }
    stand(d, follower, crate::geometry::neighbor(spire, side));
    applied(d, game_id, enter(follower.explorer_id, 1), now);
    let beside = army(d, follower).coord;
    assert_ne!(beside, landed);
    assert!(crate::geometry::adjacent(beside, corner));
    assert!(!dark(d, beside));

    applied(d, game_id, enter(key.explorer_id, 2), now);
    let hollow = crate::expeditions::hollow(spacing(d), 1, expedition.day);
    assert_eq!(army(d, key).coord, hollow_corner(expedition, 1, 1));
    assert_eq!(occupier(d, game_id, hollow).unwrap().category, crate::taxonomy::DEEP_SHADOW_OCCUPIER);
    assert_eq!(interact_with_state(d.games, || crate::logic::expeditions::depth_at(game_id, hollow)), 2);
    assert_eq!(refused(d, game_id, enter(key.explorer_id, 3), now), "army must be at its realm's spire");
    stand(d, key, crate::geometry::neighbor(hollow, 0));
    assert_eq!(refused(d, game_id, enter(key.explorer_id, 3), now), "the Deep Shadow still stands");
    super::deep_sites::beat_shadow(d, key, now);
    assert_eq!(occupier(d, game_id, hollow).unwrap().category, crate::taxonomy::SPIRE_OCCUPIER);
    applied(d, game_id, enter(key.explorer_id, 3), now);
    let arrived = army(d, key).coord;
    assert!(interact_with_state(d.games, || crate::logic::deep::contains(game_id, arrived)));
}

#[test]
fn realms_of_one_aspect_land_in_one_hollow_on_its_corners_and_another_aspect_lands_in_its_own() {
    let (d, game_id) = super::aspects::setup_aspects(94);
    let now = world_test_support::tests::play_fixture::FIXTURE_START + 600;
    let mut hollows = array![];
    for (aspect, side, salt) in array![(1_u8, 0_u8, 0_felt252), (1, 3, 9401), (2, 0, 9402)] {
        let player = if salt == 0 {
            d
        } else {
            super::army_activity::player(d, salt)
        };
        let expedition = expedition(player, game_id, aspect);
        find_spire(expedition, side, now);
        applied(player, game_id, enter(expedition.key.explorer_id, 1), now);
        applied(player, game_id, enter(expedition.key.explorer_id, 2), now);
        let landed = army(d, expedition.key).coord;
        assert_eq!(landed, hollow_corner(expedition, aspect, side));
        hollows.append(crate::expeditions::region_center(landed, spacing(d)));
    }
    assert_eq!(*hollows.at(0), *hollows.at(1));
    assert_ne!(*hollows.at(0), *hollows.at(2));
}

#[test]
fn every_spire_reveal_increases_the_chance_by_250_basis_points() {
    let coord = Coord { alt: false, x: 2, y: 2 };
    for n in 1_u8..41 {
        let previous = crate::spires::ExpeditionSpire { reveals: n - 1, location: None };
        let limit = Into::<u8, u128>::into(n) * 250;
        let found = crate::spires::discover_at_roll(previous, coord, limit - 1);
        assert_eq!(found.reveals, n);
        assert_eq!(found.location, Some(coord));
        if n < 40 {
            assert!(crate::spires::discover_at_roll(previous, coord, limit).location.is_none());
        }
    }
}

#[test]
fn lore_below_three_does_not_start_the_spire_counter() {
    let key = ExpeditionSpireKey { game_id: 1, structure_id: 2, epoch: 0, depth: 0 };
    let coord = Coord { alt: false, x: 2, y: 2 };
    for lore in 0_u16..3 {
        for seed in 0_u8..40 {
            assert!(!crate::logic::spires::discover_on_reveal(key, coord, lore, seed.into()));
        }
    }
    assert!(crate::logic::spires::read(key).is_none());
}
