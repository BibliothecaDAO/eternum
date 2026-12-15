use snforge_std::interact_with_state;
use starknet::ContractAddress;
pub use world_test_support::tests::troop_management::*;
use super::building_commands::{balance, rate};
use super::fixture::{blitz_game, blitz_game_from, place, record_roster, seated_pair};
use super::play_fixture::{FIXTURE_START, encode, fixture_params};
use super::resource_commands::{assert_executes, execute_in_game};
use super::unlimited_production::settle;

const NOW: u64 = FIXTURE_START + 40;
const MAIN: u64 = FIXTURE_START + 3600;

fn two_player_roster() -> (super::Deployment, u32, ContractAddress) {
    let (d, game_id) = blitz_game();
    let rival = super::deploy_player(d.games, 3);
    record_roster(d, game_id, array![d.actor, rival].span());
    (d, game_id, rival)
}

fn army_of(d: super::Deployment, game_id: u32, realm: u64) -> ExplorerTroops {
    let armies = IStructureOperationsDispatcher { contract_address: d.games }
        .home_armies(ResourceKey { game_id, entity_id: realm });
    assert_eq!(armies.len(), 1);
    GameState { contract_address: d.games }
        .resolved_explorer(ExplorerKey { game_id, explorer_id: *armies.at(0) })
        .unwrap()
}

#[test]
fn each_player_starts_on_a_place_of_the_map_with_one_guarded_realm_and_one_army_of_scouts() {
    let (d, game_id, rival) = seated_pair();
    let mut seated = array![];
    for index in 0..2_u32 {
        let seat = *crate::balance::map::REALM_PLACES.span().at(index);
        let realm: u64 = index.into() + 1;
        let home = ResourceKey { game_id, entity_id: realm };
        let record = IStructureOperationsDispatcher { contract_address: d.games }.structure(home).unwrap();
        assert_eq!(record.base.category, crate::taxonomy::REALM_CATEGORY);
        let coord = place(d, game_id, seat.place);
        let occupant = IMapLogicDispatcher { contract_address: d.games }
            .occupancy(crate::geometry::tile_key(game_id, coord))
            .unwrap();
        assert_eq!(occupant.entity_id, realm);
        let guard = IGuardsDispatcher { contract_address: d.games }
            .guard(GuardKey { game_id, structure_id: realm, slot: 0 });
        assert_eq!(guard.troops.category, TroopType::Paladin);
        assert_eq!(guard.troops.count, 1000 * RESOURCE_PRECISION);
        let army = army_of(d, game_id, realm);
        assert_eq!(army.troops.category, TroopType::Paladin);
        assert_eq!(army.troops.tier, TroopTier::T1);
        assert_eq!(army.troops.count, 100 * RESOURCE_PRECISION);
        assert_eq!(
            balance(d, home, crate::troops::troop_resource(TroopType::Paladin, 0)), 0, "no Scouts are left in stock",
        );
        assert!(crate::geometry::adjacent(army.coord, coord), "the army stands beside its realm");
        let center = super::map_center(d.games, game_id);
        assert_eq!(crate::geometry::distance(army.coord, center), crate::geometry::distance(coord, center) - 1);
        seated.append(record.owner);
    }
    let owner_of_third = snforge_std::interact_with_state(
        d.games, || crate::logic::structures::owner(ResourceKey { game_id, entity_id: 3 }),
    );
    assert!(owner_of_third == 0.try_into().unwrap(), "two players hold two realms");
    assert!(
        (*seated[0] == d.actor && *seated[1] == rival) || (*seated[0] == rival && *seated[1] == d.actor),
        "every roster player is seated once",
    );
}

#[test]
fn an_army_seated_before_the_main_start_has_its_thirty_stamina_at_the_main_start() {
    let (d, game_id) = blitz_game_from(
        crate::registrar::CreateGameParams { start_main_at: MAIN, ..fixture_params('blitz') },
    );
    record_roster(d, game_id, array![d.actor].span());
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    let stamina = army_of(d, game_id, 1).troops.stamina.inline();
    assert_eq!(stamina.amount, 30);
    assert_eq!(stamina.settled_at.into(), MAIN);
}

#[test]
#[should_panic(expected: "invalid roster")]
fn a_match_takes_no_more_players_than_the_map_has_places() {
    let (d, game_id) = blitz_game();
    let mut players = array![];
    for player in 0..crate::balance::map::REALM_PLACES.span().len() + 1 {
        let player: felt252 = player.into() + 1;
        players.append(player.try_into().unwrap());
    }
    record_roster(d, game_id, players.span());
}

#[test]
fn a_seated_roster_takes_no_further_seat() {
    let (d, game_id, _) = two_player_roster();
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    assert!(!execute_in_game(d, game_id, super::Command::SeatBlitzRoster(()), NOW));
}

fn roster_of(size: u32) -> (super::Deployment, u32) {
    let (d, game_id) = blitz_game();
    let mut players = array![d.actor];
    for index in 1..size {
        players.append(super::deploy_player(d.games, index.into() + 2));
    }
    record_roster(d, game_id, players.span());
    (d, game_id)
}

fn owner(d: super::Deployment, game_id: u32, entity_id: u64) -> ContractAddress {
    snforge_std::interact_with_state(d.games, || crate::logic::structures::owner(ResourceKey { game_id, entity_id }))
}

fn hyperstructures_on_the_map(d: super::Deployment, game_id: u32) -> u32 {
    let mut standing = 0;
    for site in crate::balance::map::HYPERSTRUCTURE_PLACES.span() {
        let tile = crate::geometry::tile_key(game_id, place(d, game_id, *site));
        if let Some(occupant) = (IMapLogicDispatcher { contract_address: d.games }.occupancy(tile)) {
            assert_eq!(occupant.category, crate::taxonomy::HYPERSTRUCTURE_OCCUPIER);
            standing += 1;
        }
    }
    standing
}

#[test]
fn a_match_of_one_player_gets_every_hyperstructure() {
    let (d, game_id) = roster_of(1);
    assert_eq!(hyperstructures_on_the_map(d, game_id), 0);
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    assert_eq!(hyperstructures_on_the_map(d, game_id), crate::balance::map::HYPERSTRUCTURE_PLACES.span().len());
}

#[test]
fn an_order_seats_four_players_and_the_last_one_places_the_hyperstructures() {
    let (d, game_id) = roster_of(5);
    let nobody = 0.try_into().unwrap();
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    assert!(owner(d, game_id, 4) != nobody && owner(d, game_id, 5) == nobody, "four players a seating order");
    assert_eq!(hyperstructures_on_the_map(d, game_id), 0);
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    assert!(owner(d, game_id, 5) != nobody, "the fifth player is seated");
    assert_eq!(hyperstructures_on_the_map(d, game_id), crate::balance::map::HYPERSTRUCTURE_PLACES.span().len());
}

#[test]
fn a_game_seating_its_roster_refuses_every_other_command() {
    let (d, game_id) = roster_of(5);
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    let name = SetEntityName { entity_id: 1, name: 'home' };
    super::assert_entry_refusal(d, game_id, 1, encode(super::Command::SetEntityName(name)), "roster not seated");
}

#[test]
#[should_panic(expected: "roster already recorded")]
fn a_game_records_its_roster_once() {
    let (d, game_id, rival) = two_player_roster();
    record_roster(d, game_id, array![rival].span());
}

#[test]
#[should_panic(expected: "duplicate roster player")]
fn a_roster_names_each_player_once() {
    let (d, game_id) = blitz_game();
    record_roster(d, game_id, array![d.actor, d.actor].span());
}

fn labor(d: super::Deployment, realm: ResourceKey) -> u128 {
    balance(d, realm, crate::resources::LABOR)
}

#[test]
fn each_players_realm_fills_a_stock_of_their_own() {
    let (d, game_id, rival) = two_player_roster();
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    let stock_of = |player| {
        interact_with_state(d.games, || crate::logic::stores::stock(game_id, player))
    };
    let (mine, theirs) = (stock_of(d.actor), stock_of(rival));
    assert!(mine != theirs, "each player has a stock of their own");
    let castle = crate::logic::resources::rule(crate::resources::LABOR).realm_rate;
    for realm in 1_u64..3 {
        let key = ResourceKey { game_id, entity_id: realm };
        let owner = interact_with_state(d.games, || crate::logic::structures::owner(key));
        let expected = if owner == d.actor {
            mine
        } else {
            theirs
        };
        assert_eq!(super::resource_commands::store_of(d, key), expected);
        assert_eq!(rate(d, key, crate::resources::LABOR), castle);
    }
}

#[test]
fn a_realm_seated_before_the_main_start_produces_from_the_main_start() {
    let (d, game_id) = blitz_game_from(
        crate::registrar::CreateGameParams { start_main_at: MAIN, ..fixture_params('blitz') },
    );
    record_roster(d, game_id, array![d.actor].span());
    assert_executes(d, game_id, super::Command::SeatBlitzRoster(()), NOW);
    let realm = ResourceKey { game_id, entity_id: 1 };
    let seated = labor(d, realm);
    settle(d, realm, crate::resources::LABOR, MAIN);
    assert_eq!(labor(d, realm), seated);
    let production = settle(d, realm, crate::resources::LABOR, MAIN + 600);
    assert_eq!(labor(d, realm), seated + 600 * production.production_rate.into());
}
