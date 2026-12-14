use snforge_std::interact_with_state;
pub use world_test_support::tests::troop_management::*;
use crate::balance::map::{DARK_TILES, EMPTY_REALM_PLACES, FINDS, LAIR_GRANTS, REALM_PLACES};
use crate::discovery::Discovery;
use crate::logic::blitz::discovery::{draw_in, finds_left};
use crate::logic::blitz::map::{Place, coord, share_of};
use super::building_commands::balance;
use super::capture::{attack, explore_to};
use super::exploration::points;
use super::fixture::{REALM_COORD, RESTED_AT, blitz_game, step_east};

const CENTER: crate::troops::Coord = crate::troops::Coord { alt: false, x: 2008, y: 2008 };

fn holder(east: i32, north_east: i32) -> Option<u32> {
    share_of(CENTER, coord(CENTER, Place { east, north_east }))
}

fn explore_everything(share: u32) -> (u32, u32, u32) {
    let (d, game_id) = blitz_game();
    interact_with_state(
        d.games,
        || {
            let mut mines = 0;
            let mut camps = 0;
            let mut lairs = 0;
            for tile in 0..*DARK_TILES.span().at(share) {
                let found = draw_in(game_id, share, 987654321 + tile.into());
                if found == Discovery::Mine {
                    mines += 1;
                } else if found == Discovery::Camp {
                    camps += 1;
                } else if found == Discovery::Beasts {
                    lairs += 1;
                } else {
                    assert!(found == Discovery::None, "not a Blitz find");
                }
            }
            assert!(draw_in(game_id, share, 1) == Discovery::None, "an empty share gives nothing");
            (mines, camps, lairs)
        },
    )
}

#[test]
fn a_player_who_uncovers_a_whole_share_finds_three_rifts_three_camps_and_one_lair() {
    assert_eq!(explore_everything(0), (3, 3, 1));
}

#[test]
fn every_share_is_drawn_apart() {
    let (d, game_id) = blitz_game();
    let full = array![*FINDS.span().at(0).count, *FINDS.span().at(1).count, *FINDS.span().at(2).count].span();
    interact_with_state(
        d.games,
        || {
            for tile in 0..*DARK_TILES.span().at(0) {
                draw_in(game_id, 0, tile.into());
            }
            assert_eq!(finds_left(game_id, 1), full);
            assert_eq!(finds_left(game_id + 1, 0), full);
        },
    );
}

#[test]
fn a_tile_belongs_to_the_nearest_castle_and_to_nobody_when_two_are_as_near() {
    for index in 0..REALM_PLACES.span().len() {
        let place = *REALM_PLACES.span().at(index).place;
        assert_eq!(holder(place.east, place.north_east), Some(index));
    }
    for place in EMPTY_REALM_PLACES.span() {
        assert_eq!(holder(*place.east, *place.north_east), None);
    }
    assert_eq!(holder(0, 0), None);
    let row = array![
        (-12, Some(3)), (-9, Some(3)), (-8, None), (-7, Some(4)), (3, Some(4)), (4, None), (5, Some(5)), (15, Some(5)),
        (16, None), (17, Some(0)), (20, Some(0)),
    ];
    for tile in row {
        let (east, expected) = tile;
        assert_eq!(holder(east, -8), expected);
    }
}

fn lair_stands(d: super::Deployment, tile: crate::map::TileKey) -> bool {
    IMapLogicDispatcher { contract_address: d.games }.occupancy(tile).is_some()
}

#[test]
fn a_beaten_lair_gives_its_pile_and_points_and_leaves_the_map() {
    let (d, home, id, lair) = explore_to(Discovery::Beasts);
    let tile = crate::geometry::tile_key(home.game_id, step_east(REALM_COORD, 2));
    let guard = interact_with_state(
        d.games,
        || crate::logic::guards::guard(GuardKey { game_id: lair.game_id, structure_id: lair.entity_id, slot: 0 }),
    );
    let limits = crate::balance::rules::TROOP_LIMIT_CONFIG;
    assert_eq!(guard.troops.tier, TroopTier::T2);
    assert!(guard.troops.count >= Into::<u16, u128>::into(limits.heavy_guard_lower_bound) * RESOURCE_PRECISION);
    assert!(guard.troops.count <= Into::<u16, u128>::into(limits.heavy_guard_upper_bound) * RESOURCE_PRECISION);
    interact_with_state(
        d.games,
        || {
            let slot = GuardKey { game_id: lair.game_id, structure_id: lair.entity_id, slot: 0 };
            let mut last = crate::logic::guards::guard(slot);
            last.troops.count = RESOURCE_PRECISION;
            crate::logic::guards::GuardState::save(slot, last);
        },
    );
    for grant in LAIR_GRANTS.span() {
        assert_eq!(balance(d, home, *grant.resource_type), 0);
    }
    let at = RESTED_AT + 3600;
    super::resource_commands::assert_executes(d, home.game_id, attack(id, lair), at);
    assert!(!lair_stands(d, tile));
    for grant in LAIR_GRANTS.span() {
        assert_eq!(balance(d, home, *grant.resource_type), *grant.amount);
    }
    assert_eq!(points(d, home.game_id), crate::balance::points::CAPTURE_POINTS);
    assert!(!super::resource_commands::execute_in_game(d, home.game_id, attack(id, lair), at + 3600));
}
