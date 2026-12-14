pub use world_test_support::tests::troop_management::*;
use crate::commands::Explore;
use crate::troops::Coord;
use super::fixture::{ARMY_UNITS, EAST, GRASSLAND, REALM_COORD, RESTED_AT, blitz_army, step_east};
use super::resource_commands::{execute_in_game, grant};

const WHEAT: u8 = 35;
const WEST: u8 = 3;

fn wheat(d: super::Deployment, home: ResourceKey) -> u128 {
    resource(d)
        .resource_balance(ResourceSlot { game_id: home.game_id, entity_id: home.entity_id, resource_type: WHEAT })
}

fn army(d: super::Deployment, home: ResourceKey, id: u64) -> ExplorerTroops {
    GameState { contract_address: d.games }.explorer(ExplorerKey { game_id: home.game_id, explorer_id: id }).unwrap()
}

fn reveal(d: super::Deployment, home: ResourceKey, coord: Coord) {
    IMapLogicDispatcher { contract_address: d.games }.reveal(crate::geometry::tile_key(home.game_id, coord), GRASSLAND);
}

fn march(id: u64, steps: u32) -> Command {
    let mut directions = array![];
    for _ in 0..steps {
        directions.append(EAST);
    }
    Command::Move(Move { explorer_id: id, directions: directions.span() })
}

fn step_wheat() -> u128 {
    crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_travel_wheat_cost.into() * ARMY_UNITS
}

#[test]
fn an_army_marches_over_revealed_tiles_for_stamina_and_wheat_each_step() {
    let (d, home, id) = blitz_army();
    reveal(d, home, step_east(REALM_COORD, 2));
    reveal(d, home, step_east(REALM_COORD, 3));
    grant(d, home, WHEAT, 2 * step_wheat());
    assert!(execute_in_game(d, home.game_id, march(id, 2), RESTED_AT));
    let marched = army(d, home, id);
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    assert_eq!(marched.coord, step_east(REALM_COORD, 3));
    assert_eq!(
        marched.troops.stamina.inline().amount,
        Into::<u16, u64>::into(stamina.stamina_knight_max) - 2 * stamina.stamina_travel_stamina_cost.into(),
    );
    assert_eq!(wheat(d, home), 0);
}

#[test]
fn a_step_of_stamina_is_back_after_as_many_seconds() {
    let (d, home, id) = blitz_army();
    reveal(d, home, step_east(REALM_COORD, 2));
    reveal(d, home, step_east(REALM_COORD, 3));
    grant(d, home, WHEAT, 2 * step_wheat());
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let step: u64 = stamina.stamina_travel_stamina_cost.into();
    let full: u64 = stamina.stamina_knight_max.into();
    assert!(execute_in_game(d, home.game_id, march(id, 1), RESTED_AT));
    assert!(execute_in_game(d, home.game_id, march(id, 1), RESTED_AT + step - 1));
    assert_eq!(army(d, home, id).troops.stamina.inline().amount, full - step - 1);
}

#[test]
fn an_army_does_not_march_onto_a_tile_nobody_has_explored() {
    let (d, home, id) = blitz_army();
    grant(d, home, WHEAT, step_wheat());
    assert!(!execute_in_game(d, home.game_id, march(id, 1), RESTED_AT));
    assert_eq!(army(d, home, id).coord, step_east(REALM_COORD, 1));
    assert_eq!(wheat(d, home), step_wheat());
}

#[test]
fn an_army_does_not_march_without_wheat() {
    let (d, home, id) = blitz_army();
    reveal(d, home, step_east(REALM_COORD, 2));
    assert!(!execute_in_game(d, home.game_id, march(id, 1), RESTED_AT));
    assert_eq!(army(d, home, id).coord, step_east(REALM_COORD, 1));
}

#[test]
fn an_army_does_not_leave_the_map() {
    let (d, home, id) = blitz_army();
    let center = super::map_center(d.games, home.game_id);
    let edge = crate::geometry::neighbor_at_distance(center, WEST, crate::balance::map::EDGE_STEPS);
    let key = ExplorerKey { game_id: home.game_id, explorer_id: id };
    reveal(d, home, edge);
    snforge_std::interact_with_state(
        d.games,
        || {
            let mut explorer = crate::logic::troops::explorer(key).unwrap();
            crate::logic::map::MapState::vacate(crate::geometry::tile_key(home.game_id, explorer.coord), id);
            explorer.coord = edge;
            crate::logic::map::MapState::occupy(
                crate::geometry::tile_key(home.game_id, edge), id, crate::troops::explorer_occupier(explorer), false,
            );
        },
    );
    assert_eq!(army(d, home, id).coord, edge);
    grant(d, home, WHEAT, 100 * step_wheat());
    let out = Command::Explore(Explore { explorer_id: id, direction: WEST });
    let mut spy = snforge_std::spy_events();
    assert!(!execute_in_game(d, home.game_id, out, RESTED_AT));
    assert_eq!(super::play_fixture::rejection(ref spy, d.games).reason, "edge of the map");
    let along = Command::Explore(Explore { explorer_id: id, direction: EAST });
    assert!(execute_in_game(d, home.game_id, along, RESTED_AT));
}
