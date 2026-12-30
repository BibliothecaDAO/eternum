use starknet::storage::StorageMapReadAccess;
pub use world_test_support::tests::troop_management::*;
use crate::map::TileOccupancy;
use crate::troops::Coord;
use super::fixture::{EAST, RESTED_AT, found_realm, place, seated_pair};
use super::play_fixture::{TestAction, play};
use super::resource_commands::{assert_executes, execute_in_game};

const GREAT: u32 = 0;
const OUTER: u32 = 1;

fn site(d: super::Deployment, game_id: u32, index: u32) -> Coord {
    place(d, game_id, *crate::balance::map::HYPERSTRUCTURE_PLACES.span().at(index))
}

fn key_of(game_id: u32, index: u32) -> ResourceKey {
    ResourceKey { game_id, entity_id: (crate::entity_ids::MAX_HOME_NAMESPACE - index).into() }
}

fn occupier(d: super::Deployment, game_id: u32, coord: Coord) -> Option<TileOccupancy> {
    snforge_std::interact_with_state(
        d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)),
    )
}

#[test]
fn the_map_shows_every_hyperstructure_and_fixed_camp_from_the_start() {
    let (d, game_id, _) = seated_pair();
    for index in 0..crate::balance::map::HYPERSTRUCTURE_PLACES.span().len() {
        assert_eq!(
            occupier(d, game_id, site(d, game_id, index)).unwrap().category, crate::taxonomy::HYPERSTRUCTURE_OCCUPIER,
        );
    }
    for camp in crate::balance::map::CAMP_PLACES.span() {
        assert_eq!(occupier(d, game_id, place(d, game_id, *camp)).unwrap().category, crate::taxonomy::CAMP_OCCUPIER);
    }
}

#[test]
fn a_hyperstructure_starts_unowned_behind_three_heavy_guards() {
    let (d, game_id, _) = seated_pair();
    let coord = site(d, game_id, GREAT);
    let key = key_of(game_id, GREAT);
    let hyperstructure = IStructureOperationsDispatcher { contract_address: d.games }.structure(key).unwrap();
    assert_eq!(hyperstructure.base.category, crate::taxonomy::HYPERSTRUCTURE_CATEGORY);
    assert!(hyperstructure.owner == 0.try_into().unwrap(), "a hyperstructure starts with no owner");
    assert_eq!(
        occupier(d, game_id, coord),
        Some(
            TileOccupancy {
                entity_id: key.entity_id, category: crate::taxonomy::HYPERSTRUCTURE_OCCUPIER, is_structure: true,
            },
        ),
    );
    let guards = IGuardsDispatcher { contract_address: d.games };
    let expected = array![TroopType::Paladin, TroopType::Knight, TroopType::Archer];
    for slot in 0..3_u8 {
        let guard = guards.guard(GuardKey { game_id, structure_id: key.entity_id, slot });
        assert_eq!(guard.troops.category, *expected.at(slot.into()));
        assert_eq!(guard.troops.tier, TroopTier::T2);
        assert!(guard.troops.count >= 1499 * RESOURCE_PRECISION, "a hyperstructure guard is heavy");
    }
    assert_eq!(guards.guard(GuardKey { game_id, structure_id: key.entity_id, slot: 3 }).troops.count, 0);
}

const WEST: u8 = 3;
const HELD: u64 = 1000;
const POINT: u128 = 1000000;

fn player_points(d: super::Deployment, game_id: u32, player: starknet::ContractAddress) -> u128 {
    snforge_std::interact_with_state(d.games, || crate::state::read().season.player_points.read((game_id, player)))
}

fn attack(army: u64, target: ResourceKey) -> super::Command {
    super::Command::BattleGuard(crate::commands::Battle { attacker_id: army, defender_id: target.entity_id })
}

pub fn west_of(coord: Coord, steps: u32) -> Coord {
    let mut at = coord;
    for _ in 0..steps {
        at = crate::geometry::neighbor(at, WEST);
    }
    at
}

fn east_of(coord: Coord, steps: u32) -> Coord {
    super::fixture::step_east(coord, steps)
}

fn unguarded_hyperstructure(index: u32) -> (super::Deployment, u32, starknet::ContractAddress, ResourceKey, Coord) {
    let (d, game_id, rival) = seated_pair();
    let coord = site(d, game_id, index);
    let key = key_of(game_id, index);
    snforge_std::interact_with_state(d.games, || crate::logic::guards::GuardState::reset(key));
    (d, game_id, rival, key, coord)
}

pub fn army_beside(
    d: super::Deployment, game_id: u32, owner: starknet::ContractAddress, realm_id: u64, realm: Coord, toward: u8,
) -> u64 {
    let home = ResourceKey { game_id, entity_id: realm_id };
    found_realm(d, home, owner, realm);
    super::fixture::raise(d, owner, home, TroopType::Knight, 0, 100, toward)
}

#[test]
fn an_army_takes_a_hyperstructure_and_scores_the_hyperstructure_claim() {
    let (d, game_id, _, key, coord) = unguarded_hyperstructure(OUTER);
    let army = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    let before = player_points(d, game_id, d.actor);
    assert_executes(d, game_id, attack(army, key), RESTED_AT);
    assert!(IStructureOperationsDispatcher { contract_address: d.games }.structure(key).unwrap().owner == d.actor);
    assert_eq!(player_points(d, game_id, d.actor) - before, crate::balance::points::HYPERSTRUCTURE_CAPTURE_POINTS);
}

fn points_of_a_held_second(index: u32) -> u128 {
    let (d, game_id, rival, key, coord) = unguarded_hyperstructure(index);
    let mine = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    let theirs = army_beside(d, game_id, rival, 101, east_of(coord, 2), WEST);
    assert_executes(d, game_id, attack(mine, key), RESTED_AT);
    let held = player_points(d, game_id, d.actor);
    assert!(
        play(d.games, TestAction { game_id, actor: rival, command: attack(theirs, key) }, 987654321, RESTED_AT + HELD),
    );
    assert!(IStructureOperationsDispatcher { contract_address: d.games }.structure(key).unwrap().owner == rival);
    (player_points(d, game_id, d.actor) - held) / HELD.into()
}

fn paid_row(key: ResourceKey, until: u64) -> (Span<felt252>, Span<felt252>) {
    (array![key.game_id.into(), key.entity_id.into()].span(), array![until.into()].span())
}

#[test]
fn each_capture_of_a_hyperstructure_publishes_up_to_when_its_holders_are_paid() {
    let (d, game_id, rival, key, coord) = unguarded_hyperstructure(OUTER);
    let mine = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    let theirs = army_beside(d, game_id, rival, 101, east_of(coord, 2), WEST);
    let mut spy = snforge_std::spy_events();
    assert_executes(d, game_id, attack(mine, key), RESTED_AT);
    assert!(
        play(d.games, TestAction { game_id, actor: rival, command: attack(theirs, key) }, 987654321, RESTED_AT + HELD),
    );
    assert_eq!(
        super::exploration::rows(ref spy, d.games, 'HyperstructurePaid'),
        array![paid_row(key, RESTED_AT), paid_row(key, RESTED_AT + HELD)],
    );
}

#[test]
fn taking_a_camp_publishes_no_paid_hyperstructure() {
    let (d, home, army, camp) = super::capture::explore_to(crate::discovery::Discovery::Camp);
    super::capture::leave_one_troop(d, camp);
    let mut spy = snforge_std::spy_events();
    assert_executes(d, home.game_id, super::capture::attack(army, camp), RESTED_AT);
    assert_eq!(super::exploration::rows(ref spy, d.games, 'HyperstructurePaid'), array![]);
}

#[test]
fn a_hyperstructure_pays_its_holder_its_points_a_second_and_the_great_one_the_most() {
    let (outer, great) = (crate::balance::map::BORDER_POINTS_PER_SECOND, crate::balance::map::CENTER_POINTS_PER_SECOND);
    assert!(great > outer);
    assert_eq!(points_of_a_held_second(OUTER), outer.into());
    assert_eq!(points_of_a_held_second(GREAT), great.into());
}

#[test]
fn settling_the_game_pays_the_holder_up_to_the_end_and_settles_it() {
    let (d, game_id, _rival, key, coord) = unguarded_hyperstructure(OUTER);
    let mine = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    assert_executes(d, game_id, attack(mine, key), RESTED_AT);
    let held = player_points(d, game_id, d.actor);
    let end_at = game(d, game_id).end_at;
    assert!(!execute_in_game(d, game_id, super::Command::MarkGameSettled(()), end_at - 1));
    assert_executes(d, game_id, super::Command::MarkGameSettled(()), end_at + 600);
    assert_eq!(player_points(d, game_id, d.actor) - held, (end_at - RESTED_AT).into() * POINT);
    assert!(game(d, game_id).settled, "a settled Blitz game is marked settled");
}

#[test]
fn the_settled_holder_ranks_first_in_the_game_result() {
    let (d, game_id, rival, key, coord) = unguarded_hyperstructure(OUTER);
    let mine = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    assert_executes(d, game_id, attack(mine, key), RESTED_AT);
    super::results::settle(d, game_id);
    let players = array![
        crate::logic::blitz::results::RankedPlayer { wallet: d.actor, rank: 1 },
        crate::logic::blitz::results::RankedPlayer { wallet: rival, rank: 2 },
    ]
        .span();
    assert_eq!(
        super::results::result(d, game_id),
        crate::logic::blitz::results::BlitzResult {
            players, complete: true, commitment: super::results::commitment(d, game_id, players),
        },
    );
}

fn game(d: super::Deployment, game_id: u32) -> crate::game::GameRegistry {
    snforge_std::interact_with_state(d.games, || crate::logic::game::game(game_id))
}

fn second_of_the_win(held: u128) -> u64 {
    let per_second: u128 = crate::balance::map::BORDER_POINTS_PER_SECOND.into();
    RESTED_AT + ((crate::balance::points::POINTS_TO_WIN - held + per_second - 1) / per_second).try_into().unwrap()
}

#[test]
fn counting_the_points_of_a_holder_at_the_points_to_win_ends_the_match_with_the_points_of_that_second() {
    let (d, game_id, _rival, key, coord) = unguarded_hyperstructure(OUTER);
    let mine = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    assert_executes(d, game_id, attack(mine, key), RESTED_AT);
    let won_at = second_of_the_win(player_points(d, game_id, d.actor));
    let clock_end = game(d, game_id).end_at;
    assert_executes(d, game_id, super::Command::CountPoints(()), won_at - 1);
    assert_eq!(game(d, game_id).end_at, clock_end);
    assert_executes(d, game_id, super::Command::CountPoints(()), won_at);
    assert_eq!(game(d, game_id).end_at, won_at);
    assert!(!execute_in_game(d, game_id, super::Command::CountPoints(()), won_at + 1));
    let points = player_points(d, game_id, d.actor);
    assert_executes(d, game_id, super::Command::MarkGameSettled(()), won_at + 600);
    assert_eq!(player_points(d, game_id, d.actor), points);
}

#[test]
fn a_capture_that_pays_the_holder_to_the_points_to_win_ends_the_match_at_that_second() {
    let (d, game_id, rival, key, coord) = unguarded_hyperstructure(OUTER);
    let mine = army_beside(d, game_id, d.actor, 100, west_of(coord, 2), EAST);
    let theirs = army_beside(d, game_id, rival, 101, east_of(coord, 2), WEST);
    assert_executes(d, game_id, attack(mine, key), RESTED_AT);
    let won_at = second_of_the_win(player_points(d, game_id, d.actor));
    assert!(play(d.games, TestAction { game_id, actor: rival, command: attack(theirs, key) }, 987654321, won_at));
    assert!(player_points(d, game_id, d.actor) >= crate::balance::points::POINTS_TO_WIN);
    assert_eq!(game(d, game_id).end_at, won_at);
}
