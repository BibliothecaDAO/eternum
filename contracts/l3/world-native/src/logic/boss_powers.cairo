use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use starknet::storage_access::StorePacking;
use crate::boss_powers::{
    Fighter, IBossPowersLibraryDispatcher, Power, PowerEffects, PowerEffectsKey, Strength,
    Struck,
};
use crate::commands::ExecutionContext;
use crate::expeditions::ExpeditionDiscoveryKey;
use crate::guards::GuardKey;
use crate::logic::expedition_rules::boss_power_rules;
use crate::resources::ResourceKey;
use crate::troops::ExplorerKey;
use crate::veil_boss::{VeilBoss, VeilBossKind};

pub fn army_key(key: ExplorerKey) -> PowerEffectsKey {
    PowerEffectsKey { game_id: key.game_id, entity_id: key.explorer_id, slot: 0 }
}

pub fn guard_key(key: GuardKey) -> PowerEffectsKey {
    PowerEffectsKey { game_id: key.game_id, entity_id: key.structure_id, slot: key.slot }
}

pub fn read(key: PowerEffectsKey) -> PowerEffects {
    StorePacking::unpack(stored(key))
}

fn stored(key: PowerEffectsKey) -> felt252 {
    crate::state::read().troops.power_effects.read((key.game_id, key.entity_id, key.slot))
}

fn write(key: PowerEffectsKey, effects: PowerEffects) {
    let packed = StorePacking::pack(effects);
    if packed == stored(key) {
        return;
    }
    if packed == 0 {
        remove(key);
        return;
    }
    crate::state::write().troops.power_effects.write((key.game_id, key.entity_id, key.slot), packed);
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    effects.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'PowerEffects', keys: keys.span(), values: values.span() },
        ),
    );
}

pub fn remove(key: PowerEffectsKey) {
    if stored(key) == 0 {
        return;
    }
    crate::state::write().troops.power_effects.write((key.game_id, key.entity_id, key.slot), 0);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'PowerEffects', keys: keys.span() },
        ),
    );
}

pub fn remove_army(key: ExplorerKey) {
    remove(army_key(key));
}

pub fn remove_guard(key: GuardKey) {
    remove(guard_key(key));
}

fn boss_of(home: ResourceKey, day: u64) -> Option<VeilBoss> {
    crate::logic::veil_boss::read(
        ExpeditionDiscoveryKey { game_id: home.game_id, structure_id: home.entity_id, epoch: day },
    )
}

fn won_power(boss: Option<VeilBoss>) -> Option<Power> {
    let boss = boss?;
    if boss.beaten {
        Some(Power { kind: boss.kind, points: boss.points })
    } else {
        None
    }
}

fn boss_met(game_id: u32, fighter: Fighter) -> Option<VeilBoss> {
    if fighter.home == 0 {
        return None;
    }
    let day = crate::logic::army_days::require(ExplorerKey { game_id, explorer_id: fighter.entity_id });
    boss_of(ResourceKey { game_id, entity_id: fighter.home }, day)
}

fn powers(game_id: u32, fighters: (Fighter, Fighter)) -> (Option<Power>, Option<Power>) {
    let (first, second) = fighters;
    let first_boss = boss_met(game_id, first);
    let second_boss = boss_met(game_id, second);
    (fighting_power(first, first_boss, second_boss), fighting_power(second, second_boss, first_boss))
}

fn fighting_power(fighter: Fighter, own: Option<VeilBoss>, foe: Option<VeilBoss>) -> Option<Power> {
    if fighter.home != 0 {
        return won_power(own);
    }
    let boss = foe?;
    if boss.site_id == fighter.entity_id && !boss.beaten {
        Some(Power { kind: boss.kind, points: boss.points })
    } else {
        None
    }
}

fn effects_key(game_id: u32, fighter: Fighter) -> PowerEffectsKey {
    PowerEffectsKey { game_id, entity_id: fighter.entity_id, slot: fighter.slot }
}

pub fn strengths(game_id: u32, fighters: (Fighter, Fighter)) -> (Strength, Strength) {
    let (first, second) = fighters;
    let (first_power, second_power) = powers(game_id, fighters);
    let rules = boss_power_rules();
    (
        crate::boss_powers::strength(first_power, read(effects_key(game_id, first)), second.entity_id, rules),
        crate::boss_powers::strength(second_power, read(effects_key(game_id, second)), first.entity_id, rules),
    )
}

pub fn leave_effects(game_id: u32, fighters: (Fighter, Fighter), struck: (Struck, Struck)) {
    let (first, second) = fighters;
    let (left, right) = struck;
    let (a, b) = powers(game_id, fighters);
    if left.lives {
        end_exchange(effects_key(game_id, first), a, left, second.entity_id, right);
    }
    if right.lives {
        end_exchange(effects_key(game_id, second), b, right, first.entity_id, left);
    }
}

fn end_exchange(key: PowerEffectsKey, power: Option<Power>, struck: Struck, foe: u64, other: Struck) {
    write(key, crate::boss_powers::after_exchange(read(key), power, struck, foe, other, boss_power_rules()));
}

pub fn dispatcher(game_id: u32) -> IBossPowersLibraryDispatcher {
    IBossPowersLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::RELICS) }
}

pub fn tick_of(context: ExecutionContext) -> u64 {
    context.timestamp / context.rules.unbox().tick_config.armies_tick_in_seconds
}

pub fn reinforce_shield(key: ExplorerKey, home: u64, total: u128, added: u128) {
    let day = crate::logic::army_days::require(key);
    let power = won_power(boss_of(ResourceKey { game_id: key.game_id, entity_id: home }, day));
    if crate::boss_powers::points_of(power, VeilBossKind::Ammit) == 0 {
        return;
    }
    let effects = read(army_key(key));
    let shield = crate::boss_powers::reinforced_shield(power, effects.shield, total, added, boss_power_rules());
    write(army_key(key), PowerEffects { shield, ..effects });
}

pub fn fill_army_shield(key: ExplorerKey, home: u64, count: u128) {
    let day = crate::logic::army_days::require(key);
    let power = won_power(boss_of(ResourceKey { game_id: key.game_id, entity_id: home }, day));
    if crate::boss_powers::points_of(power, VeilBossKind::Ammit) != 0 {
        fill_shield(army_key(key), power, count);
    }
}

fn fill_shield(key: PowerEffectsKey, power: Option<Power>, count: u128) {
    let shield = crate::boss_powers::thick_hide(power, count, boss_power_rules());
    write(key, PowerEffects { shield, ..read(key) });
}

pub fn fill_boss_shield(site: ResourceKey, boss: VeilBoss) {
    if boss.kind == VeilBossKind::Ammit {
        let key = PowerEffectsKey { game_id: site.game_id, entity_id: site.entity_id, slot: 0 };
        let power = Some(Power { kind: boss.kind, points: boss.points });
        fill_shield(key, power, crate::logic::expeditions::site_troops(site));
    }
}

pub fn fill_home_shields(home: ResourceKey, day: u64, boss: VeilBoss, context: ExecutionContext) {
    if boss.kind != VeilBossKind::Ammit {
        return;
    }
    for id in crate::logic::troops::home_armies(home) {
        let key = ExplorerKey { game_id: home.game_id, explorer_id: *id };
        if crate::logic::army_days::require(key) != day {
            continue;
        }
        let army = crate::logic::troops::command_explorer(key, None, context.timestamp, context);
        if army.troops.count != 0 {
            fill_army_shield(key, home.entity_id, army.troops.count);
        }
    }
}
