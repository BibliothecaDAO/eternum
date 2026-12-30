use crate::commands::ExecutionContext;
use crate::troops::{ExplorerKey, ExplorerTroops};

#[inline(always)]
pub fn enter(_key: ExplorerKey, _army: ExplorerTroops, _context: ExecutionContext) {}

#[inline(always)]
pub fn settle(_key: ExplorerKey, army: ExplorerTroops, _context: ExecutionContext) -> ExplorerTroops {
    army
}

#[inline(always)]
pub fn is_dead(_key: ExplorerKey, _army: ExplorerTroops, _context: ExecutionContext) -> bool {
    false
}

#[inline(always)]
pub fn remove(_key: ExplorerKey) {}
