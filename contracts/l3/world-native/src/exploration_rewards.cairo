use starknet::ContractAddress;
use crate::resources::{LABOR, ResourceKey};

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ExtractedReward {
    pub explorer_id: u64,
    pub receiver: u64,
    pub coord: crate::troops::Coord,
    pub resource_type: u8,
    pub amount: u128,
}
#[starknet::interface]
pub trait IExtraction<T> {
    fn extract_exploration_reward(
        ref self: T,
        game_id: u32,
        actor: ContractAddress,
        explorer_id: u64,
        coord: crate::troops::Coord,
        context: crate::commands::ActionContext,
    );
}
#[starknet::interface]
pub trait IExplorationGrant<T> {
    fn grant_exploration_reward(
        ref self: T,
        key: ResourceKey,
        resource_type: u8,
        amount: u128,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
}

pub fn reveal_reward(troops: crate::troops::Troops, reveal_percent: u16) -> crate::resources::ResourceAmount {
    crate::resources::ResourceAmount { resource_type: LABOR, amount: troops.count * reveal_percent.into() / 100 }
}
#[cfg(feature: "blitz")]
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ExplorationReward {
    pub resource_type: u8,
    pub amount: u128,
    pub weight: u128,
}

pub fn receiver(explorer_id: u64, home: u64, resource_type: u8) -> u64 {
    if resource_type >= 39 && resource_type <= 56 {
        explorer_id
    } else {
        home
    }
}
