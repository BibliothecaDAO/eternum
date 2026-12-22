use core::dict::Felt252DictTrait;
use snforge_std::fs::{FileTrait, read_txt};
use crate::boss_powers::{Power, PowerEffects, after_exchange, drained, strength};
use crate::combat::{CombatContext, TroopsTrait};
use crate::logic::expedition_rules::boss_power_rules;
use crate::logic::family_combat::drain;
use crate::rules::{TroopDamageConfig, TroopStaminaConfig};
use crate::stamina::StaminaSourceTrait;
use crate::troops::{Stamina, TroopBoosts, TroopTier, TroopType, Troops};
use crate::veil_boss::VEIL_BOSS_KINDS;

const ATTACKER: u64 = 1;
const DEFENDER: u64 = 2;

#[derive(Copy, Drop, Serde)]
struct Side {
    category: TroopType,
    tier: TroopTier,
    count: u128,
    stamina: u64,
    fixture_tick: u64,
    damage_bonus_percent: u16,
    power: u8,
    points: u8,
    charm: u8,
    shield: u128,
    hits_in_a_row: u8,
    army: bool,
}

#[derive(Copy, Drop, Serde)]
struct Exchange {
    id: u32,
    alt: bool,
    biome: u8,
    timestamp: u64,
    current_tick: u64,
    attacker_is_structure_guard: bool,
    defender_is_structure_guard: bool,
    ambush: bool,
    attacker: Side,
    defender: Side,
    expected: Outcome,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
struct Outcome {
    attacker_loss: u128,
    defender_loss: u128,
    attacker_stamina_after: u64,
    defender_stamina_after: u64,
    attacker_shield_after: u128,
    defender_shield_after: u128,
    attacker_charm_after: u8,
    defender_charm_after: u8,
    attacker_hits_after: u8,
    defender_hits_after: u8,
}
fn check_vectors(record: bool) {
    let input = read_txt(@FileTrait::new("../fixtures/frontier-combat-v4.txt"));
    let mut fields = input.span();
    let version: u32 = Serde::deserialize(ref fields).unwrap();
    let count: u32 = Serde::deserialize(ref fields).unwrap();
    assert_eq!(version, 4);
    assert_eq!(count, 318);
    let damage: TroopDamageConfig = Serde::deserialize(ref fields).unwrap();
    let stamina: TroopStaminaConfig = Serde::deserialize(ref fields).unwrap();
    let tick_interval: u64 = Serde::deserialize(ref fields).unwrap();
    let mut surface = None;
    let mut coverage: core::dict::Felt252Dict<bool> = Default::default();
    for id in 0..count {
        let exchange: Exchange = Serde::deserialize(ref fields).unwrap();
        assert_eq!(exchange.id, id);
        assert_eq!(exchange.alt, id % 2 == 1);
        let category: u8 = exchange.defender.category.into();
        let attacker_tier = tier_index(exchange.attacker.tier);
        let defender_tier = tier_index(exchange.defender.tier);
        let guard = if exchange.defender_is_structure_guard {
            1_u8
        } else {
            0
        };
        let key: felt252 = (category * 18 + guard * 9 + defender_tier * 3 + attacker_tier).into();
        coverage.insert(key, true);
        let actual = resolve_exchange(exchange, damage, stamina, tick_interval);
        if exchange.alt {
            assert_eq!(actual, surface.unwrap());
        } else {
            surface = Some(actual);
        }
        if record {
            println!(
                "FRONTIER_EXCHANGE {} {} {} {} {} {} {} {} {} {} {}",
                id,
                actual.attacker_loss,
                actual.defender_loss,
                actual.attacker_stamina_after,
                actual.defender_stamina_after,
                actual.attacker_shield_after,
                actual.defender_shield_after,
                actual.attacker_charm_after,
                actual.defender_charm_after,
                actual.attacker_hits_after,
                actual.defender_hits_after,
            );
        } else {
            assert_eq!(actual, exchange.expected, "combat vector {} differs", id);
        }
    }
    for key in 0_u8..54 {
        assert!(coverage.get(key.into()), "missing category/tier/guard pairing");
    }
    assert!(fields.is_empty(), "trailing combat vector data");
}
fn resolve_exchange(
    exchange: Exchange, damage: TroopDamageConfig, stamina: TroopStaminaConfig, tick_interval: u64,
) -> Outcome {
    let mut attacker = troops(exchange.attacker, exchange.current_tick, tick_interval);
    let mut defender = troops(exchange.defender, exchange.current_tick, tick_interval);
    let rules = boss_power_rules();
    let (attacker_power, attacker_effects) = powers(exchange.attacker, DEFENDER);
    let (defender_power, defender_effects) = powers(exchange.defender, ATTACKER);
    let (attacker_struck, defender_struck) = attacker
        .attack_with_context(
            ref defender,
            CombatContext {
                timestamp: exchange.timestamp,
                attacker_biome: exchange.biome.into(),
                defender_biome: exchange.biome.into(),
                attacker_is_structure_guard: exchange.attacker_is_structure_guard,
                defender_is_structure_guard: exchange.defender_is_structure_guard,
                ambush: exchange.ambush,
                attacker_strength: strength(attacker_power, attacker_effects, DEFENDER, rules),
                defender_strength: strength(defender_power, defender_effects, ATTACKER, rules),
                ..Default::default(),
            },
            stamina,
            damage,
            tick_interval,
            tick_interval.try_into().unwrap(),
        );
    let attacker_after = after_exchange(
        attacker_effects, attacker_power, attacker_struck, DEFENDER, defender_power, defender_struck, 0, rules,
    );
    let defender_after = after_exchange(
        defender_effects, defender_power, defender_struck, ATTACKER, attacker_power, attacker_struck, 0, rules,
    );
    if exchange.attacker.army && attacker_struck.hit {
        drain(ref attacker, drained(defender_power, rules));
    }
    if exchange.defender.army && defender_struck.hit {
        drain(ref defender, drained(attacker_power, rules));
    }
    Outcome {
        attacker_loss: exchange.attacker.count - attacker.count,
        defender_loss: exchange.defender.count - defender.count,
        attacker_stamina_after: attacker.stamina.inline().amount,
        defender_stamina_after: defender.stamina.inline().amount,
        attacker_shield_after: attacker_after.shield,
        defender_shield_after: defender_after.shield,
        attacker_charm_after: attacker_after.charm,
        defender_charm_after: defender_after.charm,
        attacker_hits_after: attacker_after.inferno_hits,
        defender_hits_after: defender_after.inferno_hits,
    }
}
fn powers(side: Side, foe: u64) -> (Option<Power>, PowerEffects) {
    let power = if side.power == 0 {
        None
    } else {
        Some(Power { kind: *VEIL_BOSS_KINDS.span().at((side.power - 1).into()), points: side.points })
    };
    let inferno_foe = if side.hits_in_a_row == 0 {
        0
    } else {
        foe
    };
    (
        power,
        PowerEffects {
            charm: side.charm, shield: side.shield, inferno_foe, inferno_hits: side.hits_in_a_row, ..Default::default(),
        },
    )
}
fn troops(side: Side, tick: u64, tick_seconds: u64) -> Troops {
    assert!(side.damage_bonus_percent <= 40, "unexpected Battle level");
    Troops {
        category: side.category,
        tier: side.tier,
        count: side.count,
        stamina: Stamina {
            amount: side.stamina, settled_at: (side.fixture_tick * tick_seconds).try_into().unwrap(), remainder: 0,
        }
            .into(),
        boosts: TroopBoosts {
            incr_damage_dealt_percent_num: side.damage_bonus_percent * 100,
            incr_damage_dealt_end_at: ((tick + 1) * tick_seconds).try_into().unwrap(),
            decr_damage_gotten_percent_num: 0,
            decr_damage_gotten_end_at: 0,
            incr_stamina_regen_percent_num: 0,
            incr_stamina_regen_seconds_left: 0,
            incr_explore_reward_percent_num: 0,
            incr_explore_reward_end_at: 0,
        },
        battle_cooldown_end: 0,
    }
}
fn tier_index(tier: TroopTier) -> u8 {
    match tier {
        TroopTier::T1 => 0,
        TroopTier::T2 => 1,
        TroopTier::T3 => 2,
    }
}

#[test]
fn frontier_combat_matches_every_shared_exchange() {
    check_vectors(false);
}

// Run explicitly on the box; the recording script merges these contract results into the shared input file.
#[test]
#[ignore]
fn record_frontier_combat_exchanges() {
    check_vectors(true);
}
