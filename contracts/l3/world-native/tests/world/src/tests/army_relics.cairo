use snforge_std::fs::{FileTrait, read_txt};
use crate::army_relics::{ArmyRelic, ArmyRelics, RelicKind, decode, encode, pickup, rank_of};

#[test]
fn all_twenty_five_relics_round_trip_without_an_empty_code() {
    let cap = crate::rules::ATTRIBUTE_CAP;
    for kind in 0_u8..crate::army_relics::RELIC_KIND_COUNT {
        for rank in 1_u8..(cap + 1) {
            let relic = ArmyRelic { kind: crate::army_relics::kind_at(kind), rank };
            assert_eq!(encode(relic), kind * cap + rank);
            assert_eq!(decode(encode(relic)), relic);
        }
    }
}

fn effect_at(rank: u8, expires_at: u64) -> Option<crate::army_relics::ArmyRelicEffect> {
    if rank == 0 {
        None
    } else {
        Some(crate::army_relics::ArmyRelicEffect { rank, expires_at })
    }
}

#[test]
fn relic_pickups_match_all_shared_cases_and_permanent_outcome_tags() {
    let data = read_txt(@FileTrait::new("../fixtures/relic-pickup.txt"));
    let mut fields = data.span();
    let mut rows = 0_u32;
    while !fields.is_empty() {
        let (
            seconds, now, rank, end, carried, found, rank_after, end_after, carried_after, tag,
        ): (u32, u64, u8, u64, u8, u8, u8, u64, u8, felt252) =
            Serde::deserialize(
            ref fields,
        )
            .unwrap();
        let kind = RelicKind::Antidote;
        let mut loadout: ArmyRelics = Default::default();
        let mut effect = effect_at(rank, end);
        crate::army_relics::set_rank(ref loadout, kind, carried);
        let (_, _, outcome) = pickup(ref loadout, ref effect, ArmyRelic { kind, rank: found }, now, seconds);
        let mut wire = array![];
        outcome.serialize(ref wire);
        assert_eq!(wire.span(), array![tag].span());
        assert_eq!(rank_of(loadout, kind), carried_after);
        assert_eq!(effect, effect_at(rank_after, end_after));
        rows += 1;
    }
    assert_eq!(rows, 760);
}

#[test]
fn vitriol_and_a_rank_five_antidote_each_take_a_hundred_troops_a_tick_off_deep_poison() {
    let troops = crate::rules::RESOURCE_PRECISION;
    let vitriol = crate::oaths::bit(crate::oaths::VITRIOL);
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, 300 * troops, 0), 200 * troops);
    assert_eq!(crate::army_relics::deep_loss_for_army(0, 300 * troops, 5), 200 * troops);
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, 300 * troops, 5), 100 * troops);
}

#[test]
fn antidote_and_vitriol_loss_match_the_client_vectors() {
    let data = read_txt(@FileTrait::new("../fixtures/antidote-deep-loss.txt"));
    let mut fields = data.span();
    let mut rows: u32 = 0;
    while !fields.is_empty() {
        let (
            oaths, base, rank, troops, last_tick, expiry_tick, end_tick, expected_loss, expected_troops,
        ): (u16, u128, u8, u128, u64, u64, u64, u128, u128) =
            Serde::deserialize(
            ref fields,
        )
            .unwrap();
        assert_eq!(crate::army_relics::deep_loss_for_army(oaths, base, rank), expected_loss);
        assert_eq!(
            crate::army_relics::deep_troops_after_ticks(troops, oaths, base, rank, last_tick, expiry_tick, end_tick),
            expected_troops,
        );
        rows += 1;
    }
    assert_eq!(rows, 9);
}

#[test]
fn effects_expire_and_all_five_kinds_run_simultaneously() {
    let key = crate::troops::ExplorerKey { game_id: 1, explorer_id: 7 };
    let site = crate::resources::ResourceKey { game_id: 1, entity_id: 9 };
    for kind_id in 0_u8..5 {
        let kind = crate::army_relics::kind_at(kind_id);
        crate::logic::army_relics::store_ruin(site, ArmyRelic { kind, rank: 3 });
        crate::logic::army_relics::award(key, site, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
        crate::logic::army_relics::activate(key, kind, 3, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    }
    let end: u64 = 100 + 3 * crate::balance::rules::RELIC_SECONDS_PER_RANK.into();
    let mut boosts: crate::troops::TroopBoosts = Default::default();
    boosts.incr_damage_dealt_percent_num = 2000;
    crate::logic::army_relics::combat_boosts(key, ref boosts, end - 1);
    assert_eq!(boosts.incr_damage_dealt_percent_num, 5000);
    assert_eq!(boosts.decr_damage_gotten_percent_num, 1500);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Plunder, end - 1), 6000);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::StaminaRegen, end - 1), 6000);
    let antidote = crate::army_relics::ArmyRelicEffectKey {
        game_id: key.game_id, explorer_id: key.explorer_id, kind: RelicKind::Antidote,
    };
    assert_eq!(
        crate::logic::army_relics::effect(antidote),
        Some(crate::army_relics::ArmyRelicEffect { rank: 3, expires_at: end }),
    );
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, end), 0);
    crate::logic::army_relics::store_ruin(site, decode(1));
    crate::logic::army_relics::award(key, site, end, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    crate::logic::army_relics::activate(key, RelicKind::Blade, 1, end, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, end + 1), 1000);
    crate::logic::army_relics::destroy(key);
    assert_eq!(crate::logic::army_relics::read(key), Default::default());
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, end + 1), 0);
    assert!(crate::logic::army_relics::effect(antidote).is_none());
}

#[test]
fn a_rank_five_relic_switched_on_ends_after_75_minutes() {
    let key = crate::troops::ExplorerKey { game_id: 1, explorer_id: 7 };
    let site = crate::resources::ResourceKey { game_id: 1, entity_id: 9 };
    crate::logic::army_relics::store_ruin(site, ArmyRelic { kind: RelicKind::Blade, rank: 5 });
    crate::logic::army_relics::award(key, site, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    crate::logic::army_relics::activate(key, RelicKind::Blade, 5, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, 100 + 75 * 60 - 1), 5000);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, 100 + 75 * 60), 0);
}

#[test]
fn plunder_doubles_only_labor_and_essence_at_legendary() {
    let key = crate::troops::ExplorerKey { game_id: 1, explorer_id: 7 };
    let site = crate::resources::ResourceKey { game_id: 1, entity_id: 9 };
    crate::logic::army_relics::store_ruin(site, ArmyRelic { kind: RelicKind::Plunder, rank: 5 });
    crate::logic::army_relics::award(key, site, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    crate::logic::army_relics::activate(key, RelicKind::Plunder, 5, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    for resource_type in array![crate::resources::LABOR, crate::resources::ESSENCE, crate::resources::WHEAT] {
        let reward = crate::resources::ResourceAmount { resource_type, amount: 500 };
        assert_eq!(
            crate::logic::army_relics::site_reward(key, reward, 101).amount,
            if resource_type == crate::resources::WHEAT {
                500
            } else {
                1000
            },
        );
        assert_eq!(crate::logic::army_relics::site_reward(key, reward, 9100), reward);
    }
    assert_eq!(rank_of(crate::logic::army_relics::read(key), RelicKind::Plunder), 0);
}

#[test]
fn deep_protection_subtracts_whole_troops_at_every_rank_and_clamps_at_zero() {
    let precision = crate::rules::RESOURCE_PRECISION;
    let vitriol = crate::oaths::bit(crate::oaths::VITRIOL);
    let ordinary = array![200_u128, 190, 180, 170, 160, 150];
    let oath = array![150_u128, 140, 130, 120, 110, 100];
    for rank in 0_u8..6 {
        assert_eq!(
            crate::army_relics::deep_loss_for_army(0, 200 * precision, rank), *ordinary.at(rank.into()) * precision,
        );
        assert_eq!(
            crate::army_relics::deep_loss_for_army(vitriol, 200 * precision, rank), *oath.at(rank.into()) * precision,
        );
    }
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, 400 * precision, 5), 300 * precision);
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, 80 * precision, 5), 0);
}
