#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BuildingKey {
    pub game_id: u32,
    pub structure_id: u64,
    pub inner_col: u32,
    pub inner_row: u32,
}
#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct Building {
    pub category: u8,
    pub paused: bool,
    pub labor_paid: u128,
}
#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct BuildingFacing {
    pub facing: u8,
}
#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct Population {
    pub current: u32,
    pub max: u32,
}
#[derive(Copy, Drop, Serde, Default, Debug, PartialEq, starknet::Store)]
pub struct StructureBuildings {
    pub packed_counts_1: u128,
    pub packed_counts_2: u128,
    pub packed_counts_3: u128,
    pub population: Population,
}
#[derive(Copy, Drop, Serde, Default, Debug, PartialEq)]
pub struct StructureBuildingsMore {
    pub packed_counts_4: u128,
}
#[derive(Copy, Drop, Default, Debug, PartialEq)]
pub struct BuildingCounts {
    pub buildings: StructureBuildings,
    pub more: StructureBuildingsMore,
}

pub const FACINGS: u8 = 6;
const BYTE_SCALE: u128 = 256;
const COUNTS_IN_FIELD: u8 = 16;
pub const BUILDING_CATEGORY_COUNT: u8 = 44;
pub const BOARD_CATEGORY_COUNT: u8 = crate::research::ARMORY;
const PAUSED_SCALE: u64 = 0x10000000000;

pub impl BuildingPacking of starknet::storage_access::StorePacking<Building, felt252> {
    fn pack(value: Building) -> felt252 {
        let identity: u64 = value.category.into() + if value.paused {
            PAUSED_SCALE
        } else {
            0
        };
        identity.into() + Into::<u128, felt252>::into(value.labor_paid) * 0x10000000000000000
    }
    fn unpack(value: felt252) -> Building {
        let value: u256 = value.into();
        Building {
            category: (value.low % 256).try_into().unwrap(),
            paused: value.low / Into::<u64, u128>::into(PAUSED_SCALE) % 2 != 0,
            labor_paid: value.low / 0x10000000000000000 + value.high * 0x10000000000000000,
        }
    }
}

pub impl PopulationPacking of starknet::storage_access::StorePacking<Population, u64> {
    fn pack(value: Population) -> u64 {
        value.current.into() + Into::<u32, u64>::into(value.max) * 0x100000000
    }
    fn unpack(value: u64) -> Population {
        Population {
            current: (value % 0x100000000).try_into().unwrap(), max: (value / 0x100000000).try_into().unwrap(),
        }
    }
}

fn count_position(category: u8) -> (u8, u128) {
    assert!(category > 0 && category <= BUILDING_CATEGORY_COUNT, "invalid production building");
    let mut scale = 1_u128;
    for _ in 0..(category - 1) % 16 {
        scale *= BYTE_SCALE;
    }
    ((category - 1) / 16, scale)
}

pub fn category_count(counts: StructureBuildings, category: u8) -> u8 {
    let (index, scale) = count_position(category);
    let packed = match index {
        0 => counts.packed_counts_1,
        1 => counts.packed_counts_2,
        _ => counts.packed_counts_3,
    };
    (packed / scale % BYTE_SCALE).try_into().unwrap()
}

pub fn change_count(ref counts: StructureBuildings, category: u8, adding: bool) {
    let (index, scale) = count_position(category);
    let old = category_count(counts, category);
    let count = if adding {
        old + 1
    } else {
        old - 1
    };
    let packed = match index {
        0 => counts.packed_counts_1,
        1 => counts.packed_counts_2,
        _ => counts.packed_counts_3,
    };
    let packed = packed - Into::<u8, u128>::into(old) * scale + Into::<u8, u128>::into(count) * scale;
    match index {
        0 => counts.packed_counts_1 = packed,
        1 => counts.packed_counts_2 = packed,
        _ => counts.packed_counts_3 = packed,
    }
}

fn later_count_place(category: u8) -> (bool, u128) {
    assert!(category > BUILDING_CATEGORY_COUNT && category <= BOARD_CATEGORY_COUNT, "invalid production building");
    let (_, scale) = count_position((category - 1) % COUNTS_IN_FIELD + 1);
    (category > 3 * COUNTS_IN_FIELD, scale)
}

pub fn building_count(counts: BuildingCounts, category: u8) -> u8 {
    if category <= BUILDING_CATEGORY_COUNT {
        return category_count(counts.buildings, category);
    }
    let (in_more, scale) = later_count_place(category);
    let packed = if in_more {
        counts.more.packed_counts_4
    } else {
        counts.buildings.packed_counts_3
    };
    (packed / scale % BYTE_SCALE).try_into().unwrap()
}

pub fn change_building_count(ref counts: BuildingCounts, category: u8, adding: bool) {
    if category <= BUILDING_CATEGORY_COUNT {
        change_count(ref counts.buildings, category, adding);
        return;
    }
    let (in_more, scale) = later_count_place(category);
    let old = building_count(counts, category);
    let count = if adding {
        old + 1
    } else {
        old - 1
    };
    let removed = Into::<u8, u128>::into(old) * scale;
    let added = Into::<u8, u128>::into(count) * scale;
    if in_more {
        counts.more.packed_counts_4 = counts.more.packed_counts_4 - removed + added;
    } else {
        counts.buildings.packed_counts_3 = counts.buildings.packed_counts_3 - removed + added;
    }
}
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BuildingRuleKey {
    pub game_id: u32,
    pub category: u8,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BuildingRule {
    pub population_cost: u8,
    pub capacity_grant: u8,
    pub simple_cost: Span<crate::resources::ResourceAmount>,
    pub complex_cost: Span<crate::resources::ResourceAmount>,
}
#[derive(Copy, Drop)]
pub struct BuildingRow {
    pub population_cost: u8,
    pub capacity_grant: u8,
    pub first_cost: u32,
    pub simple_count: u32,
    pub complex_count: u32,
}
#[derive(Copy, Drop, Serde)]
pub struct NatureGain {
    pub place: u8,
    pub building: u8,
    pub gain_bps: u16,
}
#[derive(Copy, Drop, Serde)]
pub struct PlaceLiking {
    pub place: u8,
    pub neighbour: u8,
    pub liked: bool,
    pub step_bps: u16,
}
#[derive(Copy, Drop, Serde)]
pub struct PlaceNumbers {
    pub far_bps: u16,
    pub joined_bps: u16,
    pub rooms: u8,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct BoardRules {
    pub demolition_refund_bps: u16,
    pub workshop_rate: u64,
    pub output_step_bps: u16,
    pub storage_step_bps: u16,
    pub ration_step: u128,
    pub troop_store_deploys: u8,
    pub settlement_resource_cap: u32,
    pub city_resource_cap: u32,
    pub kingdom_resource_cap: u32,
    pub empire_resource_cap: u32,
}

#[derive(Copy, Drop, Default, Debug, PartialEq)]
pub struct BuildingEffect {
    pub resource_type: u8,
    pub rate: u64,
    pub population: u32,
}

#[starknet::interface]
pub trait IBuildingRules<T> {
    #[cfg(feature: "test_support")]
    fn building_rule(self: @T, key: BuildingRuleKey) -> BuildingRule;
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct CreateBuilding {
    pub structure_id: u64,
    pub directions: Span<u8>,
    pub category: u8,
    pub use_simple: bool,
    pub facing: u8,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ChangeBuilding {
    pub structure_id: u64,
    pub coord: crate::troops::Coord,
}
#[starknet::interface]
pub trait IBuildingCommands<T> {
    fn create_building(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: CreateBuilding,
        context: crate::commands::ActionContext,
    );
    fn destroy_building(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: ChangeBuilding,
        context: crate::commands::ActionContext,
    );
    fn pause_building_production(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: ChangeBuilding,
        context: crate::commands::ActionContext,
    );
    fn resume_building_production(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: ChangeBuilding,
        context: crate::commands::ActionContext,
    );
}

pub fn on_ladder(first: u128, step: u128, increase: u16) -> u128 {
    first + step * step * crate::math::PercentageImpl::get(first, increase.into())
}

pub fn produced_resource(category: u8) -> u8 {
    if category > crate::research::CONSCRIPTION_CAMP {
        return 0;
    }
    match category {
        1 | 2 | 41 | 42 | 44 => 0,
        43 => 32,
        39 => 38,
        40 => 57,
        _ => {
            assert!(category > 2 && category < 39, "invalid production building");
            category - 2
        },
    }
}

pub fn can_produce(category: u8, mut resources: u128) -> bool {
    if category <= 2 || category >= 27 {
        return true;
    }
    let resource = produced_resource(category);
    for _ in 0_u8..16 {
        if resources % 256 == resource.into() {
            return true;
        }
        resources /= 256;
    }
    false
}
