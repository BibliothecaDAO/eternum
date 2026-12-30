use crate::achievements::Renown;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;

#[inline(always)]
pub fn record(_home: ResourceKey, _achievement: u8, _amount: u128) {}

#[inline(always)]
pub fn record_best(_home: ResourceKey, _achievement: u8, _value: u128) {}

#[inline(always)]
pub fn quest_done(_home: ResourceKey) {}

#[inline(always)]
pub fn guard_beaten(_home: ResourceKey, _layer: u8, _troops: u128) {}

#[inline(always)]
pub fn garrison_joined(_joined: GuardKey) {}

#[inline(always)]
pub fn site_taken(_home: ResourceKey, _site: ResourceKey, _held_by: u8, _timestamp: u64) {}

#[inline(always)]
pub fn add(_home: ResourceKey, _achievement: u8, _amount: u128) {}

pub fn steps_glory(_achievement: u8, _before: u128, _after: u128) -> u128 {
    0
}

pub fn counted_glory(renown: Renown) -> u128 {
    renown.earned
}
