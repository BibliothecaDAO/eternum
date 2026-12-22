use starknet::storage::Map;

#[derive(Copy, Drop, Debug, PartialEq, starknet::Store)]
pub struct DeepDayRecord {
    pub size: u8,
    pub arrangement: u8,
    pub mirror: u8,
}

#[starknet::storage_node]
pub struct DeepStorage<TSite> {
    pub paid_tick: Map<u32, Option<u64>>,
    pub army_ticks: Map<(u32, u64), Option<u64>>,
    pub site_ids: Map<(u32, u8), u64>,
    pub slots: Map<(u32, u64, u8), u64>,
    pub sites: Map<(u32, u64), Option<TSite>>,
    pub realms_entered: Map<(u32, u64), u32>,
    pub realm_entered: Map<(u32, u64, u64), bool>,
    pub day_draws: Map<(u32, u64), Option<u256>>,
    pub days: Map<(u32, u64), Option<DeepDayRecord>>,
    pub latest_day: Map<u32, Option<u64>>,
    pub seat_bags: Map<(u32, u64), u8>,
    pub shadows: Map<(u32, u8, u64), (u64, bool, u128)>,
}
