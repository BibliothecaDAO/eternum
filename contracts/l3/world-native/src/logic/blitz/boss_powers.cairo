use crate::commands::ExecutionContext;
use crate::guards::{Guard, GuardKey};
use crate::resources::ResourceKey;
use crate::troop_management::Army;
use crate::troops::ExplorerKey;
use crate::veil_boss::VeilBoss;

#[inline(always)]
pub fn remove_army(_key: ExplorerKey) {}

#[inline(always)]
pub fn remove_guard(_key: GuardKey) {}

#[inline(always)]
pub fn settled_guard(key: GuardKey, _context: ExecutionContext) -> Guard {
    crate::logic::guards::guard(key)
}

#[inline(always)]
pub fn garrison_venom(_key: GuardKey) -> u128 {
    0
}

#[inline(always)]
pub fn fill_army_shield(_key: ExplorerKey, _home: u64, _count: u128) {}

#[inline(always)]
pub fn fill_boss_shield(_site: ResourceKey, _boss: VeilBoss) {}

#[inline(always)]
pub fn fill_home_shields(_home: ResourceKey, _day: u64, _boss: VeilBoss, _context: ExecutionContext) {}

#[inline(always)]
pub fn ailments(_game_id: u32, _army: Army) {}

#[inline(always)]
pub fn share_ailments(_game_id: u32, _source: (), _target: Army, _context: ExecutionContext) {}

#[inline(always)]
pub fn settle_guard(key: GuardKey, _tick: u64) -> Guard {
    crate::logic::guards::guard(key)
}

#[inline(always)]
pub fn tick_of(_context: ExecutionContext) -> u64 {
    0
}
