use crate::expeditions::{DepthRules, RingRules};
use crate::troops::Coord;

pub fn is_dark(_coord: Coord) -> bool {
    false
}

pub fn ring_width() -> u32 {
    panic!("Blitz has no depth rules")
}

pub fn ring_rules(_layer: u8, _ring: u8) -> RingRules {
    panic!("Blitz has no depth rules")
}

pub fn depth_rules(_depth: u8) -> DepthRules {
    panic!("Blitz has no depth rules")
}

pub fn veil_boss_rules() -> crate::veil_boss::VeilBossRules {
    panic!("Blitz has no depth rules")
}

pub fn deep_shadow_rules() -> crate::deep::DeepShadowRules {
    panic!("Blitz has no depth rules")
}

pub fn stragglers_per_relic() -> u8 {
    panic!("Blitz has no depth rules")
}

pub fn biome(key: crate::map::TileKey, game_context: crate::commands::BiomeContext) -> u8 {
    crate::biome::get_biome_with_climate(key.alt, key.col.into(), key.row.into(), game_context.climate).into()
}
