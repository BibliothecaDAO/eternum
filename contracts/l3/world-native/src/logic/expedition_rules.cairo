use crate::boss_powers::BossPowerRules;
use crate::deep::DeepShadowRules;
use crate::expeditions::{DARK, DepthRules, RingRules};
use crate::troops::Coord;
use crate::veil_boss::VeilBossRules;

pub fn is_dark(coord: Coord) -> bool {
    crate::expeditions::is_dark(coord, crate::logic::settlement::spacing(), ring_width())
}

pub fn ring_width() -> u32 {
    crate::balance::expeditions::RING_WIDTH_STEPS
}

pub fn ring_rules(layer: u8, ring: u8) -> RingRules {
    assert!(layer < 3 && ring >= 1 && ring <= DARK);
    *crate::balance::expeditions::RING_RULES.span().at((layer * DARK + ring - 1).into())
}

pub fn depth_rules(depth: u8) -> DepthRules {
    *crate::balance::expeditions::DEPTH_RULES.span().at(depth.into())
}

pub fn veil_boss_rules() -> VeilBossRules {
    VeilBossRules {
        points_base: crate::balance::expeditions::VEIL_BOSS_POINTS_BASE,
        points_limit: crate::balance::expeditions::VEIL_BOSS_POINTS_LIMIT,
        troops_per_point: crate::balance::expeditions::VEIL_BOSS_TROOPS_PER_POINT,
        first_ring_percent: crate::balance::expeditions::VEIL_BOSS_FIRST_RING_PERCENT,
    }
}

pub fn boss_power_rules() -> BossPowerRules {
    BossPowerRules {
        venom_troops: crate::balance::expeditions::VENOM_TROOPS_PER_POINT,
        drain_stamina: crate::balance::expeditions::DRAIN_STAMINA_PER_POINT,
        charm_bps: crate::balance::expeditions::CHARM_BPS_PER_POINT,
        execution_bps: crate::balance::expeditions::EXECUTION_BPS_PER_POINT,
        inferno_bps: crate::balance::expeditions::INFERNO_BPS_PER_POINT,
        inferno_steps: crate::balance::expeditions::INFERNO_STEPS,
        thick_hide_bps: crate::balance::expeditions::THICK_HIDE_BPS_PER_POINT,
    }
}

pub fn deep_shadow_rules() -> DeepShadowRules {
    DeepShadowRules {
        guards_percent: crate::balance::expeditions::DEEP_SHADOW_GUARDS_PERCENT,
        dead_percent: crate::balance::expeditions::DEEP_SHADOW_DEAD_PERCENT,
        straggler_percent: crate::balance::expeditions::DEEP_SHADOW_STRAGGLER_PERCENT,
    }
}

pub fn stragglers_per_relic() -> u8 {
    crate::balance::expeditions::STRAGGLERS_PER_RELIC
}
