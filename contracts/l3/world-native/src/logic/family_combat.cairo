use starknet::ContractAddress;
use crate::combat::CombatContext;
use crate::commands::ExecutionContext;
use crate::map::TileKey;
use crate::resources::ResourceKey;
use crate::structures::Structure;
use crate::troops::{Coord, ExplorerKey, ExplorerTroops};

#[inline(always)]
pub fn at_range(combat: CombatContext, _attacker: Coord, _defender: Coord) -> CombatContext {
    combat
}

#[inline(always)]
pub fn capture(
    explorer_key: ExplorerKey,
    _explorer: ExplorerTroops,
    key: ResourceKey,
    _target: Structure,
    clean: bool,
    context: ExecutionContext,
) {
    crate::relics::ICaptureRewardsDispatcherTrait::grant_capture_rewards(
        crate::relics::ICaptureRewardsLibraryDispatcher {
            class_hash: crate::logic::release::class_of(key.game_id, crate::slots::RELICS),
        },
        key,
        explorer_key.explorer_id,
        clean,
        crate::commands::action_context(context),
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
    if !crate::logic::expeditions::ambushes(
        Coord { alt: tile.alt, x: tile.col, y: tile.row }, guard.troops.category,
    ) {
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
        key.game_id, guard.army.troops, army.troops, combat, context,
    );
    crate::logic::combat::end_guard_fight(
        crate::logic::combat::GuardFight { key, actor, army, target, guard, ambush: true },
        army_after,
        guard_after,
        context,
    );
}
