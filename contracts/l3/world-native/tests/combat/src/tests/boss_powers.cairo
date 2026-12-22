use world_test_support::tests::combat_formula::*;
use crate::boss_powers::{Power, PowerEffects, Strength, Struck, after_exchange, drained, strength, thick_hide, venom_loss};
use crate::logic::expedition_rules::boss_power_rules;
use crate::veil_boss::VeilBossKind;

const FOE: u64 = 2;
const TICK: u64 = 50;
const POINTS: [u8; 2] = [10, 30];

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
    (
        count - army.count / RESOURCE_PRECISION,
        foe_count - foe.count / RESOURCE_PRECISION,
        army_struck,
        foe_struck,
    )
}

fn strength_of(power: Option<Power>, effects: PowerEffects) -> Strength {
    strength(power, effects, FOE, boss_power_rules())
}

#[test]
fn charm_takes_five_or_fifteen_percent_of_what_a_foe_deals_and_leaves_what_it_loses() {
    for (points, dealt) in array![(10_u8, 9_500_u128), (30, 8_500)] {
        let charmed = strength_of(None, PowerEffects { charm: points, ..Default::default() });
        let (army_lost, foe_lost, _, _) = strike(30_000, 30_000, charmed, Default::default());
        assert_eq!((army_lost, foe_lost), (10_000, dealt));
    }
}

#[test]
fn inferno_grows_for_three_hits_on_one_foe_and_starts_again_on_another() {
    for (points, expected) in array![
        (10_u8, array![10_000_u128, 10_500, 11_000, 11_500, 11_500]),
        (30, array![10_000, 11_500, 13_000, 14_500, 14_500]),
    ] {
        let wyvern = power(VeilBossKind::Wyvern, points);
        let mut effects: PowerEffects = Default::default();
        for dealt in expected {
            let (_, foe_lost, struck, foe_struck) = strike(30_000, 30_000, strength_of(wyvern, effects), Default::default());
            assert_eq!(foe_lost, dealt);
            effects = after_exchange(effects, wyvern, struck, FOE, None, foe_struck, TICK, boss_power_rules());
        }
        let another = strength(wyvern, effects, FOE + 1, boss_power_rules());
        let (_, foe_lost, struck, foe_struck) = strike(30_000, 30_000, another, Default::default());
        assert_eq!(foe_lost, 10_000);
        effects = after_exchange(effects, wyvern, struck, FOE + 1, None, foe_struck, TICK, boss_power_rules());
        assert_eq!((effects.inferno_foe, effects.inferno_hits), (FOE + 1, 1));
        let (_, foe_lost, _, _) = strike(30_000, 30_000, strength_of(wyvern, effects), Default::default());
        assert_eq!(foe_lost, 10_000);
    }
}

#[test]
fn execution_kills_all_from_its_share_and_one_troop_less_does_not() {
    for (points, enough) in array![(10_u8, 27_000_u128), (30, 21_000)] {
        let basilisk = strength_of(power(VeilBossKind::Basilisk, points), Default::default());
        let (_, foe_lost, _, foe_struck) = strike(enough, 10_000, basilisk, Default::default());
        assert_eq!((foe_lost, foe_struck.lives), (10_000, false));
        let (_, foe_lost, _, foe_struck) = strike(enough - 3, 10_000, basilisk, Default::default());
        assert_eq!((foe_lost, foe_struck.lives), (enough / 3 - 1, true));
    }
}

#[test]
fn execution_counts_the_troops_a_hit_kills_and_never_those_its_shield_took() {
    let basilisk = strength_of(power(VeilBossKind::Basilisk, 10), Default::default());
    let shielded = Strength { shield: RESOURCE_PRECISION, ..Default::default() };
    let (_, foe_lost, _, foe_struck) = strike(27_000, 10_000, basilisk, shielded);
    assert_eq!((foe_lost, foe_struck.shield), (8_999, 0));
    let (_, foe_lost, _, _) = strike(27_003, 10_000, basilisk, shielded);
    assert_eq!(foe_lost, 10_000);
}

#[test]
fn a_shield_takes_the_first_losses_and_keeps_the_rest_of_itself() {
    for (points, shield) in array![(10_u8, 1_000_u128), (30, 3_000)] {
        let ammit = power(VeilBossKind::Ammit, points);
        let given = thick_hide(ammit, 10_000 * RESOURCE_PRECISION, boss_power_rules());
        assert_eq!(given, shield * RESOURCE_PRECISION);
        let hidden = Strength { shield: given, ..Default::default() };
        let (_, foe_lost, _, foe_struck) = strike(12_000, 10_000, Default::default(), hidden);
        assert_eq!((foe_lost, foe_struck.shield), (4_000 - shield, 0));
        let (_, foe_lost, _, foe_struck) = strike(1_500, 10_000, Default::default(), hidden);
        assert_eq!((foe_lost, foe_struck.shield), (0, given - 500 * RESOURCE_PRECISION));
    }
}

#[test]
fn a_first_strike_the_shield_takes_whole_leaves_the_answer_at_full_strength() {
    let mut archers = test_troops(TroopType::Archer, TroopTier::T1, 3_000, 100);
    let mut knights = test_troops(TroopType::Knight, TroopTier::T1, 10_000, 100);
    let shield = 1_000 * RESOURCE_PRECISION;
    let battle = CombatContext {
        defender_strength: Strength { shield, ..Default::default() }, ..context(Biome::Underground),
    };
    let (_, struck) = archers
        .attack_with_context(ref knights, battle, stamina(), crate::balance::rules::TROOP_DAMAGE_CONFIG, 120, 0);
    assert_eq!(knights.count, 10_000 * RESOURCE_PRECISION);
    assert_eq!(struck.shield, shield - 800 * RESOURCE_PRECISION);
    assert_eq!(archers.count, 0);
}

#[test]
fn venom_and_charm_never_stack_and_the_larger_one_stays() {
    let struck = Struck { hit: true, lives: true, shield: 0 };
    let rules = boss_power_rules();
    for (first, second) in array![(10_u8, 30_u8), (30, 10)] {
        let mut effects: PowerEffects = Default::default();
        for points in array![first, second] {
            for kind in array![VeilBossKind::Hydra, VeilBossKind::Kitsune] {
                effects = after_exchange(effects, None, struck, FOE, power(kind, points), struck, TICK, rules);
            }
        }
        assert_eq!(effects, PowerEffects { venom: 30, venom_tick: TICK, charm: 30, ..Default::default() });
    }
    for points in POINTS.span() {
        assert_eq!(venom_loss(*points, rules), (*points).into() * RESOURCE_PRECISION);
        assert_eq!(drained(power(VeilBossKind::Kappa, *points), rules), (*points).into());
    }
}

#[test]
fn a_hit_that_deals_nothing_leaves_no_effect() {
    let missed = Struck { hit: false, lives: true, shield: 0 };
    let hydra = power(VeilBossKind::Hydra, 30);
    let effects = after_exchange(Default::default(), None, missed, FOE, hydra, missed, TICK, boss_power_rules());
    assert_eq!(effects, Default::default());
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
