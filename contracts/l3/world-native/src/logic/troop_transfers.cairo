use starknet::ContractAddress;
use crate::logic::combat::resources_dispatcher;
use crate::resources::{IResourceOperationsDispatcherTrait, ResourceKey};
use crate::rules::SliceRules;
use crate::stamina::StaminaSourceTrait;
use crate::troops::{Coord, ExplorerKey, ExplorerTroops, Troops};

#[derive(Copy, Drop)]
struct ManagedArmy {
    troops: Troops,
    home: u64,
    coord: Coord,
    level: u8,
}

fn read_managed_army(
    game_id: u32,
    actor: ContractAddress,
    army: crate::troop_management::Army,
    timestamp: u64,
    game_context: crate::commands::ExecutionContext,
) -> ManagedArmy {
    match army {
        crate::troop_management::Army::Explorer(id) => {
            let explorer = crate::logic::troops::authorized_explorer(
                ExplorerKey { game_id, explorer_id: id }, actor, timestamp, game_context,
            );
            let home = crate::logic::troops::owned_structure(game_id, explorer.owner, actor);
            ManagedArmy { troops: explorer.troops, home: explorer.owner, coord: explorer.coord, level: home.base.level }
        },
        crate::troop_management::Army::Guard(slot) => {
            let home = crate::logic::troops::guarded_structure(game_id, slot.structure_id, actor);
            assert!(slot.slot < home.base.troop_max_guard_count, "invalid guard slot");
            let guard = crate::logic::boss_powers::settled_guard(
                crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot }, game_context,
            );
            ManagedArmy {
                troops: guard.troops,
                home: slot.structure_id,
                coord: crate::structures::structure_coord(ResourceKey { game_id, entity_id: slot.structure_id }),
                level: home.base.level,
            }
        },
    }
}

pub fn transfer_troops(
    game_id: u32,
    actor: ContractAddress,
    command: crate::troop_management::TransferTroopsCommand,
    rules: SliceRules,
    timestamp: u64,
    game_context: crate::commands::ExecutionContext,
) {
    crate::troop_management::assert_amount(command.amount);
    let mut source = read_managed_army(game_id, actor, command.source, timestamp, game_context);
    let mut target = read_managed_army(game_id, actor, command.target, timestamp, game_context);
    assert!(crate::geometry::adjacent(source.coord, target.coord), "armies are not adjacent");
    assert!(source.troops.count != 0, "transfer source has no troops");
    assert!(command.amount <= source.troops.count, "insufficient source troops");
    let target_is_explorer = match command.target {
        crate::troop_management::Army::Explorer(_) => {
            assert!(target.troops.count != 0, "target explorer is dead");
            true
        },
        crate::troop_management::Army::Guard(_) => {
            assert!(
                match command.source {
                    crate::troop_management::Army::Explorer(_) => true,
                    _ => false,
                },
                "guard to guard transfer is unsupported",
            );
            false
        },
    };
    let target_is_site = match command.target {
        crate::troop_management::Army::Guard(slot) => {
            crate::logic::deep_garrisons::is_site(game_id, slot.structure_id)
        },
        _ => false,
    };
    let source_ends = source.troops.count == command.amount;
    let target_empty = target.troops.count == 0;
    assert_deep_transfer(game_id, command, source.home, source.troops, target.home, game_context);
    if source_ends != command.expected_source_ends {
        if source_ends {
            panic!("transfer source now ends");
        }
        panic!("transfer source no longer ends");
    }
    if target_empty != command.expected_target_empty {
        if target_empty {
            panic!("transfer slot is now empty");
        }
        panic!("transfer slot now holds troops");
    }
    if !target_empty {
        crate::troop_management::assert_matching(source.troops, target.troops);
    }
    assert!(
        command.expected_loadout == crate::logic::transfer_loadout::commitment(game_id, command, timestamp),
        "transfer loadout changed",
    );
    let seat_loadout = target_is_site && target_empty && source_ends;
    let copy_loadout = !target_is_explorer && (!target_is_site || seat_loadout);
    let (source_oaths, source_blade, source_ward) = if copy_loadout {
        guard_loadout(game_id, command.source, timestamp, game_context)
    } else {
        (0, (0, 0), (0, 0))
    };
    let antidote = if seat_loadout {
        give_up_oaths(game_id, command.source);
        guard_antidote(game_id, command.source, timestamp)
    } else {
        Default::default()
    };
    let ailments = crate::logic::boss_powers::ailments(game_id, command.source);
    source.troops.count -= command.amount;
    crate::troop_management::merge_timers(ref source.troops, ref target.troops, rules, timestamp);
    apply_transfer_source(game_id, command.source, source.troops, command.amount, target_is_explorer, game_context);
    match command.target {
        crate::troop_management::Army::Explorer(id) => {
            target.troops.count += command.amount;
            crate::troop_management::assert_size(target.troops, target.level, rules);
            resources_dispatcher(game_id)
                .change_explorer_capacity(
                    ResourceKey { game_id, entity_id: id },
                    command.amount,
                    true,
                    crate::commands::resource_context(game_context),
                );
            crate::logic::troops::TroopState::update_troops(ExplorerKey { game_id, explorer_id: id }, target.troops);
        },
        crate::troop_management::Army::Guard(slot) => {
            let key = crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot };
            let mut guard = crate::guards::Guard { troops: target.troops, ..crate::logic::guards::guard(key) };
            let empty = guard.troops.count == 0;
            let mut home = crate::logic::troops::guarded_structure(game_id, slot.structure_id, actor);
            if target_is_site {
                home.base.level = source.level;
                guard.destroyed_tick = 0;
            }
            crate::logic::guards::add_troops(
                key, ref guard, source.troops, command.amount, home, rules, timestamp, false,
            );
            if empty {
                guard.oaths = source_oaths;
                guard.antidote = antidote;
                guard.troops.boosts = Default::default();
            }
            if copy_loadout {
                merge_guard_boosts(ref guard.troops.boosts, source_blade, source_ward, timestamp);
            }
            crate::logic::guards::GuardState::save(key, guard);
            if target_is_site {
                crate::logic::deep_garrisons::record(key, source.home);
            }
        },
    }
    crate::logic::boss_powers::share_ailments(game_id, ailments, command.target, game_context);
    if let crate::troop_management::Army::Guard(slot) = command.source {
        if crate::logic::deep_garrisons::is_site(game_id, slot.structure_id) {
            crate::logic::deep_garrisons::record(
                crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot }, target.home,
            );
        }
    }
}

fn assert_deep_transfer(
    game_id: u32,
    command: crate::troop_management::TransferTroopsCommand,
    source_home: u64,
    source_troops: Troops,
    target_home: u64,
    game_context: crate::commands::ExecutionContext,
) {
    if let crate::troop_management::Army::Guard(slot) = command.target {
        if crate::logic::deep_garrisons::is_site(game_id, slot.structure_id) {
            crate::logic::deep_garrisons::assert_garrison(
                crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot },
                source_home,
                source_troops,
                game_context,
            );
        }
    }
    if let crate::troop_management::Army::Guard(slot) = command.source {
        if crate::logic::deep_garrisons::is_site(game_id, slot.structure_id) {
            crate::logic::deep_garrisons::assert_withdraw(
                crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot },
                target_home,
                game_context,
            );
        }
    }
}

fn apply_transfer_source(
    game_id: u32,
    source: crate::troop_management::Army,
    mut troops: Troops,
    amount: u128,
    check_weight: bool,
    game_context: crate::commands::ExecutionContext,
) {
    match source {
        crate::troop_management::Army::Explorer(id) => {
            let key = ResourceKey { game_id, entity_id: id };
            resources_dispatcher(game_id)
                .change_explorer_capacity(key, amount, false, crate::commands::resource_context(game_context));
            if check_weight {
                let weight = crate::logic::resources::weight(key);
                assert!(weight.weight <= weight.capacity, "source explorer would be overweight");
            }
            let explorer_key = ExplorerKey { game_id, explorer_id: id };
            if troops.count == 0 {
                crate::logic::troops::destroy_explorer(
                    explorer_key, ExplorerTroops { troops, ..crate::logic::troops::explorer(explorer_key).unwrap() },
                );
            } else {
                crate::logic::troops::TroopState::update_troops(explorer_key, troops);
            }
        },
        crate::troop_management::Army::Guard(slot) => {
            let key = crate::guards::GuardKey { game_id, structure_id: slot.structure_id, slot: slot.slot };
            let mut guard = crate::guards::Guard { troops, ..crate::logic::guards::guard(key) };
            if guard.troops.count == 0 {
                guard.troops.stamina.reset();
                guard.troops.boosts = Default::default();
                guard.oaths = 0;
            }
            crate::logic::guards::GuardState::save(key, guard);
        },
    }
}

fn guard_loadout(
    game_id: u32, source: crate::troop_management::Army, timestamp: u64, context: crate::commands::ExecutionContext,
) -> (u16, (u16, u32), (u16, u32)) {
    let crate::troop_management::Army::Explorer(explorer_id) = source else {
        panic!("guard transfer requires a field army");
    };
    let key = ExplorerKey { game_id, explorer_id };
    (
        crate::logic::progression::held_oaths(key, context),
        crate::logic::army_relics::active_boost(key, crate::army_relics::RelicKind::Blade, timestamp),
        crate::logic::army_relics::active_boost(key, crate::army_relics::RelicKind::Ward, timestamp),
    )
}

fn give_up_oaths(game_id: u32, source: crate::troop_management::Army) {
    if let crate::troop_management::Army::Explorer(explorer_id) = source {
        crate::logic::progression::give_up_oaths(ExplorerKey { game_id, explorer_id });
    }
}

fn guard_antidote(
    game_id: u32, source: crate::troop_management::Army, timestamp: u64,
) -> crate::army_relics::ArmyRelicEffect {
    let crate::troop_management::Army::Explorer(explorer_id) = source else {
        panic!("guard transfer requires a field army");
    };
    let key = crate::army_relics::ArmyRelicEffectKey {
        game_id, explorer_id, kind: crate::army_relics::RelicKind::Antidote,
    };
    match crate::logic::army_relics::effect(key) {
        Some(active) => if timestamp < active.expires_at {
            active
        } else {
            Default::default()
        },
        None => Default::default(),
    }
}

fn merge_guard_boosts(ref boosts: crate::troops::TroopBoosts, blade: (u16, u32), ward: (u16, u32), timestamp: u64) {
    let (blade_bps, blade_end) = blade;
    let (ward_bps, ward_end) = ward;
    if boosts.incr_damage_dealt_end_at != 0
        && !crate::relics::bonus_active(boosts.incr_damage_dealt_end_at, timestamp) {
        boosts.incr_damage_dealt_percent_num = 0;
        boosts.incr_damage_dealt_end_at = 0;
    }
    if blade_bps > boosts.incr_damage_dealt_percent_num
        || (blade_bps != 0
            && blade_bps == boosts.incr_damage_dealt_percent_num
            && blade_end > boosts.incr_damage_dealt_end_at) {
        boosts.incr_damage_dealt_percent_num = blade_bps;
        boosts.incr_damage_dealt_end_at = blade_end;
    }
    if boosts.decr_damage_gotten_end_at != 0
        && !crate::relics::bonus_active(boosts.decr_damage_gotten_end_at, timestamp) {
        boosts.decr_damage_gotten_percent_num = 0;
        boosts.decr_damage_gotten_end_at = 0;
    }
    if ward_bps > boosts.decr_damage_gotten_percent_num
        || (ward_bps != 0
            && ward_bps == boosts.decr_damage_gotten_percent_num
            && ward_end > boosts.decr_damage_gotten_end_at) {
        boosts.decr_damage_gotten_percent_num = ward_bps;
        boosts.decr_damage_gotten_end_at = ward_end;
    }
}

