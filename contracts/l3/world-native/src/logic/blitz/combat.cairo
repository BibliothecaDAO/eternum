use starknet::ContractAddress;
use crate::combat::{CombatContext, TroopsTrait};
use crate::commands::ExecutionContext;
use crate::logic::combat::{GuardFight, GuardSource};
use crate::map::TileKey;
use crate::resources::ResourceKey;
use crate::structures::Structure;
use crate::troops::{Coord, ExplorerKey, ExplorerTroops, Troops};

pub type Wounds = ();
pub type Fighter = ();

#[inline(always)]
pub fn army_fighter(_key: ExplorerKey, _army: ExplorerTroops) -> Fighter {}

#[inline(always)]
pub fn guard_fighter(_source: GuardSource) -> Fighter {}

#[inline(always)]
pub fn empowered(_game_id: u32, _fighters: (Fighter, Fighter), combat: CombatContext) -> CombatContext {
    combat
}

#[inline(never)]
pub fn resolve_hits(
    ref alpha: Troops,
    ref bravo: Troops,
    context: CombatContext,
    troop_stamina_config: crate::rules::TroopStaminaConfig,
    troop_damage_config: crate::rules::TroopDamageConfig,
    tick_seconds: u64,
    cooldown_seconds: u32,
) -> (Wounds, u64, u64) {
    let (outgoing, incoming, attack, defense) = alpha
        .damage_with_context(
            ref bravo, context, troop_stamina_config, troop_damage_config, tick_seconds, cooldown_seconds,
        );
    alpha.count -= core::cmp::min(alpha.count, incoming);
    bravo.count -= core::cmp::min(bravo.count, outgoing + context.attacker_twin_damage);
    ((), attack, defense)
}

#[inline(always)]
pub fn leave_effects(
    _game_id: u32,
    _fighters: (Fighter, Fighter),
    _wounds: Wounds,
    ref attacker: Troops,
    ref defender: Troops,
    _context: ExecutionContext,
) {}

#[inline(always)]
pub fn at_range(combat: CombatContext, attacker: Coord, defender: Coord) -> CombatContext {
    CombatContext { attack_distance: crate::geometry::distance(attacker, defender).try_into().unwrap(), ..combat }
}

#[inline(always)]
pub fn capture(
    _explorer_key: ExplorerKey,
    explorer: ExplorerTroops,
    key: ResourceKey,
    target: Structure,
    _clean: bool,
    context: ExecutionContext,
) {
    super::capture::capture(key, explorer.owner, target, context);
}

#[inline(always)]
pub fn clear_with_the_last_army(
    _explorer_key: ExplorerKey,
    _fallen: ExplorerTroops,
    key: ResourceKey,
    _target: Structure,
    _context: ExecutionContext,
) {
    crate::logic::combat::clear_for_nobody(key, 0);
}

#[inline(always)]
pub fn record_guard_exchange(_fight: GuardFight, _army_after: u128, _guard_after: u128) {}

#[inline(always)]
pub fn record_battle_exchange(
    _attacker_key: ExplorerKey,
    _attacker: ExplorerTroops,
    _defender_key: ExplorerKey,
    _defender: ExplorerTroops,
    _attacker_after: u128,
    _defender_after: u128,
) {}

#[inline(always)]
pub fn guard_struck(_fight: crate::logic::combat::GuardFight, _guard_after: Troops) {}

#[inline(always)]
pub fn capture_deep_guard(_taken: crate::deep::DeepCapture, _timestamp: u64) {}

#[inline(always)]
pub fn uncover(_actor: ContractAddress, _army: ExplorerKey, _tile: TileKey, _context: ExecutionContext) {}
