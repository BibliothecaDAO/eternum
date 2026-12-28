use crate::resources::ResourceKey;

pub const CROWN: u8 = 1;
pub const BUILDER: u8 = 2;
pub const SCHOLAR: u8 = 3;
pub const GARDENER: u8 = 4;
pub const FIGHTER: u8 = 5;
pub const OATHKEEPER: u8 = 6;
pub const WELL_FINDER: u8 = 7;
pub const TACTICIAN: u8 = 8;
pub const EXPLORER: u8 = 9;
pub const CHAMPION: u8 = 10;
pub const SLAYER: u8 = 11;
pub const CONQUEROR: u8 = 12;
pub const SEEKER: u8 = 13;
pub const RELIC_MASTER: u8 = 14;
pub const BREAKER: u8 = 15;
pub const ARCHIVIST: u8 = 16;
pub const ALTAR_GUARD: u8 = 17;
pub const MINER: u8 = 18;
pub const ALLY: u8 = 19;
pub const RAIDER: u8 = 20;
pub const DUELIST: u8 = 21;
pub const WARLORD: u8 = 22;
pub const KEEPER: u8 = 23;
pub const SHEPHERD: u8 = 24;
pub const ANGLER: u8 = 25;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct AchievementKey {
    pub game_id: u32,
    pub entity_id: u64,
    pub achievement: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Renown {
    pub earned: u128,
    pub quests: u16,
}

#[starknet::interface]
pub trait IAchievements<T> {
    fn record_achievement(ref self: T, home: ResourceKey, achievement: u8, amount: u128);
    fn record_best_achievement(ref self: T, home: ResourceKey, achievement: u8, value: u128);
    fn record_daily_quest(ref self: T, home: ResourceKey);
    fn record_exchange(ref self: T, exchange: crate::rivals::Exchange);
    fn record_garrison(ref self: T, joined: crate::guards::GuardKey);
}

pub fn steps_glory(targets: Span<u128>, glory_by_step: Span<u32>, before: u128, after: u128) -> u128 {
    let mut glory: u128 = 0;
    for step in 0..targets.len() {
        let target = *targets.at(step);
        if target != 0 && before < target && target <= after {
            glory += (*glory_by_step.at(step)).into();
        }
    }
    glory * crate::rules::RESOURCE_PRECISION
}

pub fn counted_glory(renown: Renown, percent_per_quest: u8, quest_limit: u16) -> u128 {
    let quests: u128 = core::cmp::min(renown.quests, quest_limit).into();
    renown.earned * (100 + quests * percent_per_quest.into()) / 100
}
