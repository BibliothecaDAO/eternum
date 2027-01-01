use crate::commands::ExecutionContext;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::troops::ExplorerKey;
use crate::veil_boss::VeilBoss;

#[inline(always)]
pub fn remove_army(_key: ExplorerKey) {}

#[inline(always)]
pub fn remove_guard(_key: GuardKey) {}

#[inline(always)]
pub fn reinforce_shield(_key: ExplorerKey, _home: u64, _total: u128, _added: u128) {}

#[inline(always)]
pub fn fill_army_shield(_key: ExplorerKey, _home: u64, _count: u128) {}

#[inline(always)]
pub fn fill_boss_shield(_site: ResourceKey, _boss: VeilBoss) {}

#[inline(always)]
pub fn fill_home_shields(_home: ResourceKey, _day: u64, _boss: VeilBoss, _context: ExecutionContext) {}

#[inline(always)]
pub fn tick_of(_context: ExecutionContext) -> u64 {
    0
}
