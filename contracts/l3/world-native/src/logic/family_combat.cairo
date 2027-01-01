use eternum_cubit::f128::types::fixed::{Fixed, FixedTrait};
use starknet::ContractAddress;
pub use crate::boss_powers::Fighter;
use crate::boss_powers::{IBossPowersDispatcherTrait, Struck, portion, troops_lost};
use crate::combat::{CombatContext, TroopsTrait};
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

fn damage_rate(
    mut troops: Troops,
    mut target: Troops,
    biome: crate::biome::Biome,
    damage: crate::rules::TroopDamageConfig,
    timestamp: u64,
    oaths: u16,
    enemy: u16,
    guarding: bool,
) -> Fixed {
    let mut rate = troops._tier_bonus(damage) * troops._biome_damage_bonus(biome, damage) / target._tier_bonus(damage);
    let blade = troops.boosts.incr_damage_dealt_end_at;
    if blade == 0 || crate::relics::bonus_active(blade, timestamp) {
        rate += rate * troops.boosts.incr_damage_dealt_percent_num.into() / 10000_u16.into();
    }
    let armor = target.boosts.decr_damage_gotten_end_at;
    if armor == 0 || crate::relics::bonus_active(armor, timestamp) {
        rate -= rate * target.boosts.decr_damage_gotten_percent_num.into() / 10000_u16.into();
    }
    rate * crate::oaths::damage_multiplier(oaths, enemy, guarding) * crate::oaths::skill_multiplier(oaths)
}

fn empowered_rate(rate: Fixed, strength: crate::boss_powers::Strength, hits: u8) -> Fixed {
    let steps = core::cmp::min(strength.inferno_hits + hits, crate::balance::expeditions::INFERNO_STEPS);
    let inferno = strength.inferno_bps * steps.into();
    rate * bps_multiplier(10_000 + inferno)
}

fn hit(count: u128, rate: Fixed) -> u128 {
    let troops: Fixed = (count / RESOURCE_PRECISION).into();
    let loss: u128 = (troops * rate).round().try_into().unwrap();
    loss * RESOURCE_PRECISION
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
    assert!(alpha.count != 0, "you have no troops");
    assert!(bravo.count != 0, "the defender has no troops");
    assert!(context.defender_biome != crate::biome::Biome::None, "biome is not set");

    if context.ambush {
        let damage = rounded_share(alpha.count, crate::balance::expeditions::AMBUSH_PERCENT.into() * 100);
        let left = Struck { hit: false, lives: true, shield: context.attacker_strength.shield };
        let mut right = Struck { hit: false, lives: true, shield: context.defender_strength.shield };
        strike(ref bravo, ref right, damage);
        return ((left, right), 0, 0);
    }
    let now: u32 = context.timestamp.try_into().unwrap();
    alpha.update_timer(now);
    bravo.update_timer(now);

    assert!(
        alpha.battle_cooldown_end <= now,
        "you need to wait {} seconds before you can attack",
        alpha.battle_cooldown_end - now,
    );

    alpha
        .stamina
        .refill(ref alpha.boosts, alpha.category, alpha.tier, troop_stamina_config, tick_seconds, context.timestamp);
    bravo
        .stamina
        .refill(ref bravo.boosts, bravo.category, bravo.tier, troop_stamina_config, tick_seconds, context.timestamp);

    let attack_stamina = crate::oaths::attack_stamina(context.attacker_oaths, troop_stamina_config.stamina_attack_req);
    assert!(
        alpha.stamina.inline().amount >= attack_stamina.into(),
        "you have {} stamina, but need {} to launch attack",
        alpha.stamina.inline().amount,
        attack_stamina,
    );

    let defense = core::cmp::min(bravo.stamina.inline().amount, troop_stamina_config.stamina_defense_req.into());
    let wounds = take_losses(ref alpha, ref bravo, context, troop_damage_config);
    alpha.battle_cooldown_end += cooldown_seconds;
    bravo.battle_cooldown_end += cooldown_seconds;

    (wounds, attack_stamina.into(), defense)
}

fn rounded_share(count: u128, bps: u32) -> u128 {
    (count / RESOURCE_PRECISION * bps.into() + 5_000) / 10_000 * RESOURCE_PRECISION
}

fn melee_hit(count: u128, rate: Fixed, venom: u128, gaze: u32, round: u8) -> u128 {
    let damage = if round == 1 && gaze != 0 {
        rate * bps_multiplier(10_000 + gaze)
    } else {
        rate
    };
    core::cmp::max(RESOURCE_PRECISION, hit(count, damage)) + venom
}

fn take_losses(
    ref alpha: Troops, ref bravo: Troops, context: CombatContext, damage: crate::rules::TroopDamageConfig,
) -> Wounds {
    let a = context.attacker_strength;
    let b = context.defender_strength;
    let attack = damage_rate(
        alpha,
        bravo,
        context.attacker_biome,
        damage,
        context.timestamp,
        context.attacker_oaths,
        context.defender_oaths,
        context.defender_is_structure_guard,
    );
    let defend = damage_rate(
        bravo,
        alpha,
        context.defender_biome,
        damage,
        context.timestamp,
        context.defender_oaths,
        context.attacker_oaths,
        context.attacker_is_structure_guard,
    );
    let base = FixedTrait::new(damage.damage_scaling_factor, false);
    let type_a = alpha._outgoing_damage_multiplier();
    let type_b = bravo._outgoing_damage_multiplier();
    let mut outgoing = context.attacker_twin_damage;
    let mut incoming = 0;
    if alpha.category == crate::troops::TroopType::Archer {
        let volley = TroopsTrait::_combat_percent_multiplier(crate::rules::FRONTIER_VOLLEY_PERCENT.into());
        outgoing += hit(alpha.count, empowered_rate(attack, a, 0) * volley);
        if bravo.category == crate::troops::TroopType::Archer {
            incoming += hit(bravo.count, empowered_rate(defend, b, 0) * volley);
        }
    }
    outgoing += rounded_share(alpha.count, a.riptide_bps);
    incoming += rounded_share(bravo.count, b.riptide_bps);
    let venom_a = portion(alpha.count, a.venom_bps);
    let venom_b = portion(bravo.count, b.venom_bps);
    let opening_a = if outgoing > 0 {
        1_u8
    } else {
        0
    };
    let opening_b = if incoming > 0 {
        1_u8
    } else {
        0
    };
    let mut left = Struck { hit: false, lives: true, shield: a.shield };
    let mut right = Struck { hit: false, lives: true, shield: b.shield };
    let starting = bravo.count;
    let execute = crate::oaths::held(context.attacker_oaths, crate::oaths::SKILL);
    for round in 0..=64_u8 {
        if round != 0 {
            let melee_a = empowered_rate(attack, a, round - 1 + opening_a) * base * type_a;
            let melee_b = empowered_rate(defend, b, round - 1 + opening_b) * base * type_b;
            outgoing = melee_hit(alpha.count, melee_a, venom_a, a.gaze_bps, round);
            incoming = melee_hit(bravo.count, melee_b, venom_b, b.gaze_bps, round);
            if round == 1 {
                let turned_a = portion(incoming, a.charm_bps);
                let turned_b = portion(outgoing, b.charm_bps);
                outgoing = outgoing - turned_b + turned_a;
                incoming = incoming - turned_a + turned_b;
            }
        }
        strike(ref alpha, ref left, incoming);
        strike(ref bravo, ref right, outgoing);
        if execute && bravo.count * 100 < starting * crate::oaths::SKILL_EXECUTION_PERCENT.into() {
            bravo.count = 0;
            right.lives = false;
        }
        if !left.lives || !right.lives {
            break;
        }
    }
    (left, right)
}

fn strike(ref troops: Troops, ref wound: Struck, damage: u128) {
    let (lost, shield) = troops_lost(troops.count, wound.shield, damage);
    troops.count -= lost;
    wound = Struck { hit: wound.hit || damage != 0, lives: troops.count != 0, shield };
}

pub fn leave_effects(game_id: u32, fighters: (Fighter, Fighter), wounds: Wounds) {
    crate::logic::boss_powers::dispatcher(game_id).leave_effects(game_id, fighters, wounds);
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
