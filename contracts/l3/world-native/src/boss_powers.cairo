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
    pub venom_troops: u32,
    pub drain_stamina: u32,
    pub charm_bps: u32,
    pub execution_bps: u32,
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

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Strength {
    pub damage_bps: u32,
    pub inferno_bps: u32,
    pub inferno_hits: u8,
    pub execution_bps: u32,
    pub shield: u128,
}

pub impl StrengthDefault of Default<Strength> {
    fn default() -> Strength {
        Strength { damage_bps: 10_000, inferno_bps: 0, inferno_hits: 0, execution_bps: 0, shield: 0 }
    }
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
    fn leave_effects(
        ref self: T, game_id: u32, fighters: (Fighter, Fighter), struck: (Struck, Struck), tick: u64,
    ) -> (u64, u64);
    fn settle_guard(ref self: T, key: crate::guards::GuardKey, tick: u64) -> crate::guards::Guard;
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
    let charm = share_bps(effects.charm, rules.charm_bps);
    Strength {
        damage_bps: 10_000 - charm,
        inferno_bps,
        inferno_hits: steps,
        execution_bps: share_bps(points_of(power, VeilBossKind::Basilisk), rules.execution_bps),
        shield: effects.shield,
    }
}

pub fn troops_lost(count: u128, shield: u128, dealt: u128, execution_bps: u32) -> (u128, u128) {
    let left = shield - core::cmp::min(shield, dealt);
    let lost = core::cmp::min(count, dealt - (shield - left));
    if execution_bps != 0 && lost != 0 && lost * BPS >= count * (BPS - execution_bps.into()) {
        (count, left)
    } else {
        (lost, left)
    }
}

fn suffer(effects: PowerEffects, by: Option<Power>, tick: u64) -> PowerEffects {
    let venom = core::cmp::max(effects.venom, points_of(by, VeilBossKind::Hydra));
    PowerEffects {
        venom,
        venom_tick: if venom == 0 {
            0
        } else {
            tick
        },
        charm: core::cmp::max(effects.charm, points_of(by, VeilBossKind::Kitsune)),
        ..effects,
    }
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
    foe_power: Option<Power>,
    foe_struck: Struck,
    tick: u64,
    rules: BossPowerRules,
) -> PowerEffects {
    let mut effects = PowerEffects { shield: struck.shield, ..before };
    if foe_struck.hit {
        effects = count_hit(effects, power, foe, foe_struck.lives, rules);
    }
    if struck.hit {
        effects = suffer(effects, foe_power, tick);
    }
    effects
}

pub fn drained(by: Option<Power>, rules: BossPowerRules) -> u64 {
    points_of(by, VeilBossKind::Kappa).into() * rules.drain_stamina.into()
}

pub fn venom_loss(points: u8, rules: BossPowerRules) -> u128 {
    points.into() * rules.venom_troops.into() * RESOURCE_PRECISION
}

pub fn thick_hide(power: Option<Power>, count: u128, rules: BossPowerRules) -> u128 {
    let bps: u128 = share_bps(points_of(power, VeilBossKind::Ammit), rules.thick_hide_bps).into();
    count * bps / BPS / RESOURCE_PRECISION * RESOURCE_PRECISION
}

fn share_bps(points: u8, bps_per_point: u32) -> u32 {
    points.into() * bps_per_point
}
