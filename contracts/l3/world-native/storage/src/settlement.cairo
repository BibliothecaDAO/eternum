use starknet::ContractAddress;
use starknet::storage::Map;

#[starknet::storage_node]
pub struct SettlementPoolStateStorage {
    pub opened: Map<(u32, bool), u32>,
    pub available_count: Map<(u32, bool), u16>,
    pub candidates: Map<(u32, bool, u16), u32>,
    pub reserved: Map<(u32, u32, u32), bool>,
}

#[starknet::storage_node]
pub struct SettlementStateStorage<TSettlementProgress, TPlayerEntry, TEntryEntitlement> {
    pub home_aspects: Map<(u32, u64), u8>,
    pub aspect_members: Map<(u32, u8), u32>,
    pub progress: Map<u32, TSettlementProgress>,
    pub entries: Map<(u32, ContractAddress), Option<TPlayerEntry>>,
    pub entitlements: Map<(u32, ContractAddress), Option<TEntryEntitlement>>,
    pub held_realm_owners: Map<(u32, u32), ContractAddress>,
    pub held_realm_homes: Map<(u32, u32), u64>,
}

#[starknet::storage_node]
pub struct RosterStorage {
    pub sizes: Map<u32, u32>,
    pub players: Map<(u32, u32), ContractAddress>,
    pub dealt_troops: Map<(u32, u64), u8>,
    pub entered: Map<(u32, ContractAddress), bool>,
    pub entered_count: Map<u32, u32>,
}
