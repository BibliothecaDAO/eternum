use crate::rules::RESOURCE_PRECISION;
use crate::veil_boss::VeilBossKind;

const BPS: u128 = 10_000;
const CHARM_UNIT: u128 = 0x100;
const HITS_UNIT: u128 = 0x10000;
const SHIELD_UNIT: u128 = 0x1000000;
const TICK_UNIT: u128 = 0x100000000000000;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct PowerEffectsKey {
    pub game_id: u32,
    pub entity_id: u64,
    pub slot: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, Default)]
pub struct PowerEffects {
    pub venom: u8,
    pub venom_tick: u64,
    pub charm: u8,
    pub shield: u128,
    pub inferno_foe: u64,
    pub inferno_hits: u8,
}

pub impl PowerEffectsPacking of starknet::storage_access::StorePacking<PowerEffects, felt252> {
    fn pack(value: PowerEffects) -> felt252 {
        let shield: u32 = (value.shield / RESOURCE_PRECISION).try_into().unwrap();
        let low = value.venom.into()
            + value.charm.into() * CHARM_UNIT
            + value.inferno_hits.into() * HITS_UNIT
            + shield.into() * SHIELD_UNIT
            + value.venom_tick.into() * TICK_UNIT;
        u256 { low, high: value.inferno_foe.into() }.try_into().unwrap()
    }

    fn unpack(value: felt252) -> PowerEffects {
        let value: u256 = value.into();
        PowerEffects {
            venom: (value.low % CHARM_UNIT).try_into().unwrap(),
            charm: (value.low / CHARM_UNIT % CHARM_UNIT).try_into().unwrap(),
            inferno_hits: (value.low / HITS_UNIT % CHARM_UNIT).try_into().unwrap(),
            shield: value.low / SHIELD_UNIT % (TICK_UNIT / SHIELD_UNIT) * RESOURCE_PRECISION,
            venom_tick: (value.low / TICK_UNIT).try_into().unwrap(),
            inferno_foe: value.high.try_into().unwrap(),
        }
    }
}

#[derive(Copy, Drop)]
pub struct BossPowerRules {
    pub venom_bps: u32,
    pub riptide_bps: u32,
    pub charm_bps: u32,
    pub gaze_bps: u32,
    pub inferno_bps: u32,
    pub inferno_steps: u8,
    pub thick_hide_bps: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Power {
    pub kind: VeilBossKind,
    pub points: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Fighter {
    pub entity_id: u64,
    pub slot: u8,
    pub home: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, Default)]
pub struct Strength {
    pub venom_bps: u32,
    pub riptide_bps: u32,
    pub charm_bps: u32,
    pub inferno_bps: u32,
    pub inferno_hits: u8,
    pub gaze_bps: u32,
    pub shield: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Struck {
    pub hit: bool,
    pub lives: bool,
    pub shield: u128,
}

#[starknet::interface]
pub trait IBossPowers<T> {
    fn strengths(self: @T, game_id: u32, fighters: (Fighter, Fighter)) -> (Strength, Strength);
    fn leave_effects(ref self: T, game_id: u32, fighters: (Fighter, Fighter), struck: (Struck, Struck));
}

pub fn points_of(power: Option<Power>, kind: VeilBossKind) -> u8 {
    match power {
        Some(power) => if power.kind == kind {
            power.points
        } else {
            0
        },
        None => 0,
    }
}

pub fn strength(power: Option<Power>, effects: PowerEffects, foe: u64, rules: BossPowerRules) -> Strength {
    let steps = if effects.inferno_foe == foe {
        effects.inferno_hits
    } else {
        0
    };
    let inferno_bps = share_bps(points_of(power, VeilBossKind::Wyvern), rules.inferno_bps);
    Strength {
        venom_bps: share_bps(points_of(power, VeilBossKind::Hydra), rules.venom_bps),
        riptide_bps: share_bps(points_of(power, VeilBossKind::Kappa), rules.riptide_bps),
        charm_bps: share_bps(points_of(power, VeilBossKind::Kitsune), rules.charm_bps),
        inferno_bps,
        inferno_hits: steps,
        gaze_bps: share_bps(points_of(power, VeilBossKind::Basilisk), rules.gaze_bps),
        shield: effects.shield,
    }
}

pub fn troops_lost(count: u128, shield: u128, dealt: u128) -> (u128, u128) {
    let left = shield - core::cmp::min(shield, dealt);
    let lost = core::cmp::min(count, dealt - (shield - left));
    (lost, left)
}

pub fn portion(count: u128, bps: u32) -> u128 {
    count / RESOURCE_PRECISION * bps.into() / BPS * RESOURCE_PRECISION
}

fn count_hit(
    effects: PowerEffects, power: Option<Power>, foe: u64, foe_lives: bool, rules: BossPowerRules,
) -> PowerEffects {
    if points_of(power, VeilBossKind::Wyvern) == 0 {
        return effects;
    }
    if !foe_lives {
        return PowerEffects { inferno_foe: 0, inferno_hits: 0, ..effects };
    }
    let before = if effects.inferno_foe == foe {
        effects.inferno_hits
    } else {
        0
    };
    PowerEffects { inferno_foe: foe, inferno_hits: core::cmp::min(before + 1, rules.inferno_steps), ..effects }
}

pub fn after_exchange(
    before: PowerEffects,
    power: Option<Power>,
    struck: Struck,
    foe: u64,
    foe_struck: Struck,
    rules: BossPowerRules,
) -> PowerEffects {
    let mut effects = PowerEffects { shield: struck.shield, ..before };
    if foe_struck.hit {
        effects = count_hit(effects, power, foe, foe_struck.lives, rules);
    }
    effects
}

pub fn thick_hide(power: Option<Power>, count: u128, rules: BossPowerRules) -> u128 {
    portion(count, share_bps(points_of(power, VeilBossKind::Ammit), rules.thick_hide_bps))
}

fn share_bps(points: u8, bps_per_point: u32) -> u32 {
    points.into() * bps_per_point
}

pub fn reinforced_shield(power: Option<Power>, remaining: u128, total: u128, added: u128, rules: BossPowerRules) -> u128 {
    let maximum = thick_hide(power, total, rules);
    let increase = maximum - thick_hide(power, total - added, rules);
    core::cmp::min(maximum, remaining + increase)
}
