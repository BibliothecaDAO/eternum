use crate::expeditions::{DepthRules, RingGuard};
use crate::troops::Coord;

pub fn is_dark(_coord: Coord) -> bool {
    false
}

pub fn ring_width() -> u32 {
    panic!("Blitz has no depth rules")
}

pub fn ring_guard(_layer: u8, _ring: u8) -> RingGuard {
    panic!("Blitz has no depth rules")
}

pub fn depth_rules(_depth: u8) -> DepthRules {
    panic!("Blitz has no depth rules")
}
