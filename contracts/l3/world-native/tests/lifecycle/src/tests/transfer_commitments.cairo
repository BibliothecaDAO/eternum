use snforge_std::fs::{FileTrait, read_txt};
use snforge_std::interact_with_state;
use starknet::storage::StorageMapWriteAccess;
use world_test_support::tests::resource_commands::size_army;
use crate::army_relics::{ArmyRelicEffect, ArmyRelics, RelicKind, kind_id, set_rank};
use crate::guards::{Guard, GuardKey};
use crate::troop_management::{Army, GuardSlot, TransferTroopsCommand};
use crate::troops::{ExplorerKey, TroopBoosts, TroopSlotKey, Troops};
use super::army_activity::{army, slot_army};
use super::deep_sites::{deployed, site};

type ArmyRelicVector = (u8, u8, u64);
type GuardRelicVector = (u8, u32);

#[derive(Drop, Serde)]
struct Loadouts {
    timestamp: u64,
    army_oaths: u16,
    blade: ArmyRelicVector,
    ward: ArmyRelicVector,
    plunder: ArmyRelicVector,
    stamina: ArmyRelicVector,
    antidote: ArmyRelicVector,
    guard_oaths: u16,
    guard_blade: GuardRelicVector,
    guard_ward: GuardRelicVector,
    guard_antidote: GuardRelicVector,
    source_stamina: u16,
    source_oath_slots: u8,
    target_stamina: u16,
    target_oath_slots: u8,
}

fn seed_armies(loadouts: @Loadouts, source: ExplorerKey, target: ExplorerKey) {
    crate::logic::progression::write(
        source,
        crate::progression::ArmyProgress {
            oaths: *loadouts.army_oaths, oath_slots: *loadouts.source_oath_slots, ..Default::default(),
        },
    );
    crate::logic::progression::write(
        target, crate::progression::ArmyProgress { oath_slots: *loadouts.target_oath_slots, ..Default::default() },
    );
    for (key, level) in array![(source, *loadouts.source_stamina), (target, *loadouts.target_stamina)] {
        crate::state::write().troops.stamina_levels.write((key.game_id, key.explorer_id), level);
    }
    let mut relics: ArmyRelics = Default::default();
    for (kind, (carried, rank, expiry)) in array![
        (RelicKind::Blade, *loadouts.blade), (RelicKind::Ward, *loadouts.ward), (RelicKind::Plunder, *loadouts.plunder),
        (RelicKind::StaminaRegen, *loadouts.stamina), (RelicKind::Antidote, *loadouts.antidote),
    ] {
        set_rank(ref relics, kind, carried);
        if rank != 0 {
            crate::state::write()
                .relics
                .army_relic_effects
                .write((source.game_id, source.explorer_id, kind_id(kind)), Some((rank, expiry)));
        }
    }
    crate::logic::army_relics::write(source, relics);
}

fn seed_guard(loadouts: @Loadouts, key: GuardKey, count: u128, loaded: bool) {
    if !loaded {
        crate::logic::guards::GuardState::save(
            key, Guard { troops: Troops { count, ..Default::default() }, ..Default::default() },
        );
        return;
    }
    let (blade, blade_expiry) = *loadouts.guard_blade;
    let (ward, ward_expiry) = *loadouts.guard_ward;
    let (rank, expires_at) = *loadouts.guard_antidote;
    let boosts = TroopBoosts {
        incr_damage_dealt_percent_num: (Into::<u8, u32>::into(blade) * crate::rules::RELIC_BLADE_BPS)
            .try_into()
            .unwrap(),
        incr_damage_dealt_end_at: blade_expiry,
        decr_damage_gotten_percent_num: (Into::<u8, u32>::into(ward) * crate::rules::RELIC_WARD_BPS)
            .try_into()
            .unwrap(),
        decr_damage_gotten_end_at: ward_expiry,
        ..Default::default(),
    };
    crate::logic::guards::GuardState::save(
        key,
        Guard {
            troops: Troops { count, boosts, ..Default::default() },
            oaths: *loadouts.guard_oaths,
            antidote: ArmyRelicEffect { rank, expires_at: expires_at.into() },
            ..Default::default(),
        },
    );
}

#[test]
fn troop_transfer_commitments_match_the_shared_vectors() {
    let vectors = read_txt(@FileTrait::new("../fixtures/troop-transfer-commitments.txt"));
    let mut fields = vectors.span();
    let loadouts: Loadouts = Serde::deserialize(ref fields).unwrap();
    let (d, game_id) = super::aspects::setup_aspects(113);
    let structure_id = site(d, game_id, crate::rules::DEEP_MINE).entity_id;
    let source = deployed(d, game_id, 1, 600);
    let home = army(d, source).owner;
    let target = ExplorerKey {
        game_id, explorer_id: slot_army(d, TroopSlotKey { game_id, structure_id: home, category: 0, slot: 1 }),
    };
    let guard = GuardKey { game_id, structure_id, slot: 0 };
    let slot = Army::Guard(GuardSlot { structure_id, slot: guard.slot });
    let precision = crate::rules::RESOURCE_PRECISION;
    let mut rows = 0;
    while !fields.is_empty() {
        let (from, to, source_count, target_count, loaded, expected): (u8, u8, u128, u128, bool, felt252) =
            Serde::deserialize(
            ref fields,
        )
            .unwrap();
        size_army(d, source, if from == 0 {
            source_count
        } else {
            target_count
        });
        if to == 0 {
            size_army(d, target, target_count);
        }
        let command = TransferTroopsCommand {
            source: if from == 0 {
                Army::Explorer(source.explorer_id)
            } else {
                slot
            },
            target: if to == 0 {
                Army::Explorer(target.explorer_id)
            } else {
                slot
            },
            amount: source_count * precision,
            expected_source_ends: true,
            expected_target_empty: target_count == 0,
            expected_loadout: expected,
        };
        let actual = interact_with_state(
            d.games,
            || {
                seed_armies(@loadouts, source, target);
                if from == 1 || to == 1 {
                    let count = if from == 1 {
                        source_count
                    } else {
                        target_count
                    };
                    seed_guard(@loadouts, guard, count * precision, loaded);
                }
                crate::logic::transfer_loadout::commitment(game_id, command, loadouts.timestamp)
            },
        );
        assert_eq!(actual, expected, "shared transfer vector {}", rows);
        rows += 1;
    }
    assert_eq!(rows, 5);
}
