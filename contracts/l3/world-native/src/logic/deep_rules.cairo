use crate::deep::{DeepRingRules, DeepSettings};

pub fn rules() -> DeepSettings {
    crate::balance::deep::DEEP_SETTINGS
}

pub fn ring_rules(size: u8, ring: u8) -> DeepRingRules {
    *crate::balance::deep::DEEP_RINGS.span().at(crate::deep::ring_row(size, ring))
}

pub fn ring_sites(size: u8, ring: u8) -> Span<u8> {
    let rules = ring_rules(size, ring);
    crate::balance::deep::DEEP_SITES.span().slice(rules.first, rules.count)
}

pub fn is_ranged(kind: u8) -> bool {
    *crate::balance::deep::DEEP_BOWS.span().at(kind.into())
}

pub fn size_entered_by(entries: u32) -> u8 {
    let mut size = 1_u8;
    for threshold in crate::balance::deep::DEEP_GROWTH.span() {
        if entries < *threshold {
            break;
        }
        size += 1;
    }
    size
}
