use snforge_std::fs::{FileTrait, read_txt};
pub use world_test_support::tests::combat_formula::*;

fn frontier_damage() -> TroopDamageConfig {
    crate::balance::rules::TROOP_DAMAGE_CONFIG
}

fn fight_stamina() -> TroopStaminaConfig {
    TroopStaminaConfig {
        damage_stamina_refund: false,
        stamina_attack_req: 50,
        stamina_defense_req: 0,
        stamina_gain_per_tick: 0,
        ..stamina_config(),
    }
}

fn exchange(ref attacker: Troops, ref defender: Troops, battle: CombatContext) -> (u128, u128) {
    let (before_a, before_b) = (attacker.count, defender.count);
    attacker.attack_with_context(ref defender, battle, fight_stamina(), frontier_damage(), 120, 0);
    ((before_a - attacker.count) / RESOURCE_PRECISION, (before_b - defender.count) / RESOURCE_PRECISION)
}

fn field() -> CombatContext {
    context(Biome::Underground)
}

#[test]
fn equal_knights_fall_together_in_one_attack() {
    let mut attacker = test_troops(TroopType::Knight, TroopTier::T1, 10000, 100);
    let mut defender = attacker;
    assert_eq!(exchange(ref attacker, ref defender, field()), (10000, 10000));
    assert_eq!(attacker.stamina.inline().amount, 50);
}

#[test]
fn a_melee_guard_killed_in_one_attack_still_costs_knights_half_its_strength_and_archers_nothing() {
    let guard = CombatContext { defender_is_structure_guard: true, ..field() };
    let mut knights = test_troops(TroopType::Knight, TroopTier::T1, 25000, 100);
    let mut melee = test_troops(TroopType::Knight, TroopTier::T1, 4000, 100);
    assert_eq!(exchange(ref knights, ref melee, guard), (2000, 4000));
    let mut archers = test_troops(TroopType::Archer, TroopTier::T1, 25000, 100);
    let mut melee = test_troops(TroopType::Knight, TroopTier::T1, 4000, 100);
    assert_eq!(exchange(ref archers, ref melee, guard), (0, 4000));
}

#[test]
fn defending_archers_only_deal_melee_damage_against_knights() {
    let mut knights = test_troops(TroopType::Knight, TroopTier::T1, 25000, 100);
    let mut ranged = test_troops(TroopType::Archer, TroopTier::T1, 4000, 100);
    assert_eq!(exchange(ref knights, ref ranged, field()), (1500, 4000));
}

#[test]
fn an_automatic_ambush_resolves_even_with_an_empty_bar() {
    for (foe, count, army, lost, killed) in array![
        (TroopType::Archer, 4_000_u128, TroopType::Knight, 2_700_u128, 4_000_u128),
        (TroopType::Knight, 8_000, TroopType::Knight, 4_000, 8_000),
        (TroopType::Knight, 8_000, TroopType::Archer, 4_000, 8_000),
    ] {
        let mut ambusher = test_troops(foe, TroopTier::T1, count, 0);
        let mut defender = test_troops(army, TroopTier::T1, 25_000, 100);
        assert_eq!(exchange(ref ambusher, ref defender, CombatContext { ambush: true, ..field() }), (killed, lost));
        assert_eq!(defender.stamina.inline().amount, 100);
        assert_eq!(ambusher.stamina.inline().amount, 0);
    }
}

#[test]
fn a_knight_guarding_a_structure_takes_the_losses_it_takes_in_the_field() {
    for attacker_is_structure_guard in array![false, true] {
        for defender_is_structure_guard in array![false, true] {
            let mut attacker = test_troops(TroopType::Knight, TroopTier::T1, 25000, 100);
            let mut defender = test_troops(TroopType::Knight, TroopTier::T1, 25000, 100);
            let battle = CombatContext { attacker_is_structure_guard, defender_is_structure_guard, ..field() };
            assert_eq!(exchange(ref attacker, ref defender, battle), (25000, 25000));
        }
    }
}

#[test]
fn skill_executes_below_but_not_at_a_tenth_after_the_volley() {
    let battle = CombatContext { attacker_oaths: crate::oaths::bit(crate::oaths::SKILL), ..field() };
    for (count, losses) in array![(2727_u128, 50_u128), (2730, 0)] {
        let mut attacker = test_troops(TroopType::Archer, TroopTier::T1, count, 100);
        let mut defender = test_troops(TroopType::Knight, TroopTier::T1, 1000, 100);
        assert_eq!(exchange(ref attacker, ref defender, battle), (losses, 1000));
    }
}

#[test]
fn combat_boosts_change_casualties_until_their_end_time() {
    for damage in array![true, false] {
        let mut boosted = test_troops(TroopType::Knight, TroopTier::T2, 10000, 120);
        if damage {
            boosted.boosts.incr_damage_dealt_percent_num = 5000;
            boosted.boosts.incr_damage_dealt_end_at = 77;
        } else {
            boosted.boosts.decr_damage_gotten_percent_num = 5000;
            boosted.boosts.decr_damage_gotten_end_at = 77;
        }
        for now in array![76_u64, 77] {
            let plain = test_troops(TroopType::Knight, TroopTier::T2, 10000, 120);
            let mut attacker = if damage {
                boosted
            } else {
                plain
            };
            let mut defender = if damage {
                plain
            } else {
                boosted
            };
            let mut plain_attacker = plain;
            let mut plain_defender = plain;
            let battle = CombatContext { timestamp: now, ..field() };
            attacker.attack_with_context(ref defender, battle, stamina_config(), frontier_damage(), 60, 60);
            plain_attacker.attack_with_context(ref plain_defender, battle, stamina_config(), frontier_damage(), 60, 60);
            if now == 77 {
                assert_eq!(defender.count, plain_defender.count);
                assert_eq!(attacker.count, plain_attacker.count);
            } else if damage {
                assert_eq!(defender.count, 0);
                assert!(attacker.count > plain_attacker.count);
            } else {
                assert!(defender.count > plain_defender.count, "an active defence boost must reduce casualties");
            }
        }
    }
}

#[test]
fn mutual_volleys_can_kill_before_melee() {
    let mut attacker = test_troops(TroopType::Archer, TroopTier::T1, 1000, 100);
    let mut defender = test_troops(TroopType::Archer, TroopTier::T1, 300, 100);
    assert_eq!(exchange(ref attacker, ref defender, field()), (90, 300));
}

#[test]
fn frontier_bow_exchanges_match_the_browser_receipts_against_a_beast_and_a_knight_slot() {
    let values = read_txt(@FileTrait::new("../fixtures/frontier-marks.txt"));
    let mut fields = values.span();
    let damage = frontier_damage();
    let stamina = TroopStaminaConfig {
        damage_stamina_refund: false,
        stamina_attack_req: 10,
        stamina_defense_req: 0,
        stamina_gain_per_tick: 0,
        ..stamina_config(),
    };
    for defender_is_structure_guard in array![false, true] {
        let mut attacker = test_troops(TroopType::Archer, TroopTier::T1, 1000, 100);
        let mut defender = test_troops(TroopType::Knight, TroopTier::T1, 1000, 100);

        let (before_a, before_b, after_a, after_b): (u128, u128, u128, u128) = Serde::deserialize(ref fields).unwrap();
        assert_eq!(attacker.count, before_a * RESOURCE_PRECISION);
        assert_eq!(defender.count, before_b * RESOURCE_PRECISION);
        attacker
            .attack_with_context(
                ref defender,
                CombatContext { defender_is_structure_guard, ..context(Biome::Underground) },
                stamina,
                damage,
                120,
                0,
            );
        assert_eq!(attacker.count, after_a * RESOURCE_PRECISION);
        assert_eq!(defender.count, after_b * RESOURCE_PRECISION);
        assert_eq!(attacker.stamina.inline().amount, 90);
    }
    assert!(fields.is_empty());
}

#[test]
fn oath_damage_matches_the_shared_vectors_for_both_sides_and_guard_roles() {
    let values = read_txt(@FileTrait::new("../fixtures/oath-damage.txt"));
    let mut fields = values.span();
    assert_eq!(fields.len(), 280);
    let damage = frontier_damage();
    let stamina = TroopStaminaConfig {
        damage_stamina_refund: false,
        stamina_attack_req: 10,
        stamina_defense_req: 0,
        stamina_gain_per_tick: 0,
        ..stamina_config(),
    };
    while !fields.is_empty() {
        let (
            a, b, attacker_oaths, defender_oaths, attacker_is_structure_guard, defender_is_structure_guard,
        ): (TroopType, TroopType, u16, u16, bool, bool) =
            Serde::deserialize(
            ref fields,
        )
            .unwrap();
        let (before_a, before_b, after_a, after_b): (u128, u128, u128, u128) = Serde::deserialize(ref fields).unwrap();
        let mut attacker = test_troops(a, TroopTier::T1, before_a, 100);
        let mut defender = test_troops(b, TroopTier::T1, before_b, 100);
        attacker
            .attack_with_context(
                ref defender,
                CombatContext {
                    attacker_oaths,
                    defender_oaths,
                    attacker_is_structure_guard,
                    defender_is_structure_guard,
                    ..context(Biome::Underground),
                },
                stamina,
                damage,
                120,
                0,
            );
        assert_eq!(attacker.count, after_a * RESOURCE_PRECISION);
        assert_eq!(defender.count, after_b * RESOURCE_PRECISION);
        assert_eq!(attacker.stamina.inline().amount, 90);
        assert_eq!(defender.stamina.inline().amount, 100);
    }
}

#[test]
fn the_twins_add_the_shared_vectors_share_of_the_companion_damage_in_whole_troops() {
    let values = read_txt(@FileTrait::new("../fixtures/oath-twins.txt"));
    let mut fields = values.span();
    assert_eq!(fields.len(), 72);
    let (stamina, damage) = oath_fight_configs();
    while !fields.is_empty() {
        let (attacker_oaths, a, b, c): (u16, TroopType, TroopType, TroopType) = Serde::deserialize(ref fields).unwrap();
        let (before_a, before_b, companion, after_a, after_b): (u128, u128, u128, u128, u128) = Serde::deserialize(
            ref fields,
        )
            .unwrap();
        let mut attacker = test_troops(a, TroopTier::T1, before_a, 100);
        let mut defender = test_troops(b, TroopTier::T1, before_b, 100);
        let combat = CombatContext { attacker_oaths, ..context(Biome::Underground) };
        let twin = crate::oaths::twin_damage(attacker_oaths, a, test_troops(c, TroopTier::T1, companion, 100));
        attacker
            .attack_with_context(
                ref defender, CombatContext { attacker_twin_damage: twin, ..combat }, stamina, damage, 120, 0,
            );
        assert_eq!(attacker.count, after_a * RESOURCE_PRECISION);
        assert_eq!(defender.count, after_b * RESOURCE_PRECISION);
    }
}

fn oath_fight_configs() -> (TroopStaminaConfig, TroopDamageConfig) {
    (
        TroopStaminaConfig {
            damage_stamina_refund: false,
            stamina_attack_req: 10,
            stamina_defense_req: 0,
            stamina_gain_per_tick: 0,
            ..stamina_config(),
        },
        frontier_damage(),
    )
}

fn oath_attack(attacker_oaths: u16, bar: u64, defenders: u128) -> (Troops, Troops) {
    let (stamina, damage) = oath_fight_configs();
    let mut attacker = test_troops(TroopType::Knight, TroopTier::T1, 1000, bar);
    let mut defender = test_troops(TroopType::Knight, TroopTier::T1, defenders, 100);
    attacker
        .attack_with_context(
            ref defender, CombatContext { attacker_oaths, ..context(Biome::Underground) }, stamina, damage, 120, 0,
        );
    (attacker, defender)
}

#[test]
fn skill_works_with_a_full_or_empty_remaining_bar() {
    let skill = crate::oaths::bit(crate::oaths::SKILL);
    for bar in array![10_u64, 100] {
        let (winner, loser) = oath_attack(skill, bar, 1000);
        assert_eq!((winner.count, loser.count), (187 * RESOURCE_PRECISION, 0));
    }
}

#[test]
fn fury_gives_back_half_the_cost_of_an_attack_that_beats_its_target() {
    let fury = crate::oaths::bit(crate::oaths::FURY);
    for (oaths, defenders, left) in array![(fury, 1_u128, 95_u64), (0, 1, 90), (fury, 1000, 90)] {
        let (attacker, _) = oath_attack(oaths, 100, defenders);
        assert_eq!(attacker.stamina.inline().amount, left);
    }
}
