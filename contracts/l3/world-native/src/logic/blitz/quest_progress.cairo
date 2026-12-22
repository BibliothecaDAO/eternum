use crate::resources::ResourceKey;

#[inline(always)]
pub fn revealed(_home: ResourceKey, _count: u128, _timestamp: u64) {}

#[inline(always)]
pub fn deployed(_home: ResourceKey, _category: u8, _timestamp: u64) {}

#[inline(always)]
pub fn upgraded(_home: ResourceKey, _category: u8, _timestamp: u64) {}

#[inline(always)]
pub fn site_cleared(_home: ResourceKey, _timestamp: u64) {}

#[inline(always)]
pub fn guard_beaten(_home: ResourceKey, _guard_count: u128, _timestamp: u64) {}

#[inline(always)]
pub fn cleared(_home: ResourceKey, _guard_count: u128, _timestamp: u64) {}
