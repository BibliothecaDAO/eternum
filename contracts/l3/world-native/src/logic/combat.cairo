use starknet::ContractAddress;
use crate::combat::{CombatContext, TroopsTrait};
use crate::combat_actions::battle_side;
use crate::commands::{Battle, ExecutionContext};
use crate::game::assert_playing;
use crate::geometry::{distance, spire_neighbor, tile_key};
use crate::logic::family_combat as family;
use crate::map::{IMapLogicDispatcherTrait, IMapLogicLibraryDispatcher};
use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};
use crate::rules::SliceRules;
use crate::stamina::StaminaSourceTrait;
use crate::structures::Structure;
use crate::troops::{
    Coord, ExplorerKey, ExplorerTroops, IBattleResolutionDispatcherTrait, IBattleResolutionLibraryDispatcher, Troops,
};

#[derive(Copy, Drop)]
pub struct GuardTarget {
    pub key: ResourceKey,
    pub coord: Coord,
    pub structure: Option<Structure>,
}

#[derive(Copy, Drop)]
pub enum GuardSource {
    Guard: (crate::guards::GuardKey, u32),
    Empty,
}

#[derive(Copy, Drop)]
pub struct GuardDefender {
    pub source: GuardSource,
    pub army: ExplorerTroops,
    pub actor: ContractAddress,
    pub home: u64,
    pub oaths: u16,
}

#[derive(Copy, Drop)]
pub struct GuardFight {
    pub key: ExplorerKey,
    pub actor: ContractAddress,
    pub army: ExplorerTroops,
    pub target: GuardTarget,
    pub guard: GuardDefender,
    pub ambush: bool,
}

pub fn battle_guard(game_id: u32, actor: ContractAddress, command: Battle, context: ExecutionContext) {
    let rules = authorize(game_id, context);
    let key = ExplorerKey { game_id, explorer_id: command.attacker_id };
    let mut attacker = authorized_explorer(key, actor, context);
    let target = guard_target(ResourceKey { game_id, entity_id: command.defender_id }, actor, attacker, context);
    assert!(attacker.troops.count != 0, "aggressor has no troops");
    assert_battle_immunity(game_id, attacker.owner, rules, context.timestamp, context);
    assert_structure_range(attacker.coord, target.coord);
    let guard = guard_defender(target, actor, attacker, context);
    if let GuardSource::Empty = guard.source {
        assert_claimable(target);
        attacker = combat_troops(game_id)
            .spend_claim(key, attacker, target.coord, crate::commands::action_context(context));
        complete_guard_capture(key, attacker, target, guard, 0, true, context);
        return;
    }
    let fight = GuardFight { key, actor, army: attacker, target, guard, ambush: false };
    let (army_after, guard_after) = attack_guard(fight, context);
    end_guard_fight(fight, army_after, guard_after, context);
}

pub fn end_guard_fight(fight: GuardFight, army_after: Troops, guard_after: Troops, context: ExecutionContext) {
    let GuardFight { key, target, .. } = fight;
    let army_before = fight.army.troops.count;
    let guard_before = fight.guard.army.troops.count;
    let army = ExplorerTroops { troops: army_after, ..fight.army };
    let guard = GuardDefender { army: ExplorerTroops { troops: guard_after, ..fight.guard.army }, ..fight.guard };
    if crate::rules::DEEP_IN_PLAY && target.structure.is_none() {
        count_killed(key.game_id, army.owner, army_before - army_after.count, context);
        count_killed(key.game_id, guard.home, guard_before - guard_after.count, context);
    }
    combat_troops(key.game_id).finish_battle(key, army, army_before, crate::commands::action_context(context));
    save_guard_defender(guard, context);
    let clean = crate::oaths::clean_win(army_before, army.troops.count);
    complete_guard_capture(key, army, target, guard, guard_before, clean, context);
    emit_guard_battle(GuardFight { army, guard, ..fight }, army_before, guard_before, context);
}

fn count_killed(game_id: u32, home: u64, troops: u128, context: ExecutionContext) {
    if home != 0 && troops != 0 {
        let day = crate::logic::army_days::today(context.game.unbox(), context.timestamp);
        crate::logic::deep_shadow::killed_in_fight(ResourceKey { game_id, entity_id: home }, day, troops);
    }
}

fn assert_claimable(target: GuardTarget) {
    assert!(
        crate::logic::expeditions::expedition_site(target.key).is_none(),
        "a site goes to the army that beats its last guard",
    );
}

fn guard_target(
    key: ResourceKey, actor: ContractAddress, attacker: ExplorerTroops, context: ExecutionContext,
) -> GuardTarget {
    let rules = context.rules.unbox();
    if crate::rules::DEEP_IN_PLAY {
        if let Some(site) = crate::logic::deep_sites::site(key) {
            crate::logic::deep_sites::assert_settled(key.game_id, site, context);
            assert!(
                !crate::logic::aspects::shares_aspect(
                    ResourceKey { game_id: key.game_id, entity_id: attacker.owner }, site.aspect,
                ),
                "your Aspect holds this site",
            );
            let coord = crate::logic::map::entity_coord(key).expect('missing Deep site position');
            return GuardTarget { key, coord, structure: None };
        }
    }
    let structure = crate::logic::structures::structure(key).expect('missing guarded structure');
    if crate::rules::ONLY_UNOWNED_TARGETS {
        assert!(structure.owner == 0.try_into().unwrap(), "target must be unowned");
    } else {
        assert!(structure.owner != actor, "actor owns defender");
    }
    assert_battle_immunity(key.game_id, key.entity_id, rules, context.timestamp, context);
    GuardTarget { key, coord: crate::structures::structure_coord(key), structure: Some(structure) }
}

pub fn guard_defender(
    target: GuardTarget, actor: ContractAddress, attacker: ExplorerTroops, context: ExecutionContext,
) -> GuardDefender {
    let (owner, maximum) = match target.structure {
        Some(structure) => (structure.owner, structure.base.troop_max_guard_count),
        None => (0.try_into().unwrap(), crate::rules::DEEP_GUARD_SLOTS),
    };
    let Some(key) = crate::logic::guards::GuardState::next(target.key, maximum) else {
        return GuardDefender {
            source: GuardSource::Empty,
            actor: owner,
            army: ExplorerTroops { owner: target.key.entity_id, coord: target.coord, troops: Default::default() },
            home: 0,
            oaths: 0,
        };
    };
    let home = if target.structure.is_none() {
        crate::logic::deep_garrisons::home(key)
    } else {
        0
    };
    let row = crate::logic::boss_powers::settled_guard(key, context);
    let mut troops = row.troops;
    if home != 0 {
        let player = crate::logic::structures::owner(ResourceKey { game_id: key.game_id, entity_id: home });
        assert!(player != actor, "actor owns defender");
        return GuardDefender {
            source: GuardSource::Guard((key, 10000)),
            actor: player,
            army: ExplorerTroops { owner: target.key.entity_id, coord: target.coord, troops },
            home,
            oaths: row.oaths,
        };
    }
    let bps = beast_bps(target, attacker.owner, context.timestamp);
    troops.count = (troops.count * bps.into() + 9999) / 10000;
    GuardDefender {
        source: GuardSource::Guard((key, bps)),
        actor: owner,
        army: ExplorerTroops { owner: target.key.entity_id, coord: target.coord, troops },
        home: 0,
        oaths: row.oaths,
    }
}

fn beast_bps(target: GuardTarget, home: u64, timestamp: u64) -> u32 {
    if crate::rules::DEEP_IN_PLAY {
        crate::race::IRaceDispatcherTrait::site_beast_bps(
            crate::race::IRaceLibraryDispatcher {
                class_hash: crate::logic::release::class_of(target.key.game_id, crate::slots::ECONOMY),
            },
            target.key,
            home,
            timestamp,
        )
    } else {
        10000
    }
}

fn attack_guard(fight: GuardFight, context: ExecutionContext) -> (Troops, Troops) {
    let GuardFight { key, army, target, guard, .. } = fight;
    record_target(key, target.key.entity_id, context);
    let combat = CombatContext {
        attacker_oaths: crate::logic::progression::held_oaths(key, context),
        defender_oaths: guard.oaths,
        defender_is_structure_guard: if crate::rules::ONLY_UNOWNED_TARGETS {
            guard.actor != 0.try_into().unwrap()
        } else {
            true
        },
        ..combat_context(key.game_id, army, guard.army, context),
    };
    let combat = CombatContext {
        attacker_twin_damage: twin_damage(key, army, guard.army.troops, combat, context), ..combat,
    };
    let fighters = (family::army_fighter(key, army), family::guard_fighter(guard.source));
    resolve_battle(key.game_id, fighters, army.troops, guard.army.troops, combat, context)
}

fn save_guard_defender(defender: GuardDefender, context: ExecutionContext) {
    match defender.source {
        GuardSource::Guard((
            key, bps,
        )) => {
            let mut row = crate::logic::guards::guard(key);
            let base_before = row.troops.count;
            row.troops = defender.army.troops;
            row
                .troops
                .count =
                    core::cmp::min(
                        base_before, (row.troops.count * 10000 + Into::<u32, u128>::into(bps) - 1) / bps.into(),
                    );
            if row.troops.count == 0 {
                row.troops.stamina.reset();
                row.troops.boosts = Default::default();
                row.oaths = 0;
                row
                    .destroyed_tick = (context.timestamp / context.rules.unbox().tick_config.armies_tick_in_seconds)
                    .try_into()
                    .unwrap();
            }
            crate::logic::guards::GuardState::save(key, row);
        },
        GuardSource::Empty => panic!("missing fought guard"),
    }
}

fn complete_guard_capture(
    key: ExplorerKey,
    attacker: ExplorerTroops,
    target: GuardTarget,
    defender: GuardDefender,
    defender_before: u128,
    clean: bool,
    context: ExecutionContext,
) {
    if let Some(structure) = target.structure {
        try_capture(key, attacker, target.key, structure, clean, context);
        return;
    }
    if defender.army.troops.count != 0 {
        return;
    }
    let home = ResourceKey { game_id: key.game_id, entity_id: attacker.owner };
    if let GuardSource::Guard((slot, _)) = defender.source {
        crate::logic::deep_garrisons::record(slot, defender.home);
        if attacker.troops.count == 0 {
            return;
        }
        let size = if defender.home == 0 {
            crate::logic::deep_sites::beast_size(target.key)
        } else {
            defender_before
        };
        crate::logic::quest_progress::guard_beaten(home, size, context.timestamp);
        if crate::logic::guards::GuardState::next(target.key, crate::rules::DEEP_GUARD_SLOTS).is_some() {
            return;
        }
        crate::logic::quest_progress::site_cleared(home, context.timestamp);
    }
    if attacker.troops.count != 0 {
        claim_deep_site(target.key, attacker.owner, context.timestamp);
    }
}

fn claim_deep_site(site: ResourceKey, home: u64, timestamp: u64) {
    let previous_owner = crate::logic::structures::owner(site);
    let held_by = crate::logic::deep_sites::site(site).expect('missing Deep site').aspect;
    let new_owner = crate::logic::deep_garrisons::claim(site, home);
    crate::logic::glory::win(
        ResourceKey { game_id: site.game_id, entity_id: home },
        crate::glory::GloryWin::Site((site.entity_id, held_by)),
        timestamp,
    );
    crate::logic::stories::emit_entity_story(
        site,
        new_owner,
        crate::ownership::Story::StructureCapturedStory(
            crate::ownership::StructureCapturedStory { previous_owner, new_owner },
        ),
        timestamp,
    );
}

fn emit_guard_battle(fight: GuardFight, army_before: u128, guard_before: u128, context: ExecutionContext) {
    let GuardFight { key, actor, army, target, guard, ambush } = fight;
    let site = target.key.entity_id;
    let winner_id = if army.troops.count == 0 && guard.army.troops.count != 0 {
        site
    } else if guard.army.troops.count == 0 && army.troops.count != 0 {
        army.owner
    } else {
        0
    };
    let army_side = battle_side(actor, army_before, army.troops);
    let guard_side = battle_side(guard.actor, guard_before, guard.army.troops);
    let (attacker_id, attacker_owner, attacker, defender_id, defender_owner, defender) = if ambush {
        (site, guard.home, guard_side, key.explorer_id, army.owner, army_side)
    } else {
        (key.explorer_id, army.owner, army_side, site, guard.home, guard_side)
    };
    emit(
        crate::troops::BattleEvent {
            version: 2,
            game_id: key.game_id,
            attacker_id,
            defender_id,
            attacker_owner,
            defender_owner,
            winner_id,
            coord: target.coord,
            max_reward: array![].span(),
            attacker,
            defender,
            timestamp: context.timestamp,
        },
    );
}

pub fn battle(
    game_id: u32, actor: ContractAddress, command: crate::combat_actions::AttackExplorer, context: ExecutionContext,
) {
    let rules = authorize(game_id, context);
    crate::resources::assert_unique_resources(command.steal_resources);
    let attacker_key = ExplorerKey { game_id, explorer_id: command.attacker_id };
    let defender_key = ExplorerKey { game_id, explorer_id: command.defender_id };
    let mut attacker = authorized_explorer(attacker_key, actor, context);
    let mut defender = active_explorer(defender_key, context);
    let defender_owner = explorer_owner(defender_key, defender);
    assert!(defender_owner != actor, "actor owns defender");
    assert!(!crate::logic::aspects::same_aspect(game_id, attacker.owner, defender.owner), "allied armies cannot fight");
    assert_battle_immunity(game_id, attacker.owner, rules, context.timestamp, context);
    assert_battle_immunity(game_id, defender.owner, rules, context.timestamp, context);
    assert!(attacker.troops.count > 0 && defender.troops.count > 0, "dead combatant");
    assert_battle_range(game_id, attacker, defender);
    resources_dispatcher(game_id)
        .assert_loot_available(
            ResourceKey { game_id, entity_id: command.defender_id },
            command.steal_resources,
            context.timestamp,
            crate::commands::resource_context(context),
        );
    let attacker_before = attacker.troops.count;
    let defender_before = defender.troops.count;
    record_target(attacker_key, command.defender_id, context);
    let combat = CombatContext {
        attacker_oaths: crate::logic::progression::held_oaths(attacker_key, context),
        defender_oaths: crate::logic::progression::held_oaths(defender_key, context),
        ..combat_context(game_id, attacker, defender, context),
    };
    let combat = CombatContext {
        attacker_twin_damage: twin_damage(attacker_key, attacker, defender.troops, combat, context), ..combat,
    };
    let fighters = (family::army_fighter(attacker_key, attacker), family::army_fighter(defender_key, defender));
    let (attacker_after, defender_after) = resolve_battle(
        game_id, fighters, attacker.troops, defender.troops, combat, context,
    );
    attacker.troops = attacker_after;
    defender.troops = defender_after;
    if crate::rules::DEEP_IN_PLAY && crate::logic::deep::contains(game_id, defender.coord) {
        count_killed(game_id, attacker.owner, attacker_before - attacker_after.count, context);
        count_killed(game_id, defender.owner, defender_before - defender_after.count, context);
    }
    combat_troops(game_id)
        .finish_battle(attacker_key, attacker, attacker_before, crate::commands::action_context(context));
    if defender.troops.count == 0 && attacker.troops.count != 0 {
        resources_dispatcher(game_id)
            .take_loot(
                ResourceKey { game_id, entity_id: command.defender_id },
                ResourceKey { game_id, entity_id: command.attacker_id },
                command.steal_resources,
                context.timestamp,
                crate::commands::resource_context(context),
            );
    }
    combat_troops(game_id)
        .finish_battle(defender_key, defender, defender_before, crate::commands::action_context(context));
    emit(
        crate::troops::BattleEvent {
            version: 2,
            game_id,
            attacker_id: command.attacker_id,
            defender_id: command.defender_id,
            attacker_owner: attacker.owner,
            defender_owner: defender.owner,
            winner_id: battle_winner(attacker, defender),
            coord: defender.coord,
            max_reward: command.steal_resources,
            attacker: battle_side(actor, attacker_before, attacker.troops),
            defender: battle_side(defender_owner, defender_before, defender.troops),
            timestamp: context.timestamp,
        },
    );
}

pub fn guard_attack(
    game_id: u32, actor: ContractAddress, command: crate::combat_actions::GuardAttack, context: ExecutionContext,
) {
    let rules = authorize(game_id, context);
    let home = owned_structure(game_id, command.guard.structure_id, actor);
    assert!(home.base.category != crate::taxonomy::DEEP_SITE_CATEGORY, "Deep garrisons only defend their site");
    assert!(command.guard.slot < home.base.troop_max_guard_count, "invalid guard slot");
    let guard_key = crate::guards::GuardKey {
        game_id, structure_id: command.guard.structure_id, slot: command.guard.slot,
    };
    let mut guard = crate::logic::boss_powers::settled_guard(guard_key, context);
    let defender_key = ExplorerKey { game_id, explorer_id: command.explorer_id };
    let mut defender = active_explorer(defender_key, context);
    let defender_owner = explorer_owner(defender_key, defender);
    assert!(guard.troops.count != 0 && defender.troops.count != 0, "dead combatant");
    let coord = crate::structures::structure_coord(ResourceKey { game_id, entity_id: command.guard.structure_id });
    assert_structure_range(coord, defender.coord);
    assert_battle_immunity(game_id, command.guard.structure_id, rules, context.timestamp, context);
    assert_battle_immunity(game_id, defender.owner, rules, context.timestamp, context);
    let attacker = ExplorerTroops { owner: command.guard.structure_id, coord, troops: guard.troops };
    let combat = CombatContext {
        attacker_oaths: guard.oaths,
        attacker_is_structure_guard: true,
        defender_oaths: crate::logic::progression::held_oaths(defender_key, context),
        ..combat_context(game_id, attacker, defender, context),
    };
    let fighters = (family::guard_fighter(GuardSource::Guard((guard_key, 10000))), family::army_fighter(defender_key, defender));
    let (attacker_after, defender_after) = resolve_battle(
        game_id, fighters, guard.troops, defender.troops, combat, context,
    );
    let before = defender.troops.count;
    defender.troops = defender_after;
    combat_troops(game_id).finish_battle(defender_key, defender, before, crate::commands::action_context(context));
    guard.troops = attacker_after;
    if guard.troops.count == 0 {
        guard.troops.stamina.reset();
        guard.troops.boosts = Default::default();
        guard.oaths = 0;
        guard.destroyed_tick = (context.timestamp / rules.tick_config.armies_tick_in_seconds).try_into().unwrap();
    }
    crate::logic::guards::GuardState::save(guard_key, guard);
    try_capture(
        defender_key, defender, ResourceKey { game_id, entity_id: command.guard.structure_id }, home, false, context,
    );
    emit(
        crate::troops::BattleEvent {
            version: 2,
            game_id,
            attacker_id: command.guard.structure_id,
            defender_id: command.explorer_id,
            attacker_owner: 0,
            defender_owner: defender.owner,
            winner_id: battle_winner(ExplorerTroops { troops: guard.troops, ..attacker }, defender),
            coord: defender.coord,
            max_reward: array![].span(),
            attacker: battle_side(actor, attacker.troops.count, guard.troops),
            defender: battle_side(defender_owner, before, defender.troops),
            timestamp: context.timestamp,
        },
    );
}

pub fn explorer_owner(key: ExplorerKey, explorer: ExplorerTroops) -> ContractAddress {
    crate::logic::structures::owner(ResourceKey { game_id: key.game_id, entity_id: explorer.owner })
}


pub fn try_capture(
    explorer_key: ExplorerKey,
    explorer: ExplorerTroops,
    key: ResourceKey,
    target: Structure,
    clean: bool,
    context: ExecutionContext,
) {
    if explorer.troops.count == 0 {
        clear_site_left_unguarded(explorer_key, explorer, key, target, context);
        return;
    }
    if (crate::rules::ONLY_UNOWNED_TARGETS && target.owner != 0.try_into().unwrap())
        || (crate::rules::NO_VILLAGE_CAPTURE && target.base.category == crate::taxonomy::VILLAGE_CATEGORY) {
        return;
    }
    if !crate::geometry::adjacent(explorer.coord, crate::structures::structure_coord(key))
        || crate::logic::guards::GuardState::next(key, target.base.troop_max_guard_count).is_some() {
        return;
    }
    family::capture(explorer_key, explorer, key, target, clean, context);
}

fn clear_site_left_unguarded(
    explorer_key: ExplorerKey, fallen: ExplorerTroops, key: ResourceKey, target: Structure, context: ExecutionContext,
) {
    if crate::logic::expeditions::expedition_site(key).is_none()
        || crate::logic::guards::GuardState::next(key, target.base.troop_max_guard_count).is_some() {
        return;
    }
    family::clear_with_the_last_army(explorer_key, fallen, key, target, context);
}

pub fn clear_for_nobody(key: ResourceKey, tick: u64) {
    crate::logic::expeditions::clear_site(
        key, crate::expeditions::SiteClear { explorer_id: 0, home_id: 0, reward: None }, tick,
    );
}

pub fn assert_structure_range(attacker: Coord, defender: Coord) {
    let stride: u128 = if attacker.alt {
        15
    } else {
        1
    };
    let separation = distance(attacker, defender);
    assert!(attacker.alt == defender.alt && separation > 0 && separation <= stride, "structure is out of range");
}

pub fn battle_winner(attacker: ExplorerTroops, defender: ExplorerTroops) -> u64 {
    if attacker.troops.count == 0 && defender.troops.count > 0 {
        return defender.owner;
    }
    if defender.troops.count == 0 && attacker.troops.count > 0 {
        return attacker.owner;
    }
    0
}

pub fn authorize(game_id: u32, context: ExecutionContext) -> SliceRules {
    assert_playing(context.game.unbox(), context.timestamp);
    context.rules.unbox()
}

pub fn resources_dispatcher(game_id: u32) -> IResourceOperationsLibraryDispatcher {
    IResourceOperationsLibraryDispatcher {
        class_hash: crate::logic::release::class_of(game_id, crate::slots::RESOURCES),
    }
}

pub fn map_dispatcher(game_id: u32) -> IMapLogicLibraryDispatcher {
    IMapLogicLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::MAP) }
}

pub fn owned_structure(game_id: u32, entity_id: u64, actor: ContractAddress) -> Structure {
    let home = crate::logic::structures::structure(ResourceKey { game_id, entity_id }).expect('missing home structure');
    assert!(home.owner == actor, "actor does not own structure");
    home
}

pub fn assert_battle_immunity(
    game_id: u32, home_id: u64, rules: SliceRules, timestamp: u64, game_context: crate::commands::ExecutionContext,
) {
    let game = game_context.game.unbox();
    let home = crate::logic::structures::structure(ResourceKey { game_id, entity_id: home_id }).unwrap();
    let tick = timestamp / rules.tick_config.armies_tick_in_seconds;
    assert!(
        tick >= game.start_main_at / rules.tick_config.armies_tick_in_seconds
            + rules.battle_config.regular_immunity_ticks.into(),
        "season immunity",
    );
    if home.base.category == crate::taxonomy::VILLAGE_CATEGORY {
        assert!(
            tick >= home.base.created_at.into() / rules.tick_config.armies_tick_in_seconds
                + rules.battle_config.village_immunity_ticks.into(),
            "village immunity",
        );
    }
}

pub fn adjacent_to_spire(game_id: u32, coord: Coord) -> bool {
    for direction in 0_u8..6 {
        let key = tile_key(game_id, spire_neighbor(coord, direction));
        if crate::logic::map::occupancy(key)
            .map(|occupier| occupier.category == crate::taxonomy::SPIRE_OCCUPIER)
            .unwrap_or(false) {
            return true;
        }
    }
    false
}

pub fn assert_battle_range(game_id: u32, mut attacker: ExplorerTroops, defender: ExplorerTroops) {
    let within = if attacker.coord.alt != defender.coord.alt {
        attacker.coord.x == defender.coord.x
            && attacker.coord.y == defender.coord.y
            && adjacent_to_spire(game_id, attacker.coord)
    } else {
        let separation = distance(attacker.coord, defender.coord);
        let stride: u128 = if attacker.coord.alt {
            15
        } else {
            1
        };
        separation > 0 && separation <= stride
    };
    assert!(within, "explorers out of range");
}

pub fn combat_context(
    game_id: u32, attacker: ExplorerTroops, defender: ExplorerTroops, context: ExecutionContext,
) -> CombatContext {
    let biome: crate::biome::Biome = map_dispatcher(game_id)
        .biome(tile_key(game_id, defender.coord), crate::commands::biome_context(context))
        .into();
    let combat = CombatContext {
        timestamp: context.timestamp, attacker_biome: biome, defender_biome: biome, ..Default::default(),
    };
    family::at_range(combat, attacker.coord, defender.coord)
}

fn twin_damage(
    key: ExplorerKey, attacker: ExplorerTroops, defender: Troops, combat: CombatContext, context: ExecutionContext,
) -> u128 {
    if !crate::oaths::held(combat.attacker_oaths, crate::oaths::TWINS) {
        return 0;
    }
    let Some(twin) = combat_troops(key.game_id)
        .twins_companion(key, attacker, crate::commands::action_context(context)) else {
        return 0;
    };
    let rules = context.rules.unbox();
    crate::oaths::twin_damage(
        combat.attacker_oaths,
        twin,
        defender,
        combat,
        rules.troop_stamina_config,
        rules.troop_damage_config,
        rules.tick_config.armies_tick_in_seconds,
        rules.battle_config.cooldown_seconds,
    )
}

pub fn resolve_battle(
    game_id: u32,
    fighters: (family::Fighter, family::Fighter),
    mut attacker: Troops,
    mut defender: Troops,
    context: CombatContext,
    game_context: crate::commands::ExecutionContext,
) -> (Troops, Troops) {
    let rules = game_context.rules.unbox();
    if crate::rules::DAYS_IN_PLAY && context.attacker_is_structure_guard {
        attacker
            .stamina
            .refill(
                ref attacker.boosts,
                attacker.category,
                crate::troops::TroopTier::T1,
                rules.troop_stamina_config,
                rules.tick_config.armies_tick_in_seconds,
                context.timestamp,
            );
    }
    if crate::rules::DAYS_IN_PLAY && context.defender_is_structure_guard {
        defender
            .stamina
            .refill(
                ref defender.boosts,
                defender.category,
                crate::troops::TroopTier::T1,
                rules.troop_stamina_config,
                rules.tick_config.armies_tick_in_seconds,
                context.timestamp,
            );
    }
    let wounds = attacker
        .attack_with_context(
            ref defender,
            family::empowered(game_id, fighters, context),
            rules.troop_stamina_config,
            rules.troop_damage_config,
            rules.tick_config.armies_tick_in_seconds,
            rules.battle_config.cooldown_seconds,
        );
    family::leave_effects(game_id, fighters, wounds, ref attacker, ref defender, game_context);
    (attacker, defender)
}

// Troops owns explorer authorisation; Combat calls it rather than inlining it, to keep its class small.
pub fn authorized_explorer(key: ExplorerKey, actor: ContractAddress, context: ExecutionContext) -> ExplorerTroops {
    combat_troops(key.game_id).command_explorer(key, Some(actor), crate::commands::action_context(context))
}

fn active_explorer(key: ExplorerKey, context: ExecutionContext) -> ExplorerTroops {
    combat_troops(key.game_id).command_explorer(key, None, crate::commands::action_context(context))
}

pub fn combat_troops(game_id: u32) -> IBattleResolutionLibraryDispatcher {
    IBattleResolutionLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::TROOPS) }
}
fn emit<T, +starknet::event::Event<T>, +Into<T, crate::logic::combat_domain::CombatLogic::Event>>(event: T) {
    let event: crate::logic::combat_domain::CombatLogic::Event = event.into();
    let mut keys = array![];
    let mut data = array![];
    starknet::event::Event::append_keys_and_data(@event, ref keys, ref data);
    starknet::syscalls::emit_event_syscall(keys.span(), data.span()).unwrap();
}

fn record_target(key: ExplorerKey, target: u64, context: ExecutionContext) {
    if crate::rules::DEEP_IN_PLAY {
        crate::logic::army_combat::record_target(key, target);
    }
}
