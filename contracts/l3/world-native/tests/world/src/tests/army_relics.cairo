use snforge_std::fs::{FileTrait, read_txt};
use crate::army_relics::{ArmyRelic, ArmyRelics, RelicKind, decode, encode, pickup, rank_of};

#[test]
fn the_games_relics_are_four_and_keep_their_served_numbers() {
    let mut numbers = array![];
    for kind in crate::army_relics::RELIC_KINDS.span() {
        numbers.append(crate::army_relics::kind_id(*kind));
    }
    assert_eq!(numbers, array![0, 1, 3, 4]);
}

#[test]
fn every_ruin_relic_the_chain_stored_still_reads_from_its_number() {
    let cap = crate::rules::ATTRIBUTE_CAP;
    for kind in 0_u8..crate::army_relics::RELIC_KIND_COUNT {
        for rank in 1_u8..(cap + 1) {
            let relic = ArmyRelic { kind: crate::army_relics::kind_at(kind), rank };
            assert_eq!(encode(relic), kind * cap + rank);
            assert_eq!(decode(kind * cap + rank), relic);
        }
    }
}

#[test]
#[should_panic(expected: "invalid army relic")]
fn a_pickup_refuses_plunder() {
    let mut loadout: ArmyRelics = Default::default();
    let mut effect = None;
    pickup(
        ref loadout,
        ref effect,
        ArmyRelic { kind: RelicKind::Plunder, rank: 1 },
        100,
        crate::balance::rules::RELIC_SECONDS_PER_RANK,
    );
}

fn carry(key: crate::troops::ExplorerKey, kind: RelicKind, rank: u8) {
    let mut loadout = crate::logic::army_relics::read(key);
    crate::army_relics::set_rank(ref loadout, kind, rank);
    crate::logic::army_relics::write(key, loadout);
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
fn effects_expire_and_all_four_kinds_run_simultaneously() {
    let key = crate::troops::ExplorerKey { game_id: 1, explorer_id: 7 };
    for kind in crate::army_relics::RELIC_KINDS.span() {
        carry(key, *kind, 3);
        crate::logic::army_relics::activate(key, *kind, 3, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    }
    let end: u64 = 100 + 3 * crate::balance::rules::RELIC_SECONDS_PER_RANK.into();
    let mut boosts: crate::troops::TroopBoosts = Default::default();
    boosts.incr_damage_dealt_percent_num = 2000;
    crate::logic::army_relics::combat_boosts(key, ref boosts, end - 1);
    assert_eq!(boosts.incr_damage_dealt_percent_num, 5000);
    assert_eq!(boosts.decr_damage_gotten_percent_num, 1500);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::StaminaRegen, end - 1), 6000);
    let antidote = crate::army_relics::ArmyRelicEffectKey {
        game_id: key.game_id, explorer_id: key.explorer_id, kind: RelicKind::Antidote,
    };
    assert_eq!(
        crate::logic::army_relics::effect(antidote),
        Some(crate::army_relics::ArmyRelicEffect { rank: 3, expires_at: end }),
    );
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, end), 0);
    carry(key, RelicKind::Blade, 1);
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
    carry(key, RelicKind::Blade, 5);
    crate::logic::army_relics::activate(key, RelicKind::Blade, 5, 100, crate::balance::rules::RELIC_SECONDS_PER_RANK);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, 100 + 75 * 60 - 1), 5000);
    assert_eq!(crate::logic::army_relics::bonus(key, RelicKind::Blade, 100 + 75 * 60), 0);
}


#[test]
fn deep_protection_subtracts_whole_troops_at_every_rank_and_clamps_at_zero() {
    let precision = crate::rules::RESOURCE_PRECISION;
    let vitriol = crate::oaths::bit(crate::oaths::VITRIOL);
    let ordinary = array![200_u128, 180, 160, 140, 120, 100];
    let oath = array![100_u128, 80, 60, 40, 20, 0];
    for rank in 0_u8..6 {
        assert_eq!(
            crate::army_relics::deep_loss_for_army(0, 200 * precision, rank), *ordinary.at(rank.into()) * precision,
        );
        assert_eq!(
            crate::army_relics::deep_loss_for_army(vitriol, 200 * precision, rank), *oath.at(rank.into()) * precision,
        );
    }
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, 400 * precision, 5), 200 * precision);
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, 80 * precision, 5), 0);
}

#[test]
fn one_straggler_in_ten_drops_a_relic_of_its_rings_rank_and_the_four_kinds_come_alike() {
    let odds = crate::balance::expeditions::STRAGGLERS_PER_RELIC;
    assert_eq!(odds, 10);
    let mut seen: core::dict::Felt252Dict<bool> = Default::default();
    let kills = 2_000_u32;
    let mut drops = 0_u32;
    let mut kinds: core::dict::Felt252Dict<u32> = Default::default();
    for seed in 0..kills {
        let ring: u8 = (seed % 4 + 1).try_into().unwrap();
        let residue = crate::random::range(seed.into(), 'straggler relic', odds.into());
        seen.insert(residue.into(), true);
        let drop = crate::army_relics::straggler_relic(seed.into(), ring, odds);
        assert_eq!(drop.is_some(), residue == 0);
        if let Some(relic) = drop {
            assert_ne!(crate::army_relics::kind_id(relic.kind), 2);
            assert_eq!(relic.rank, ring + 1);
            drops += 1;
            let kind = crate::army_relics::kind_id(relic.kind).into();
            kinds.insert(kind, kinds.get(kind) + 1);
        }
    }
    for residue in 0_u8..odds {
        assert!(seen.get(residue.into()));
    }
    assert_eq!(crate::army_relics::RELIC_KINDS.span().len(), 4);
    println!("{} relics from {} stragglers", drops, kills);
    let expected = kills / odds.into();
    assert!(drops * 10 >= expected * 7 && drops * 10 <= expected * 13, "the drop odds are off");
    for kind in crate::army_relics::RELIC_KINDS.span() {
        let count = kinds.get(crate::army_relics::kind_id(*kind).into());
        println!("kind {}: {}", crate::army_relics::kind_id(*kind), count);
        assert!(count * 4 * 2 >= drops && count * 4 <= drops * 2, "one relic kind is favoured");
    }
}
