pub use snforge_std::{start_cheat_caller_address, stop_cheat_caller_address};
pub use crate::buildings::{BuildingKey, ChangeBuilding, CreateBuilding};
pub use crate::commands::Command;
pub use crate::game::{IGameDispatcher, IGameDispatcherTrait};
pub use crate::registrar::IRegistrarSafeDispatcherTrait;
pub use crate::resources::{IResourceOperationsDispatcher, ResourceAmount, ResourceKey, ResourceSlot};
pub use crate::structures::IStructureOperationsDispatcher;
pub use crate::tests::state::{ResourceObservationTrait, StructureObservationTrait};
pub use crate::troops::Coord;
pub use super::resource_commands::{assert_terminal_rejection, execute, resource_facts, set_fixture, setup};
pub fn building_world() -> (super::Deployment, ResourceKey) {
    let (deployment, home, _) = setup();
    (deployment, home)
}
pub fn create(home: ResourceKey, category: u8) -> Command {
    create_facing(home, category, 0)
}
pub fn create_facing(home: ResourceKey, category: u8, facing: u8) -> Command {
    Command::CreateBuilding(
        CreateBuilding {
            structure_id: home.entity_id, directions: array![0_u8].span(), category, use_simple: true, facing,
        },
    )
}
pub fn east(home: ResourceKey) -> BuildingKey {
    BuildingKey { game_id: home.game_id, structure_id: home.entity_id, inner_col: 11, inner_row: 10 }
}
pub fn change(home: ResourceKey) -> ChangeBuilding {
    ChangeBuilding { structure_id: home.entity_id, coord: Coord { alt: false, x: 11, y: 10 } }
}
pub fn replay_buildings(record: bool) {
    let (d, home) = research_world();
    let entities = array![home.entity_id].span();
    let tiles = array![].span();
    let mut frames = array![super::spatial_replay::initial(d.games, 3, entities, tiles)];
    let mut spy = snforge_std::spy_events();
    let start = super::play_fixture::FIXTURE_START;
    for (command, timestamp) in array![
        (create(home, 37), start + 40), (Command::DestroyBuilding(change(home)), start + 130),
    ] {
        assert!(execute(d, command, timestamp));
        super::state::assert_spatial_indexes(d.games, 3, entities, tiles);
        frames.append(super::spatial_replay::capture(d.games, 3, entities, tiles, ref spy));
    }
    super::spatial_replay::compare("buildings", frames, record);
}
pub fn research_world() -> (super::Deployment, ResourceKey) {
    let (d, home) = building_world();
    for _ in 0_u8..3 {
        level_up(d, home, super::play_fixture::FIXTURE_START);
    }
    super::resource_commands::grant(d, home, crate::resources::LABOR, 10000000 * crate::rules::RESOURCE_PRECISION);
    super::resource_commands::grant(d, home, crate::resources::ESSENCE, 10000000 * crate::rules::RESOURCE_PRECISION);
    (d, home)
}
pub fn research(home: ResourceKey, row: u8) -> Command {
    Command::Research(crate::research::Research { structure_id: home.entity_id, row, troop: 0 })
}
pub fn doctrine(home: ResourceKey, troop: u8) -> Command {
    let row = crate::research::DOCTRINE_RESEARCH;
    Command::Research(crate::research::Research { structure_id: home.entity_id, row, troop })
}
pub fn build_toward(home: ResourceKey, category: u8, direction: u8) -> Command {
    Command::CreateBuilding(
        CreateBuilding {
            structure_id: home.entity_id, directions: array![direction].span(), category, use_simple: true,
            facing: 0,
        },
    )
}
pub fn research_level(d: super::Deployment, home: ResourceKey, row: u8) -> u16 {
    snforge_std::interact_with_state(d.games, || crate::logic::research::level(home, row))
}
pub fn set_research_level(d: super::Deployment, home: ResourceKey, row: u8, level: u16) {
    snforge_std::interact_with_state(d.games, || crate::logic::research::write(home, row, level));
}
pub fn rate(d: super::Deployment, home: ResourceKey, resource_type: u8) -> u64 {
    let home = super::resource_commands::store_of(d, home);
    IResourceOperationsDispatcher { contract_address: d.games }
        .resource_production(ResourceSlot { game_id: home.game_id, entity_id: home.entity_id, resource_type })
        .production_rate
}
pub fn balance(d: super::Deployment, home: ResourceKey, resource_type: u8) -> u128 {
    let home = super::resource_commands::store_of(d, home);
    IResourceOperationsDispatcher { contract_address: d.games }
        .resource_balance(ResourceSlot { game_id: home.game_id, entity_id: home.entity_id, resource_type })
}
pub fn realm_level(d: super::Deployment, home: ResourceKey) -> u8 {
    IStructureOperationsDispatcher { contract_address: d.games }.structure(home).unwrap().base.level
}
pub fn build_labor_stores(d: super::Deployment, home: ResourceKey, timestamp: u64) {
    let level = realm_level(d, home);
    let price = (*crate::logic::upgrades::recipe(level + 1).costs.at(0)).amount;
    for direction in 0_u8..6 {
        if store_limit(d, home, crate::resources::LABOR) >= price {
            break;
        }
        let mut directions = array![];
        for _ in 0..level + 1 {
            directions.append(5 - direction);
        }
        super::resource_commands::grant(d, home, crate::resources::LABOR, price);
        assert!(
            super::resource_commands::execute_in_game(
                d,
                home.game_id,
                Command::CreateBuilding(
                    CreateBuilding {
                        structure_id: home.entity_id,
                        directions: directions.span(),
                        category: crate::research::LABOR_STORE,
                        use_simple: true,
                        facing: 0,
                    },
                ),
                timestamp,
            ),
        );
    }
}
pub fn store_limit(d: super::Deployment, home: ResourceKey, resource_type: u8) -> u128 {
    snforge_std::interact_with_state(d.games, || crate::logic::stores::store_limit(home, resource_type)).unwrap()
}
pub fn level_up(d: super::Deployment, home: ResourceKey, timestamp: u64) {
    let level = realm_level(d, home);
    build_labor_stores(d, home, timestamp);
    for cost in crate::logic::upgrades::recipe(level + 1).costs {
        super::resource_commands::grant(d, home, *cost.resource_type, *cost.amount);
    }
    assert!(super::resource_commands::execute_in_game(d, home.game_id, Command::LevelUp(home.entity_id), timestamp));
}
