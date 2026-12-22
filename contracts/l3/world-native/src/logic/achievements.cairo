use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::achievements::{
    AchievementKey, CHAMPION, FIGHTER, IAchievementsDispatcherTrait, IAchievementsLibraryDispatcher, Renown,
    SEEKER,
};
use crate::balance::glory::{ACHIEVEMENT_STEPS, GLORY_BY_STEPS, QUEST_RENOWN_PERCENT, RENOWN_QUEST_LIMIT};
use crate::resources::ResourceKey;

pub mod rivals;
pub use rivals::site_taken;

pub fn record(home: ResourceKey, achievement: u8, amount: u128) {
    writer(home.game_id).record_achievement(home, achievement, amount);
}

pub fn record_best(home: ResourceKey, achievement: u8, value: u128) {
    writer(home.game_id).record_best_achievement(home, achievement, value);
}

pub fn quest_done(home: ResourceKey) {
    writer(home.game_id).record_daily_quest(home);
}

pub fn record_exchange(exchange: crate::rivals::Exchange) {
    writer(exchange.game_id).record_exchange(exchange);
}

pub fn garrison_joined(joined: crate::guards::GuardKey) {
    writer(joined.game_id).record_garrison(joined);
}

pub fn guard_beaten(home: ResourceKey, layer: u8, troops: u128) {
    if layer == crate::expeditions::SURFACE {
        record(home, FIGHTER, 1);
    } else if layer == crate::expeditions::HOLLOW {
        record(home, SEEKER, 1);
    }
    record_best(home, CHAMPION, troops);
}

pub fn count(key: AchievementKey) -> u128 {
    crate::state::read().season.achievements.read((key.game_id, key.entity_id, key.achievement))
}

pub fn add(home: ResourceKey, achievement: u8, amount: u128) {
    raise_to(home, achievement, count(key_of(home, achievement)) + amount);
}

pub fn raise_to(home: ResourceKey, achievement: u8, value: u128) {
    let key = key_of(home, achievement);
    let before = count(key);
    if value <= before {
        return;
    }
    crate::state::write().season.achievements.write((key.game_id, key.entity_id, key.achievement), value);
    crate::logic::race::emit('Achievement', key, value);
    crate::logic::glory::credit(home, steps_glory(achievement, before, value), 0, 0);
}

pub fn steps_glory(achievement: u8, before: u128, after: u128) -> u128 {
    let steps = GLORY_BY_STEPS.span();
    let first = (achievement - 1).into() * steps.len();
    crate::achievements::steps_glory(ACHIEVEMENT_STEPS.span().slice(first, steps.len()), steps, before, after)
}

pub fn counted_glory(renown: Renown) -> u128 {
    crate::achievements::counted_glory(renown, QUEST_RENOWN_PERCENT, RENOWN_QUEST_LIMIT)
}

fn key_of(home: ResourceKey, achievement: u8) -> AchievementKey {
    AchievementKey { game_id: home.game_id, entity_id: home.entity_id, achievement }
}

fn writer(game_id: u32) -> IAchievementsLibraryDispatcher {
    IAchievementsLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::PRIZES) }
}
