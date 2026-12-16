pub use world_test_support::tests::troop_management::*;
use crate::commands::Explore;
use crate::troops::Coord;
use super::building_commands::balance;
use super::fixture::{ARMY_UNITS, EAST, GRASSLAND, REALM_COORD, RESTED_AT, blitz_army, step_east};
use super::resource_commands::{execute_in_game, grant};

const FISH: u8 = 36;
const WEST: u8 = 3;

fn fish(d: super::Deployment, home: ResourceKey) -> u128 {
    balance(d, home, FISH)
}

fn army(d: super::Deployment, home: ResourceKey, id: u64) -> ExplorerTroops {
    GameState { contract_address: d.games }
        .resolved_explorer(ExplorerKey { game_id: home.game_id, explorer_id: id })
        .unwrap()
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

fn step_fish() -> u128 {
    crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_travel_fish_cost.into() * ARMY_UNITS
}

#[test]
fn an_army_marches_over_revealed_tiles_for_stamina_and_fish_each_step() {
    let (d, home, id) = blitz_army();
    reveal(d, home, step_east(REALM_COORD, 2));
    reveal(d, home, step_east(REALM_COORD, 3));
    grant(d, home, FISH, 2 * step_fish());
    assert!(execute_in_game(d, home.game_id, march(id, 2), RESTED_AT));
    let marched = army(d, home, id);
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    assert_eq!(marched.coord, step_east(REALM_COORD, 3));
    assert_eq!(
        marched.troops.stamina.inline().amount,
        Into::<u16, u64>::into(stamina.stamina_knight_max) - 2 * stamina.stamina_travel_stamina_cost.into(),
    );
    assert_eq!(fish(d, home), 0);
}

fn stamina_spent_on_a_step_of_open_land(category: crate::troops::TroopType) -> u64 {
    let (d, home) = super::fixture::blitz_realm();
    let id = super::fixture::raise(d, d.actor, home, category, 0, ARMY_UNITS, EAST);
    reveal(d, home, step_east(REALM_COORD, 2));
    grant(d, home, FISH, step_fish());
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let full: u64 = match category {
        crate::troops::TroopType::Knight => stamina.stamina_knight_max,
        crate::troops::TroopType::Paladin => stamina.stamina_paladin_max,
        crate::troops::TroopType::Archer => stamina.stamina_archer_max,
    }.into();
    assert!(execute_in_game(d, home.game_id, march(id, 1), RESTED_AT));
    full - army(d, home, id).troops.stamina.inline().amount
}

#[test]
fn open_land_costs_scouts_the_step_less_the_bonus_knights_the_step_and_archers_the_step_and_the_bonus() {
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let step: u64 = stamina.stamina_travel_stamina_cost.into();
    let bonus: u64 = stamina.stamina_bonus_value.into();
    assert!(bonus > 0);
    assert_eq!(stamina_spent_on_a_step_of_open_land(crate::troops::TroopType::Paladin), step - bonus);
    assert_eq!(stamina_spent_on_a_step_of_open_land(crate::troops::TroopType::Knight), step);
    assert_eq!(stamina_spent_on_a_step_of_open_land(crate::troops::TroopType::Archer), step + bonus);
}

#[test]
fn a_step_of_stamina_is_back_after_as_many_seconds() {
    let (d, home, id) = blitz_army();
    reveal(d, home, step_east(REALM_COORD, 2));
    reveal(d, home, step_east(REALM_COORD, 3));
    grant(d, home, FISH, 2 * step_fish());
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
    grant(d, home, FISH, step_fish());
    assert!(!execute_in_game(d, home.game_id, march(id, 1), RESTED_AT));
    assert_eq!(army(d, home, id).coord, step_east(REALM_COORD, 1));
    assert_eq!(fish(d, home), step_fish());
}

#[test]
fn an_army_does_not_march_without_fish() {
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
    grant(d, home, FISH, 100 * step_fish());
    let out = Command::Explore(Explore { explorer_id: id, direction: WEST });
    let mut spy = snforge_std::spy_events();
    assert!(!execute_in_game(d, home.game_id, out, RESTED_AT));
    assert_eq!(super::play_fixture::rejection(ref spy, d.games).reason, "edge of the map");
    let along = Command::Explore(Explore { explorer_id: id, direction: EAST });
    assert!(execute_in_game(d, home.game_id, along, RESTED_AT));
}

#[test]
fn a_blitz_army_holds_120_160_and_220_stamina_by_level() {
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let max = |tier| crate::stamina::StaminaImpl::max(crate::troops::TroopType::Paladin, tier, stamina);
    assert_eq!(max(crate::troops::TroopTier::T1), 120);
    assert_eq!(max(crate::troops::TroopTier::T2), 160);
    assert_eq!(max(crate::troops::TroopTier::T3), 220);
}
