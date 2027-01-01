use world_test_support::tests::combat_formula::*;
use crate::boss_powers::{
    Power, PowerEffects, Strength, Struck, reinforced_shield, strength, thick_hide,
};
use crate::logic::expedition_rules::boss_power_rules;
use crate::veil_boss::VeilBossKind;

const FOE: u64 = 2;
fn stamina() -> TroopStaminaConfig {
    TroopStaminaConfig { damage_stamina_refund: false, stamina_defense_req: 0, ..stamina_config() }
}

fn power(kind: VeilBossKind, points: u8) -> Option<Power> {
    Some(Power { kind, points })
}

fn strike(count: u128, foe_count: u128, attacker: Strength, defender: Strength) -> (u128, u128, Struck, Struck) {
    let mut army = test_troops(TroopType::Knight, TroopTier::T1, count, 100);
    let mut foe = test_troops(TroopType::Knight, TroopTier::T1, foe_count, 100);
    let battle = CombatContext {
        attacker_strength: attacker, defender_strength: defender, ..context(Biome::Underground),
    };
    let (army_struck, foe_struck) = army
        .attack_with_context(ref foe, battle, stamina(), crate::balance::rules::TROOP_DAMAGE_CONFIG, 120, 0);
    (count - army.count / RESOURCE_PRECISION, foe_count - foe.count / RESOURCE_PRECISION, army_struck, foe_struck)
}

fn strength_of(power: Option<Power>, effects: PowerEffects) -> Strength {
    strength(power, effects, FOE, boss_power_rules())
}

#[test]
fn every_power_works_on_either_side_and_mirrored_powers_tie() {
    for (kind, left) in array![
        (VeilBossKind::Ammit, 1_500_u128),
        (VeilBossKind::Basilisk, 1_437),
        (VeilBossKind::Kappa, 1_374),
        (VeilBossKind::Kitsune, 1_300),
        (VeilBossKind::Hydra, 1_250),
        (VeilBossKind::Wyvern, 1_000),
    ] {
        let held = power(kind, 20);
        let shield = thick_hide(held, 10_000 * RESOURCE_PRECISION, boss_power_rules());
        let side = strength_of(held, PowerEffects { shield, ..Default::default() });
        let (a, b, _, _) = strike(10_000, 10_000, side, Default::default());
        assert_eq!((a, b), (10_000 - left, 10_000));
        let (a, b, _, _) = strike(10_000, 10_000, Default::default(), side);
        assert_eq!((a, b), (10_000, 10_000 - left));
        let (a, b, _, _) = strike(10_000, 10_000, side, side);
        assert_eq!((a, b), (10_000, 10_000));
    }
}

#[test]
fn splitting_reinforcements_preserves_rounding_and_never_restores_spent_hide() {
    let rules = boss_power_rules();
    let held = power(VeilBossKind::Ammit, 20);
    let unit = RESOURCE_PRECISION;
    let once = reinforced_shield(held, 3 * unit, 1_020 * unit, 20 * unit, rules);
    let first = reinforced_shield(held, 3 * unit, 1_019 * unit, 19 * unit, rules);
    assert_eq!(first, 3 * unit);
    assert_eq!(once, 4 * unit);
    assert_eq!(reinforced_shield(held, first, 1_020 * unit, unit, rules), once);
    assert_eq!(reinforced_shield(held, 90 * unit, 1_020 * unit, unit, rules), 51 * unit);
}

#[test]
fn riptide_stacks_with_the_volley_before_charm_can_turn_a_melee_strike() {
    let mut archers = test_troops(TroopType::Archer, TroopTier::T1, 10_000, 100);
    let mut knights = test_troops(TroopType::Knight, TroopTier::T1, 3_300, 100);
    let battle = CombatContext {
        attacker_strength: strength_of(power(VeilBossKind::Kappa, 20), Default::default()),
        defender_strength: strength_of(power(VeilBossKind::Kitsune, 20), Default::default()),
        ..context(Biome::Underground),
    };
    archers.attack_with_context(ref knights, battle, stamina(), crate::balance::rules::TROOP_DAMAGE_CONFIG, 120, 0);
    assert_eq!((archers.count, knights.count), (10_000 * RESOURCE_PRECISION, 0));
}

#[test]
fn a_shield_takes_the_first_losses_and_keeps_the_rest_of_itself() {
    for (points, shield) in array![(10_u8, 250_u128), (30, 750)] {
        let ammit = power(VeilBossKind::Ammit, points);
        let given = thick_hide(ammit, 10_000 * RESOURCE_PRECISION, boss_power_rules());
        assert_eq!(given, shield * RESOURCE_PRECISION);
        let hidden = Strength { shield: given, ..Default::default() };
        let (_, foe_lost, _, foe_struck) = strike(8_000, 20_000, Default::default(), hidden);
        assert_eq!((foe_lost, foe_struck.shield), (4_000 - shield, 0));
        let (_, foe_lost, _, foe_struck) = strike(400, 10_000, Default::default(), hidden);
        assert_eq!((foe_lost, foe_struck.shield), (0, given - 200 * RESOURCE_PRECISION));
    }
}

#[test]
fn a_shield_absorbs_the_volley_then_the_first_melee_losses() {
    let mut archers = test_troops(TroopType::Archer, TroopTier::T1, 3_000, 100);
    let mut knights = test_troops(TroopType::Knight, TroopTier::T1, 10_000, 100);
    let shield = 1_000 * RESOURCE_PRECISION;
    let battle = CombatContext {
        defender_strength: Strength { shield, ..Default::default() }, ..context(Biome::Underground),
    };
    let (_, struck) = archers
        .attack_with_context(ref knights, battle, stamina(), crate::balance::rules::TROOP_DAMAGE_CONFIG, 120, 0);
    assert_eq!(knights.count, 8_975 * RESOURCE_PRECISION);
    assert_eq!(struck.shield, 0);
    assert_eq!(archers.count, 0);
}

#[test]
fn the_row_of_effects_packs_and_unpacks_to_itself() {
    let effects = PowerEffects {
        venom: 30,
        venom_tick: 0xffffffffffff,
        charm: 29,
        shield: 4_000_000_000 * RESOURCE_PRECISION,
        inferno_foe: 0xffffffffffffffff,
        inferno_hits: 3,
    };
    let packed: felt252 = starknet::storage_access::StorePacking::pack(effects);
    assert_eq!(starknet::storage_access::StorePacking::unpack(packed), effects);
    assert_eq!(starknet::storage_access::StorePacking::<PowerEffects, felt252>::pack(Default::default()), 0);
}
