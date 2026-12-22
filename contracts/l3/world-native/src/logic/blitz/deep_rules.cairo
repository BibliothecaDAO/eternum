use crate::deep::{DeepRingRules, DeepSettings};

pub fn rules() -> DeepSettings {
    panic!("this family has no Deep")
}

pub fn ring_rules(_size: u8, _ring: u8) -> DeepRingRules {
    panic!("this family has no Deep")
}

pub fn ring_sites(_size: u8, _ring: u8) -> Span<u8> {
    panic!("this family has no Deep")
}

pub fn is_ranged(_kind: u8) -> bool {
    panic!("this family has no Deep")
}

pub fn size_entered_by(_entries: u32) -> u8 {
    panic!("this family has no Deep")
}
