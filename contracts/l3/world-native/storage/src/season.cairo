use starknet::ContractAddress;
use starknet::storage::Map;

#[starknet::storage_node]
pub struct SeasonPointsStorage {
    pub aspect_heights: Map<(u32, u8), u32>,
    pub race_members: Map<(u32, u64), (u128, u128)>,
    pub achievements: Map<(u32, u64, u8), u128>,
    pub renown: Map<(u32, u64), (u128, u16)>,
    pub glory_spent: Map<(u32, u64), u128>,
    pub account_glory: Map<ContractAddress, u128>,
    pub carried_glory: Map<ContractAddress, u128>,
    pub glory_days: Map<(u32, u64), (u64, u128)>,
    pub glory_caps: Map<(u32, u64, felt252, u64), u16>,
    pub site_held_at: Map<(u32, u64), u64>,
    pub rivalries: Map<(u32, u64, u64), u128>,
    pub triumph_days: Map<(u32, u8, u8), Option<u64>>,
    pub race_winners: Map<u32, Option<u8>>,
    pub player_points: Map<(u32, ContractAddress), u128>,
}
