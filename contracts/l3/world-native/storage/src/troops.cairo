use starknet::storage::Map;

#[starknet::storage_node]
pub struct TroopStateStorage<TExplorerTroops, TArmySlot, TRealmSlot, TArmyProgress, TArmyCombat> {
    pub explorers: Map<(u32, u64), TExplorerTroops>,
    pub army_empty_reveals: Map<(u32, u64), Option<u8>>,
    pub army_days: Map<(u32, u64), Option<u64>>,
    pub aspect_activity: Map<(u32, u8, u64), u32>,
    pub slots: Map<(u32, u64, u64, u8), TArmySlot>,
    pub slot_refills: Map<(u32, u64, u64, u8), u8>,
    pub troop_slots: Map<(u32, u64, u8, u8), TArmySlot>,
    pub troop_slot_refills: Map<(u32, u64, u8, u8, u64), u8>,
    pub realm_slots: Map<(u32, u64, u8), Option<TRealmSlot>>,
    pub home_active_days: Map<(u32, u64), u64>,
    pub combat: Map<(u32, u64), Option<TArmyCombat>>,
    pub progress: Map<(u32, u64), Option<TArmyProgress>>,
    pub home_counts: Map<(u32, u64), u16>,
    pub home_armies: Map<(u32, u64, u16), u64>,
    pub stamina_levels: Map<(u32, u64), u16>,
    pub power_effects: Map<(u32, u64, u8), felt252>,
    pub foe_marks: Map<(u32, u64), felt252>,
}
