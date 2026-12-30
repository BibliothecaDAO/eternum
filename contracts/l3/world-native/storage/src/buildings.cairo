use starknet::storage::Map;

#[starknet::storage_node]
pub struct BuildingStateStorage<TBuilding, TStructureBuildings> {
    pub knowledge: Map<(u32, u64), Option<u64>>,
    pub buildings: Map<(u32, u64, u32, u32), TBuilding>,
    pub facings: Map<(u32, u64, u32, u32), u8>,
    pub structure_buildings: Map<(u32, u64), TStructureBuildings>,
    pub structure_buildings_more: Map<(u32, u64), u128>,
    pub research: Map<(u32, u64, u8), u16>,
    pub troop_output: Map<(u32, u64, u8), u64>,
    pub pets: Map<(u32, u64), felt252>,
    pub pet_parents: Map<(u32, u64), u128>,
    pub pets_freed: Map<(u32, u64), u128>,
    pub pasture_rooms: Map<(u32, u64, u32, u32, u8), u64>,
    pub pasture_fill: Map<(u32, u64, u32, u32), u16>,
    pub pond_fish: Map<(u32, u64, u32, u32), u64>,
    pub fish_lines: Map<(u32, u64), u128>,
}
