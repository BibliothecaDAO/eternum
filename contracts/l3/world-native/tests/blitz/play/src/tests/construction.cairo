pub use world_test_support::tests::building_commands::*;
use crate::buildings::{BuildingRule, BuildingRuleKey, IBuildingRulesDispatcher, IBuildingRulesDispatcherTrait};
use crate::logic::blitz::base::PlaceBuildings;
use crate::resources::{ESSENCE, LABOR, WHEAT};
use super::fixture::{WOOD, blitz_realm, raise_castle, rival_realm, second_realm};
use super::play_fixture::FIXTURE_START;
use super::resource_commands::{execute_in_game, grant};
use super::unlimited_production::settle;

const COPPER_MINE: u8 = 6;
const LUMBER_MILL: u8 = 5;
const NOW: u64 = FIXTURE_START + 40;
const PLENTY: u128 = 1000000 * crate::rules::RESOURCE_PRECISION;
const FROM_THE_SETTLEMENT: [u8; 7] = [37, 38, 25, 5, 28, 31, 34];
const MATERIAL_MINES: [u8; 3] = [13, 7, 9];
const CASTLE: Coord = Coord { alt: false, x: 10, y: 10 };

pub fn place(realm: ResourceKey, category: u8, places: Span<Coord>) -> Command {
    Command::PlaceBuildings(PlaceBuildings { structure_id: realm.entity_id, category, places })
}

fn around(count: u8) -> Span<Coord> {
    let mut places = array![];
    for direction in 0..count {
        places.append(crate::geometry::neighbor(CASTLE, direction));
    }
    places.span()
}

fn rule(d: super::Deployment, home: ResourceKey, category: u8) -> BuildingRule {
    IBuildingRulesDispatcher { contract_address: d.games }
        .building_rule(BuildingRuleKey { game_id: home.game_id, category })
}

fn mill_price(d: super::Deployment, home: ResourceKey) -> u128 {
    *rule(d, home, LUMBER_MILL).simple_cost.at(0).amount
}

fn wood_rate() -> u64 {
    crate::logic::resources::rule(WOOD).realm_rate
}

fn funded_realm() -> (super::Deployment, ResourceKey) {
    let (d, home) = blitz_realm();
    for resource in array![LABOR, WHEAT, WOOD] {
        grant(d, home, resource, PLENTY);
    }
    (d, home)
}

fn mill_world(mills: u8, labor: u128) -> (super::Deployment, ResourceKey) {
    let (d, home) = blitz_realm();
    grant(d, home, LABOR, labor);
    assert!(execute_in_game(d, home.game_id, place(home, LUMBER_MILL, around(mills)), NOW));
    (d, home)
}

fn count_the_castle(d: super::Deployment, home: ResourceKey) {
    let mut counts: crate::buildings::StructureBuildings = Default::default();
    crate::buildings::change_count(ref counts, crate::research::WORKSHOP, true);
    let realm = array![home.game_id.into(), home.entity_id.into()].span();
    set_fixture(d.games, selector!("buildings"), selector!("structure_buildings"), realm, counts);
}

fn standing(d: super::Deployment, home: ResourceKey, coord: Coord) -> Option<u8> {
    IStructureOperationsDispatcher { contract_address: d.games }
        .building(
            BuildingKey { game_id: home.game_id, structure_id: home.entity_id, inner_col: coord.x, inner_row: coord.y },
        )
        .map(|building| building.category)
}

#[test]
fn one_order_places_several_buildings_for_the_price_of_each_copy() {
    let (d, home) = blitz_realm();
    let price = mill_price(d, home);
    let three = 3 * price + price * (1 + 4) / 10;
    grant(d, home, LABOR, three);
    assert!(execute_in_game(d, home.game_id, place(home, LUMBER_MILL, around(3)), NOW));
    assert_eq!(balance(d, home, LABOR), 0);
    assert_eq!(rate(d, home, WOOD), 3 * wood_rate());
    for coord in around(3) {
        assert_eq!(standing(d, home, *coord), Some(LUMBER_MILL));
    }
}

#[test]
fn several_buildings_in_one_order_cost_what_they_cost_one_by_one() {
    let funds = 1000000 * crate::rules::RESOURCE_PRECISION;
    let (together, home) = mill_world(3, funds);
    let (apart, other) = mill_world(1, funds);
    for index in 1_u32..3 {
        let one = array![*around(3).at(index)].span();
        assert!(execute_in_game(apart, other.game_id, place(other, LUMBER_MILL, one), NOW));
    }
    assert_eq!(balance(apart, other, LABOR), balance(together, home, LABOR));
    assert_eq!(rate(apart, other, WOOD), rate(together, home, WOOD));
}

#[test]
fn a_settlement_places_each_of_its_seven_and_nothing_else() {
    for category in FROM_THE_SETTLEMENT.span() {
        let (d, home) = funded_realm();
        count_the_castle(d, home);
        assert!(execute_in_game(d, home.game_id, place(home, *category, around(1)), NOW));
        assert_eq!(standing(d, home, *around(1).at(0)), Some(*category));
    }
    let (d, home) = funded_realm();
    raise_castle(d, home, 3);
    assert!(!execute_in_game(d, home.game_id, place(home, COPPER_MINE, around(1)), NOW));
}

#[test]
fn a_material_mine_waits_for_the_city() {
    for category in MATERIAL_MINES.span() {
        let (d, home) = funded_realm();
        assert!(!execute_in_game(d, home.game_id, place(home, *category, around(1)), NOW));
        raise_castle(d, home, CITY);
        assert!(execute_in_game(d, home.game_id, place(home, *category, around(1)), NOW));
        assert_eq!(standing(d, home, *around(1).at(0)), Some(*category));
    }
}

#[test]
fn a_building_takes_wheat_wood_and_labor_and_a_farm_or_a_mill_labor_alone() {
    let (d, home) = blitz_realm();
    let price = rule(d, home, BARRACKS).simple_cost;
    assert_eq!(price.len(), 3);
    for part in price {
        grant(d, home, *part.resource_type, *part.amount);
    }
    assert!(execute_in_game(d, home.game_id, place(home, BARRACKS, around(1)), NOW));
    for resource in array![WHEAT, WOOD, LABOR] {
        assert_eq!(balance(d, home, resource), 0);
    }
    for category in array![37, LUMBER_MILL] {
        let price = rule(d, home, category).simple_cost;
        assert_eq!(price.len(), 1);
        assert_eq!(*price.at(0).resource_type, LABOR);
    }
}

#[test]
fn the_castle_is_not_a_copy_of_the_first_workshop() {
    let (d, home) = blitz_realm();
    count_the_castle(d, home);
    for part in rule(d, home, crate::research::WORKSHOP).simple_cost {
        grant(d, home, *part.resource_type, *part.amount);
    }
    assert!(execute_in_game(d, home.game_id, place(home, crate::research::WORKSHOP, around(1)), NOW));
    for resource in array![WHEAT, WOOD, LABOR] {
        assert_eq!(balance(d, home, resource), 0);
    }
}

#[test]
fn an_order_with_one_bad_place_builds_and_pays_nothing() {
    let funds = 1000000 * crate::rules::RESOURCE_PRECISION;
    let (d, home) = blitz_realm();
    grant(d, home, LABOR, funds);
    let first = *around(1).at(0);
    let far = crate::geometry::neighbor(first, 0);
    for places in array![
        array![first, CASTLE].span(), array![first, far].span(), array![first, first].span(), array![].span(),
        array![first, Coord { alt: true, x: 9, y: 10 }].span(),
    ] {
        assert!(!execute_in_game(d, home.game_id, place(home, LUMBER_MILL, places), NOW));
        assert_eq!(standing(d, home, first), None);
        assert_eq!(balance(d, home, LABOR), funds);
        assert_eq!(rate(d, home, WOOD), 0);
    }
}

#[test]
fn an_order_the_stock_cannot_pay_builds_nothing() {
    let (d, home) = blitz_realm();
    grant(d, home, LABOR, 2 * mill_price(d, home));
    assert!(!execute_in_game(d, home.game_id, place(home, LUMBER_MILL, around(2)), NOW));
    assert_eq!(standing(d, home, *around(1).at(0)), None);
    assert_eq!(rate(d, home, WOOD), 0);
}

#[test]
fn a_player_does_not_build_in_the_realm_of_another() {
    let (d, home) = blitz_realm();
    let (_, rival_home) = rival_realm(d, home);
    grant(d, home, LABOR, 1000000 * crate::rules::RESOURCE_PRECISION);
    assert!(!execute_in_game(d, home.game_id, place(rival_home, LUMBER_MILL, around(1)), NOW));
    assert_eq!(standing(d, rival_home, *around(1).at(0)), None);
}

#[test]
fn a_building_never_stops() {
    let (d, home) = mill_world(1, 1000000 * crate::rules::RESOURCE_PRECISION);
    let days: u64 = 30 * 86400;
    let production = settle(d, home, WOOD, NOW + days);
    assert_eq!(balance(d, home, WOOD), Into::<u64, u128>::into(wood_rate()) * days.into());
    assert_eq!(production.output_amount_left, crate::resources::UNLIMITED_OUTPUT);
}

#[test]
fn the_buildings_of_two_realms_fill_one_stock() {
    let (d, home) = mill_world(1, 1000000 * crate::rules::RESOURCE_PRECISION);
    let second = second_realm(d, home, d.actor);
    let before = balance(d, home, LABOR);
    assert!(execute_in_game(d, home.game_id, place(second, LUMBER_MILL, around(1)), NOW));
    assert_eq!(before - balance(d, home, LABOR), mill_price(d, home));
    assert_eq!(rate(d, home, WOOD), 2 * wood_rate());
    assert_eq!(super::resource_commands::store_of(d, second), super::resource_commands::store_of(d, home));
}

#[test]
fn a_destroyed_building_stops_its_rate_without_a_refund() {
    let (d, home) = mill_world(2, 1000000 * crate::rules::RESOURCE_PRECISION);
    let paid = balance(d, home, LABOR);
    assert!(execute_in_game(d, home.game_id, Command::DestroyBuilding(change(home)), NOW + 60));
    assert_eq!(rate(d, home, WOOD), wood_rate());
    assert_eq!(standing(d, home, Coord { alt: false, x: 11, y: 10 }), None);
    assert_eq!(balance(d, home, LABOR), paid);
}

const IRONWOOD_GROVE: u8 = 7;
const HARTWOOD_SANCTUM: u8 = 17;
const IRONWOOD: u8 = 5;
const HARTWOOD: u8 = 15;
const CITY: u8 = 1;
const KINGDOM: u8 = 2;

fn raise(realm: ResourceKey, coord: Coord) -> Command {
    Command::RaiseBuilding(ChangeBuilding { structure_id: realm.entity_id, coord })
}

fn raise_price(d: super::Deployment, home: ResourceKey, category: u8) -> u128 {
    *rule(d, home, category).complex_cost.at(0).amount
}

fn realm_rate(resource: u8) -> u64 {
    crate::logic::resources::rule(resource).realm_rate
}

fn mine_world(mines: u8) -> (super::Deployment, ResourceKey) {
    let (d, home) = funded_realm();
    raise_castle(d, home, CITY);
    assert!(execute_in_game(d, home.game_id, place(home, IRONWOOD_GROVE, around(mines)), NOW));
    (d, home)
}

#[test]
fn a_raised_building_makes_its_own_levels_good_and_no_more_of_the_one_before() {
    let (d, home) = mine_world(2);
    raise_castle(d, home, KINGDOM);
    grant(d, home, ESSENCE, raise_price(d, home, HARTWOOD_SANCTUM));
    let mine = *around(1).at(0);
    assert!(execute_in_game(d, home.game_id, raise(home, mine), NOW));
    assert_eq!(standing(d, home, mine), Some(HARTWOOD_SANCTUM));
    assert_eq!(balance(d, home, ESSENCE), 0);
    assert_eq!(rate(d, home, IRONWOOD), realm_rate(IRONWOOD));
    assert_eq!(rate(d, home, HARTWOOD), realm_rate(HARTWOOD));
}

#[test]
fn the_castle_opens_each_level() {
    let (d, home) = mine_world(1);
    grant(d, home, ESSENCE, PLENTY);
    let mine = *around(1).at(0);
    assert!(!execute_in_game(d, home.game_id, raise(home, mine), NOW));
    raise_castle(d, home, KINGDOM);
    assert!(execute_in_game(d, home.game_id, raise(home, mine), NOW));
    assert_eq!(standing(d, home, mine), Some(HARTWOOD_SANCTUM));
    raise_castle(d, home, 3);
    assert!(!execute_in_game(d, home.game_id, raise(home, mine), NOW));
}

#[test]
fn a_raised_building_still_counts_as_a_copy_for_the_next_price() {
    let (d, home) = mine_world(2);
    raise_castle(d, home, KINGDOM);
    grant(d, home, ESSENCE, raise_price(d, home, HARTWOOD_SANCTUM));
    assert!(execute_in_game(d, home.game_id, raise(home, *around(1).at(0)), NOW));
    let before = balance(d, home, WOOD);
    assert!(execute_in_game(d, home.game_id, place(home, IRONWOOD_GROVE, array![*around(3).at(2)].span()), NOW));
    let mut wood = 0;
    for part in rule(d, home, IRONWOOD_GROVE).simple_cost {
        if *part.resource_type == WOOD {
            wood = *part.amount;
        }
    }
    assert_eq!(before - balance(d, home, WOOD), wood + 4 * wood / 10);
}

#[test]
fn a_building_without_the_essence_or_without_a_next_level_stays_as_it_is() {
    let (d, home) = mine_world(1);
    raise_castle(d, home, KINGDOM);
    let mine = *around(1).at(0);
    assert!(!execute_in_game(d, home.game_id, raise(home, mine), NOW));
    assert_eq!(standing(d, home, mine), Some(IRONWOOD_GROVE));
    assert_eq!(rate(d, home, IRONWOOD), realm_rate(IRONWOOD));
    let mill = *around(2).at(1);
    assert!(execute_in_game(d, home.game_id, place(home, LUMBER_MILL, array![mill].span()), NOW));
    grant(d, home, ESSENCE, PLENTY);
    assert!(!execute_in_game(d, home.game_id, raise(home, mill), NOW));
    assert!(!execute_in_game(d, home.game_id, raise(home, *around(3).at(2)), NOW));
}

const BARRACKS: u8 = 28;
const KNIGHTS: u8 = 26;
const SENTINELS: u8 = 27;
const DREADKNIGHTS: u8 = 28;
const EMPIRE: u8 = 3;

fn barracks_world(barracks: u8, raised: u8) -> (super::Deployment, ResourceKey) {
    let (d, home) = funded_realm();
    grant(d, home, ESSENCE, PLENTY);
    assert!(execute_in_game(d, home.game_id, place(home, BARRACKS, around(barracks)), NOW));
    raise_castle(d, home, EMPIRE);
    for coord in around(raised) {
        assert!(execute_in_game(d, home.game_id, raise(home, *coord), NOW));
    }
    (d, home)
}

fn order(home: ResourceKey, troop: u8, cycles: u128) -> Command {
    Command::BurnResourceForResourceProduction(
        crate::production::RefillProduction {
            structure_id: home.entity_id, resource_types: array![troop].span(), amounts: array![cycles].span(),
        },
    )
}

fn recipe_of(d: super::Deployment, home: ResourceKey, troop: u8) -> crate::production::ProductionRecipe {
    crate::production::IProductionRulesDispatcherTrait::production_recipe(
        crate::production::IProductionRulesDispatcher { contract_address: d.games },
        crate::production::RecipeKey { game_id: home.game_id, resource_type: troop },
    )
}

fn fund_order(d: super::Deployment, home: ResourceKey, troop: u8, cycles: u128) {
    for input in recipe_of(d, home, troop).complex_inputs {
        super::resource_commands::stock(d, home, *input.resource_type, *input.amount * cycles);
    }
}

#[test]
fn an_order_takes_two_troops_for_one_and_stops_when_it_is_made() {
    let (d, home) = barracks_world(1, 1);
    fund_order(d, home, SENTINELS, 6);
    let recipe = recipe_of(d, home, SENTINELS);
    let ordered = 6 * recipe.complex_output.into();
    assert_eq!(balance(d, home, KNIGHTS), 2 * ordered);
    assert!(execute_in_game(d, home.game_id, order(home, SENTINELS, 6), NOW));
    for input in recipe.complex_inputs {
        assert_eq!(balance(d, home, *input.resource_type), 0);
    }
    let rate: u128 = crate::logic::resources::rule(SENTINELS).realm_rate.into();
    let running = settle(d, home, SENTINELS, NOW + 2);
    assert_eq!(balance(d, home, SENTINELS), 2 * rate);
    assert_eq!(running.output_amount_left, ordered - 2 * rate);
    let done = settle(d, home, SENTINELS, NOW + 86400);
    assert_eq!(balance(d, home, SENTINELS), ordered);
    assert_eq!(done.output_amount_left, 0);
}

#[test]
fn a_raised_army_building_makes_nothing_before_an_order() {
    let (d, home) = barracks_world(1, 1);
    settle(d, home, SENTINELS, NOW + 86400);
    assert_eq!(balance(d, home, SENTINELS), 0);
    assert_eq!(rate(d, home, KNIGHTS), 0);
}

#[test]
fn two_buildings_work_on_one_order_and_a_new_order_adds_to_it() {
    let (d, home) = barracks_world(2, 2);
    fund_order(d, home, SENTINELS, 12);
    assert!(execute_in_game(d, home.game_id, order(home, SENTINELS, 6), NOW));
    assert!(execute_in_game(d, home.game_id, order(home, SENTINELS, 6), NOW));
    let rate: u128 = crate::logic::resources::rule(SENTINELS).realm_rate.into();
    let running = settle(d, home, SENTINELS, NOW + 3);
    assert_eq!(balance(d, home, SENTINELS), 3 * 2 * rate);
    let ordered = 12 * recipe_of(d, home, SENTINELS).complex_output.into();
    assert_eq!(running.output_amount_left, ordered - 3 * 2 * rate);
}

#[test]
fn an_order_without_its_building_or_its_price_takes_nothing() {
    let (d, home) = barracks_world(1, 0);
    fund_order(d, home, SENTINELS, 6);
    let knights = balance(d, home, KNIGHTS);
    assert!(!execute_in_game(d, home.game_id, order(home, SENTINELS, 6), NOW));
    assert!(execute_in_game(d, home.game_id, raise(home, *around(1).at(0)), NOW));
    assert!(!execute_in_game(d, home.game_id, order(home, SENTINELS, 1000000), NOW));
    assert!(!execute_in_game(d, home.game_id, order(home, KNIGHTS, 6), NOW));
    assert_eq!(balance(d, home, KNIGHTS), knights);
    assert!(execute_in_game(d, home.game_id, order(home, SENTINELS, 6), NOW));
}

#[test]
fn a_third_level_army_building_waits_for_the_empire() {
    let (d, home) = funded_realm();
    grant(d, home, ESSENCE, PLENTY);
    let barracks = *around(1).at(0);
    assert!(execute_in_game(d, home.game_id, place(home, BARRACKS, around(1)), NOW));
    assert!(!execute_in_game(d, home.game_id, raise(home, barracks), NOW));
    raise_castle(d, home, CITY);
    assert!(execute_in_game(d, home.game_id, raise(home, barracks), NOW));
    raise_castle(d, home, KINGDOM);
    assert!(!execute_in_game(d, home.game_id, raise(home, barracks), NOW));
    raise_castle(d, home, EMPIRE);
    assert!(execute_in_game(d, home.game_id, raise(home, barracks), NOW));
    fund_order(d, home, DREADKNIGHTS, 1);
    assert!(execute_in_game(d, home.game_id, order(home, DREADKNIGHTS, 1), NOW));
    settle(d, home, DREADKNIGHTS, NOW + 86400);
    assert_eq!(balance(d, home, DREADKNIGHTS), recipe_of(d, home, DREADKNIGHTS).complex_output.into());
}
