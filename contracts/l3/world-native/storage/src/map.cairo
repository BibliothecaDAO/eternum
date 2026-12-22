use starknet::storage::Map;

#[starknet::storage_node]
pub struct MapStateStorage {
    pub tiles: Map<(u32, bool, u32, u32), u128>,
    pub occupancy: Map<(u32, bool, u32, u32), u128>,
    pub entity_tiles: Map<(u32, u64), u128>,
}

#[starknet::storage_node]
pub struct BlitzMapStorage {
    pub drawn: Map<(u32, u32), u32>,
    pub found: Map<(u32, u32, u32), u32>,
}

#[starknet::storage_node]
pub struct MapDomainStorage {
    pub expedition_spires: Map<(u32, u64, u64, u8), Option<(u8, Option<(u32, u32)>)>>,
    pub ruin_cleared: Map<(u32, u64, u64), Option<bool>>,
    pub cleared_ruin_depths: Map<(u32, u64, u64), u8>,
    pub dark_opened: Map<(u32, u32, u32), u32>,
    pub veil_bosses: Map<(u32, u64, u64), (u64, bool, u8, u128)>,
}
