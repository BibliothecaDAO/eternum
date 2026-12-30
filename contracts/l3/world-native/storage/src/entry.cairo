use starknet::ContractAddress;
use starknet::storage::Map;

#[starknet::storage_node]
pub struct EntryAdministrationStorage {
    pub deposit_sources: Map<u32, Option<(felt252, ContractAddress, felt252, u64)>>,
    pub spend_lords: Map<(u32, ContractAddress), (u128, u128, u128)>,
    pub principal_withdrawals: Map<(u32, ContractAddress), Option<u128>>,
    pub deposit_receipts: Map<(u32, u64), Option<(felt252, ContractAddress, u128, bool)>>,
    pub operator: ContractAddress,
    pub prize_pool: Map<u32, u128>,
    pub prize_issued: Map<u32, u128>,
    pub prize_count: Map<u32, Option<u16>>,
    pub prize_winners: Map<(u32, u16), ContractAddress>,
    pub prize_awarded: Map<(u32, u16), bool>,
    pub home_labor_grants: Map<(u32, u64, u64), Option<(ContractAddress, u128, u128)>>,
    pub seals: Map<(u32, ContractAddress), Option<u64>>,
    pub fragments: Map<(u32, ContractAddress), u128>,
    pub fragment_credits: Map<(u32, felt252), Option<(ContractAddress, u128)>>,
    pub account_items: Map<(u32, ContractAddress, u8), u16>,
    pub pack_claimed: Map<(u32, ContractAddress, u8), bool>,
    pub quest_boosts: Map<(u32, ContractAddress), u64>,
    pub gift_seal_count: Map<u32, u64>,
    pub gift_seal_buyers: Map<(u32, u64), ContractAddress>,
    pub pack_credits: Map<(u32, felt252), Option<(ContractAddress, u8)>>,
    pub seal_credits: Map<(u32, felt252), Option<ContractAddress>>,
    pub quest_drip_grants: Map<(u32, ContractAddress, u64), u8>,
    pub welcome_drip_claims: Map<(u32, ContractAddress), u8>,
    pub account_rating: Map<ContractAddress, (u32, u32)>,
    pub current_season: u32,
    pub account_skins: Map<(ContractAddress, u16), bool>,
    pub account_packs: Map<(ContractAddress, u8), bool>,
    pub boon_packs: Map<(u32, ContractAddress, u8, u64), felt252>,
}
