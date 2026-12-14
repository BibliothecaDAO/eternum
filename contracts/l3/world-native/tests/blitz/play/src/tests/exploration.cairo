use snforge_std::interact_with_state;
use starknet::storage::StorageMapReadAccess;
pub use world_test_support::tests::troop_management::*;
use crate::discovery::Discovery;
use crate::resources::LABOR;
use crate::troops::Coord;
use super::building_commands::balance;
use super::fixture::{ARMY_UNITS, EAST, REALM_COORD, RESTED_AT, blitz_army, blitz_realm, raise, step_east};
use super::registrar::explore_with_root;

const FISH: u8 = 36;
const ESSENCE: u8 = 38;

fn explore_fish() -> u128 {
    crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_explore_fish_cost.into() * ARMY_UNITS
}

pub fn find_root(game_id: u32, expected: Discovery, tiles_drawn: u32) -> u256 {
    let finds = crate::balance::map::FINDS.span();
    let mut left = array![];
    for find in finds {
        left.append(*find.count);
    }
    let dark = *crate::balance::map::DARK_TILES.span().at(0) - tiles_drawn;
    for sample in 0..10000_u64 {
        let raw_root: u256 = sample.into();
        let mut root = raw_root;
        let seed = crate::random::game_root(ref root, game_id);
        let found = match crate::logic::blitz::discovery::pick(left.span(), dark, seed) {
            Some(index) => *finds.at(index).discovery,
            None => Discovery::None,
        };
        if found == expected {
            return raw_root;
        }
    }
    panic!("no matching Blitz discovery root in bounded fixture search")
}

fn army(d: super::Deployment, home: ResourceKey, id: u64) -> ExplorerTroops {
    GameState { contract_address: d.games }.explorer(ExplorerKey { game_id: home.game_id, explorer_id: id }).unwrap()
}

fn map(d: super::Deployment) -> IMapLogicDispatcher {
    IMapLogicDispatcher { contract_address: d.games }
}

fn revealed(d: super::Deployment, game_id: u32, coord: Coord) -> bool {
    map(d)
        .tile(crate::geometry::tile_key(game_id, coord))
        .map(|tile| tile.data / crate::map::BIOME_SCALE % crate::map::BYTE_RANGE != 0)
        .unwrap_or(false)
}

pub fn site_at(d: super::Deployment, game_id: u32, coord: Coord) -> (ResourceKey, crate::structures::Structure) {
    let occupied = map(d).occupancy(crate::geometry::tile_key(game_id, coord)).expect('no site on the tile');
    assert!(occupied.is_structure);
    let key = ResourceKey { game_id, entity_id: occupied.entity_id };
    (key, IStructureOperationsDispatcher { contract_address: d.games }.structure(key).unwrap())
}

fn assert_light_guard(d: super::Deployment, site: ResourceKey) {
    let guard = interact_with_state(
        d.games,
        || crate::logic::guards::guard(GuardKey { game_id: site.game_id, structure_id: site.entity_id, slot: 0 }),
    );
    let limits = crate::balance::rules::TROOP_LIMIT_CONFIG;
    assert_eq!(guard.troops.tier, TroopTier::T1);
    assert!(guard.troops.count >= Into::<u16, u128>::into(limits.light_guard_lower_bound) * RESOURCE_PRECISION);
    assert!(guard.troops.count <= Into::<u16, u128>::into(limits.light_guard_upper_bound) * RESOURCE_PRECISION);
}

pub fn points(d: super::Deployment, game_id: u32) -> u128 {
    interact_with_state(d.games, || crate::state::read().season.player_points.read((game_id, d.actor)))
}

pub fn rows(
    ref spy: snforge_std::EventSpy, games: starknet::ContractAddress, model: felt252,
) -> Array<(Span<felt252>, Span<felt252>)> {
    let mut found = array![];
    for (_, event) in spy.get_events().emitted_by(games).events.span() {
        if *event.keys.at(0) == selector!("RowSet") && *event.keys.at(2) == model {
            let mut keys = event.keys.span().slice(1, event.keys.len() - 1);
            let mut data = event.data.span();
            let row: crate::events::RowSet = starknet::Event::deserialize(ref keys, ref data).unwrap();
            found.append((row.keys, row.values));
        }
    }
    found
}

pub fn points_row(game_id: u32, player: starknet::ContractAddress, points: u128) -> (Span<felt252>, Span<felt252>) {
    (array![game_id.into(), player.into()].span(), array![points.into()].span())
}

#[test]
fn an_army_steps_onto_the_tile_it_reveals_and_scores_nothing() {
    let (d, home, id) = blitz_army();
    grant(d, home, FISH, 2 * explore_fish());
    let first = find_root(home.game_id, Discovery::None, 0);
    let second = find_root(home.game_id, Discovery::None, 1);
    let mut spy = snforge_std::spy_events();
    assert!(explore_with_root(d, home.game_id, id, first, RESTED_AT));
    assert!(explore_with_root(d, home.game_id, id, second, RESTED_AT));
    assert_eq!(army(d, home, id).coord, step_east(REALM_COORD, 3));
    assert!(revealed(d, home.game_id, step_east(REALM_COORD, 3)));
    assert_eq!(balance(d, home, FISH), 0);
    assert_eq!(points(d, home.game_id), 0);
    assert_eq!(rows(ref spy, d.games, 'BlitzPoints'), array![]);
}

fn stamina_of_a_reveal(category: TroopType) -> u64 {
    let (d, home) = blitz_realm();
    let id = raise(d, d.actor, home, category, 0, ARMY_UNITS, EAST);
    grant(d, home, FISH, explore_fish());
    assert!(explore_with_root(d, home.game_id, id, find_root(home.game_id, Discovery::None, 0), RESTED_AT));
    let full: u64 = crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_knight_max.into();
    full - army(d, home, id).troops.stamina.inline().amount
}

#[test]
fn scouts_reveal_a_tile_for_half_the_stamina_of_knights() {
    assert_eq!(stamina_of_a_reveal(TroopType::Knight), 20);
    assert_eq!(stamina_of_a_reveal(TroopType::Paladin), 10);
}

fn paid_for_a_tile(units: u128) -> (u128, u128) {
    let (d, home, id) = super::fixture::blitz_army_of(0, units);
    grant(d, home, FISH, 2 * explore_fish() * units / ARMY_UNITS);
    let before = (balance(d, home, ESSENCE), balance(d, home, LABOR));
    assert!(explore_with_root(d, home.game_id, id, find_root(home.game_id, Discovery::None, 0), RESTED_AT));
    let (essence, labor) = before;
    (balance(d, home, ESSENCE) - essence, balance(d, home, LABOR) - labor)
}

#[test]
fn a_tile_pays_the_same_whatever_the_size_of_the_army() {
    let (essence, labor) = paid_for_a_tile(100);
    assert!((essence == 0) != (labor == 0), "a tile pays one resource");
    let paid = (essence + labor) / RESOURCE_PRECISION;
    assert!(paid == 50 || paid == 100 || paid == 200, "a tile pays an amount of the preset");
    assert_eq!(paid_for_a_tile(1000), (essence, labor));
}

#[test]
fn an_army_that_finds_a_mine_stays_beside_a_guarded_mine_that_produces() {
    let (d, home, id) = blitz_army();
    grant(d, home, FISH, explore_fish());
    let before = balance(d, home, ESSENCE);
    assert!(explore_with_root(d, home.game_id, id, find_root(home.game_id, Discovery::Mine, 0), RESTED_AT));
    assert_eq!(army(d, home, id).coord, step_east(REALM_COORD, 1));
    let (mine, structure) = site_at(d, home.game_id, step_east(REALM_COORD, 2));
    assert_eq!(structure.base.category, crate::taxonomy::MINE_CATEGORY);
    assert_eq!(structure.metadata.mine_kind, 1);
    assert_light_guard(d, mine);
    let kind = *crate::balance::resources::MINE_KINDS.span().at(0);
    assert_eq!(
        resource(d)
            .resource_production(
                ResourceSlot { game_id: home.game_id, entity_id: mine.entity_id, resource_type: ESSENCE },
            )
            .production_rate,
        kind.production_rate,
    );
    assert!(!revealed(d, home.game_id, step_east(REALM_COORD, 3)));
    assert_eq!(balance(d, home, ESSENCE), before);
    assert_eq!(points(d, home.game_id), 0);
}

#[test]
fn an_army_that_finds_a_camp_reveals_no_tile_beyond_it_and_the_camp_holds_its_stores() {
    let (d, home, id) = blitz_army();
    grant(d, home, FISH, explore_fish());
    assert!(explore_with_root(d, home.game_id, id, find_root(home.game_id, Discovery::Camp, 0), RESTED_AT));
    assert_eq!(army(d, home, id).coord, step_east(REALM_COORD, 1));
    let (camp, structure) = site_at(d, home.game_id, step_east(REALM_COORD, 2));
    assert_eq!(structure.base.category, crate::taxonomy::CAMP_CATEGORY);
    assert_light_guard(d, camp);
    for grant in crate::balance::structures::CAMP_GRANTS.span() {
        assert_eq!(balance(d, camp, *grant.resource_type), *grant.amount);
    }
    assert_eq!(
        resource(d)
            .resource_production(
                ResourceSlot { game_id: home.game_id, entity_id: camp.entity_id, resource_type: LABOR },
            )
            .production_rate,
        crate::balance::structures::CAMP_LABOR_RATE,
    );
    assert!(!revealed(d, home.game_id, step_east(REALM_COORD, 3)));
}
