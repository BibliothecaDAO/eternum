pub use world_test_support::tests::troop_management::*;
use crate::resources::ResourceAmount;
use super::building_commands::balance;
use super::fixture::{WOOD, blitz_realm};
use super::play_fixture::FIXTURE_START;
use super::resource_commands::{execute_in_game, fund_troops, grant};

const NOW: u64 = FIXTURE_START + 40;
const WHEAT: u8 = 35;

fn amount(units: u128) -> u128 {
    units * RESOURCE_PRECISION
}

fn wood(units: u128) -> Span<ResourceAmount> {
    array![ResourceAmount { resource_type: WOOD, amount: amount(units) }].span()
}

fn raise(home: ResourceKey, category: crate::troops::TroopType) -> Command {
    Command::CreateExplorer(
        CreateExplorer {
            slot: 0,
            structure_id: home.entity_id,
            category: category.into(),
            tier: 0,
            amount: amount(100),
            direction: category.into(),
        },
    )
}

fn armies_beside(d: super::Deployment, home: ResourceKey) -> (ResourceKey, ResourceKey) {
    for category in array![crate::troops::TroopType::Knight, crate::troops::TroopType::Paladin] {
        fund_troops(d, home, crate::troops::troop_resource(category, 0), amount(100));
        assert!(execute_in_game(d, home.game_id, raise(home, category), NOW));
    }
    let armies = IStructureOperationsDispatcher { contract_address: d.games }.home_armies(home);
    (ResourceKey { entity_id: *armies.at(0), ..home }, ResourceKey { entity_id: *armies.at(1), ..home })
}

#[test]
fn a_realm_burns_its_own_resources() {
    let (d, home) = blitz_realm();
    grant(d, home, WOOD, amount(100));
    let burn = Command::BurnStructureResources(
        crate::resources::ResourceBurn { entity_id: home.entity_id, resources: wood(40) },
    );
    assert!(execute_in_game(d, home.game_id, burn, NOW));
    assert_eq!(balance(d, home, WOOD), amount(60));
}

#[test]
fn an_army_unloads_into_its_realm_and_hands_over_to_an_army_beside_it() {
    let (d, home) = blitz_realm();
    let (first, second) = armies_beside(d, home);
    grant(d, first, WHEAT, amount(30));
    let hand_over = Command::TransferExplorerResources(
        crate::resources::ResourceTransfer {
            from_entity_id: first.entity_id,
            to_entity_id: second.entity_id,
            resources: array![ResourceAmount { resource_type: WHEAT, amount: amount(10) }].span(),
        },
    );
    assert!(execute_in_game(d, home.game_id, hand_over, NOW));
    let unload = Command::TransferExplorerResourcesToStructure(
        crate::resources::ResourceTransfer {
            from_entity_id: first.entity_id,
            to_entity_id: home.entity_id,
            resources: array![ResourceAmount { resource_type: WHEAT, amount: amount(20) }].span(),
        },
    );
    assert!(execute_in_game(d, home.game_id, unload, NOW));
    assert_eq!(balance(d, first, WHEAT), 0);
    assert_eq!(balance(d, second, WHEAT), amount(10));
    assert_eq!(balance(d, home, WHEAT), amount(20));
}
