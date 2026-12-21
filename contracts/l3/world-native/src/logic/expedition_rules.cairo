use crate::expeditions::{DARK, DepthRules, RingGuard};
use crate::troops::Coord;

pub fn is_dark(coord: Coord) -> bool {
    crate::expeditions::is_dark(coord, crate::logic::settlement::spacing(), ring_width())
}

pub fn ring_width() -> u32 {
    crate::balance::expeditions::RING_WIDTH
}

pub fn ring_guard(layer: u8, ring: u8) -> RingGuard {
    assert!(layer < 3 && ring >= 1 && ring <= DARK, "no guard on this ring");
    *crate::balance::expeditions::RING_GUARDS.span().at((layer * DARK + ring - 1).into())
}

pub fn depth_rules(depth: u8) -> DepthRules {
    *crate::balance::expeditions::DEPTH_RULES.span().at(depth.into())
}
