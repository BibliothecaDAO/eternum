use eternum_cubit::f128::types::fixed::{Fixed, FixedTrait};
use starknet::ContractAddress;
pub use crate::boss_powers::Fighter;
use crate::boss_powers::{IBossPowersDispatcherTrait, Struck, troops_lost};
use crate::combat::CombatContext;
use crate::commands::ExecutionContext;
use crate::logic::combat::{GuardFight, GuardSource};
use crate::map::TileKey;
use crate::resources::ResourceKey;
use crate::rivals::{Exchange, Side};
use crate::rules::RESOURCE_PRECISION;
use crate::stamina::StaminaSourceTrait;
use crate::structures::Structure;
use crate::troops::{Coord, ExplorerKey, ExplorerTroops, Troops};

pub type Wounds = (Struck, Struck);

#[inline(always)]
pub fn at_range(combat: CombatContext, _attacker: Coord, _defender: Coord) -> CombatContext {
    combat
}

#[inline(always)]
pub fn army_fighter(key: ExplorerKey, army: ExplorerTroops) -> Fighter {
    Fighter { entity_id: key.explorer_id, slot: 0, home: army.owner }
}

#[inline(always)]
pub fn guard_fighter(source: GuardSource) -> Fighter {
    match source {
        GuardSource::Guard(key) => Fighter { entity_id: key.structure_id, slot: key.slot, home: 0 },
        GuardSource::Empty => panic!("missing fought guard"),
    }
}

pub fn empowered(game_id: u32, fighters: (Fighter, Fighter), combat: CombatContext) -> CombatContext {
    let (attacker_strength, defender_strength) = crate::logic::boss_powers::dispatcher(game_id)
        .strengths(game_id, fighters);
    CombatContext { attacker_strength, defender_strength, ..combat }
}

pub fn bps_multiplier(bps: u32) -> Fixed {
    FixedTrait::new(bps.into(), false) / FixedTrait::new(10_000, false)
}

pub fn fraction_after_first_strike(
    count: u128, troops: Fixed, damage: Fixed, shield: u128, execution_bps: u32,
) -> Fixed {
    if execution_bps != 0 {
        let dealt = damage.round().try_into().unwrap() * RESOURCE_PRECISION;
        let (lost, _) = troops_lost(count, shield, dealt, execution_bps);
        if lost == count {
            return FixedTrait::ZERO();
        }
    }
    let shield: Fixed = (shield / RESOURCE_PRECISION).into();
    if damage <= shield {
        FixedTrait::ONE()
    } else {
        crate::combat::TroopsTrait::_surviving_fraction(troops, damage - shield)
    }
}

pub fn take_losses(
    ref alpha: Troops, ref bravo: Troops, alpha_damage: u128, bravo_damage: u128, context: CombatContext,
) -> Wounds {
    (
        strike(ref alpha, alpha_damage, context.attacker_strength.shield, context.defender_strength.execution_bps),
        strike(ref bravo, bravo_damage, context.defender_strength.shield, context.attacker_strength.execution_bps),
    )
}

fn strike(ref troops: Troops, damage: u128, shield: u128, execution_bps: u32) -> Struck {
    let (lost, shield) = troops_lost(troops.count, shield, damage, execution_bps);
    troops.count -= lost;
    Struck { hit: damage != 0, lives: troops.count != 0, shield }
}

pub fn leave_effects(
    game_id: u32,
    fighters: (Fighter, Fighter),
    wounds: Wounds,
    ref attacker: Troops,
    ref defender: Troops,
    context: ExecutionContext,
) {
    let (attacker_drained, defender_drained) = crate::logic::boss_powers::dispatcher(game_id)
        .leave_effects(game_id, fighters, wounds, crate::logic::boss_powers::tick_of(context));
    drain(ref attacker, attacker_drained);
    drain(ref defender, defender_drained);
}

pub fn drain(ref troops: Troops, stamina: u64) {
    if stamina != 0 {
        let held = troops.stamina.inline().amount;
        troops.stamina.set_amount(held - core::cmp::min(held, stamina));
    }
}

#[inline(always)]
pub fn capture(
    explorer_key: ExplorerKey,
    explorer: ExplorerTroops,
    key: ResourceKey,
    _target: Structure,
    clean: bool,
    context: ExecutionContext,
) {
    let beast = crate::logic::construction::pets::beast_at(key);
    crate::relics::ICaptureRewardsDispatcherTrait::grant_capture_rewards(
        crate::relics::ICaptureRewardsLibraryDispatcher {
            class_hash: crate::logic::release::class_of(key.game_id, crate::slots::RELICS),
        },
        key,
        explorer_key.explorer_id,
        clean,
        crate::commands::action_context(context),
    );
    free_beast(beast, key, explorer_key.explorer_id, explorer.owner, context);
}

fn free_beast(
    beast: Option<crate::pets::Beast>, site: ResourceKey, explorer_id: u64, home_id: u64, context: ExecutionContext,
) {
    let Some(beast) = beast else {
        return;
    };
    crate::pets::IPetsDispatcherTrait::free_beast(
        crate::pets::IPetsLibraryDispatcher {
            class_hash: crate::logic::release::class_of(site.game_id, crate::slots::CONSTRUCTION),
        },
        site,
        explorer_id,
        home_id,
        beast,
        crate::commands::action_context(context),
    );
}

#[inline(always)]
pub fn clear_with_the_last_army(
    explorer_key: ExplorerKey, fallen: ExplorerTroops, key: ResourceKey, target: Structure, context: ExecutionContext,
) {
    let home = if target.base.category == crate::taxonomy::VEIL_BOSS_CATEGORY {
        fallen.owner
    } else {
        0
    };
    let beast = crate::logic::construction::pets::beast_at(key);
    crate::expeditions::ISiteRewardsDispatcherTrait::pay_expedition_site(
        crate::expeditions::ISiteRewardsLibraryDispatcher {
            class_hash: crate::logic::release::class_of(key.game_id, crate::slots::RESOURCES),
        },
        key,
        explorer_key,
        home,
        false,
        crate::commands::action_context(context),
    );
    if home != 0 {
        free_beast(beast, key, explorer_key.explorer_id, home, context);
    }
}

pub fn record_guard_exchange(fight: GuardFight, army_after: u128, guard_after: u128) {
    let Fighter { entity_id, slot, .. } = guard_fighter(fight.guard.source);
    let guard = Side {
        fighter: Fighter { entity_id, slot, home: fight.guard.home },
        is_army: false,
        before: fight.guard.army.troops.count,
        after: guard_after,
    };
    let foe_falls_to_many = match fight.target.structure {
        Some(structure) => structure.base.category == crate::taxonomy::DEEP_SHADOW_CATEGORY,
        None => false,
    };
    crate::logic::achievements::record_exchange(
        Exchange {
            game_id: fight.key.game_id, sides: (army_side(fight.key, fight.army, army_after), guard), foe_falls_to_many,
        },
    );
}

pub fn record_battle_exchange(
    attacker_key: ExplorerKey,
    attacker: ExplorerTroops,
    defender_key: ExplorerKey,
    defender: ExplorerTroops,
    attacker_after: u128,
    defender_after: u128,
) {
    crate::logic::achievements::record_exchange(
        Exchange {
            game_id: attacker_key.game_id,
            sides: (
                army_side(attacker_key, attacker, attacker_after), army_side(defender_key, defender, defender_after),
            ),
            foe_falls_to_many: false,
        },
    );
}

fn army_side(key: ExplorerKey, army: ExplorerTroops, after: u128) -> Side {
    Side { fighter: army_fighter(key, army), is_army: true, before: army.troops.count, after }
}

pub fn guard_struck(fight: GuardFight, guard_after: Troops) {
    let Some(structure) = fight.target.structure else {
        return;
    };
    let killed = fight.guard.army.troops.count - guard_after.count;
    if structure.base.category == crate::taxonomy::DEEP_SHADOW_CATEGORY && killed != 0 {
        let home = ResourceKey { game_id: fight.key.game_id, entity_id: fight.army.owner };
        crate::logic::achievements::record(home, crate::achievements::BREAKER, killed);
    }
}

pub fn capture_deep_guard(taken: crate::deep::DeepCapture, timestamp: u64) {
    crate::deep::IDeepCapturesDispatcherTrait::capture_deep_guard(
        crate::deep::IDeepCapturesLibraryDispatcher {
            class_hash: crate::logic::release::class_of(taken.site.game_id, crate::slots::PRIZES),
        },
        taken,
        timestamp,
    );
}

pub fn uncover(actor: ContractAddress, army: ExplorerKey, tile: TileKey, context: ExecutionContext) {
    let occupant = crate::logic::map::occupancy(tile).expect('missing uncovered find');
    if !occupant.is_structure {
        return;
    }
    let guard = crate::logic::guards::guard(
        crate::guards::GuardKey { game_id: tile.game_id, structure_id: occupant.entity_id, slot: 0 },
    );
    if !crate::logic::expeditions::ambushes(Coord { alt: tile.alt, x: tile.col, y: tile.row }, guard.troops.category) {
        return;
    }
    crate::guards::IAmbushDispatcherTrait::ambush(
        crate::guards::IAmbushLibraryDispatcher {
            class_hash: crate::logic::release::class_of(tile.game_id, crate::slots::COMBAT),
        },
        actor,
        army,
        occupant.entity_id,
        crate::commands::action_context(context),
    );
}

pub fn ambush(actor: ContractAddress, key: ExplorerKey, site: u64, context: ExecutionContext) {
    let army = crate::logic::combat::authorized_explorer(key, actor, context);
    let site = ResourceKey { game_id: key.game_id, entity_id: site };
    let structure = crate::logic::structures::structure(site).expect('missing guarded structure');
    let target = crate::logic::combat::GuardTarget {
        key: site, coord: crate::structures::structure_coord(site), structure: Some(structure),
    };
    let guard = crate::logic::combat::guard_defender(target, actor, army, context);
    let combat = CombatContext {
        ambush: true,
        attacker_oaths: guard.oaths,
        defender_oaths: crate::logic::progression::held_oaths(key, context),
        ..crate::logic::combat::combat_context(key.game_id, guard.army, army, context),
    };
    let (guard_after, army_after) = crate::logic::combat::resolve_battle(
        key.game_id,
        (guard_fighter(guard.source), army_fighter(key, army)),
        guard.army.troops,
        army.troops,
        combat,
        context,
    );
    crate::logic::combat::end_guard_fight(
        crate::logic::combat::GuardFight { key, actor, army, target, guard, ambush: true },
        army_after,
        guard_after,
        context,
    );
}
