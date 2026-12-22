use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
use crate::troops::{ExplorerKey, ExplorerTroops, IBattleResolutionDispatcherTrait};

pub fn enter(key: ExplorerKey, army: ExplorerTroops, context: ExecutionContext) {
    let state = crate::state::read();
    assert!(state.deep.army_ticks.read((key.game_id, key.explorer_id)).is_none(), "army already entered Deep");
    write_tick(key, context.timestamp / context.rules.unbox().tick_config.armies_tick_in_seconds);
    crate::logic::deep_sites::count_entry(key.game_id, army.owner, context);
    crate::logic::deep_shadow::went_down(
        crate::resources::ResourceKey { game_id: key.game_id, entity_id: army.owner },
        crate::logic::army_days::require(key),
        army.troops.count,
    );
}

pub fn settle(key: ExplorerKey, mut army: ExplorerTroops, context: ExecutionContext) -> ExplorerTroops {
    let Some((after, tick)) = projected_count(key, army, context) else {
        return army;
    };
    let before = army.troops.count;
    army.troops.count = after;
    drained(key, army, before, tick, context)
}

pub fn is_dead(key: ExplorerKey, army: ExplorerTroops, context: ExecutionContext) -> bool {
    match projected_count(key, army, context) {
        Some((after, _)) => after == 0,
        None => false,
    }
}

fn projected_count(key: ExplorerKey, army: ExplorerTroops, context: ExecutionContext) -> Option<(u128, u64)> {
    let (venom, venom_tick) = crate::logic::boss_powers::army_venom(key);
    let deep_tick = deep_tick(key);
    if deep_tick.is_none() {
        assert!(!crate::logic::deep::contains(key.game_id, army.coord), "Deep army has no tick");
        if venom == 0 {
            return None;
        }
    }
    let last_tick = deep_tick.unwrap_or(venom_tick);
    let day = crate::logic::army_days::require(key);
    let nightfall = crate::logic::army_days::nightfall(context.game.unbox(), day);
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let tick = core::cmp::min(context.timestamp, nightfall) / interval;
    if tick <= last_tick {
        return None;
    }
    let poison = if deep_tick.is_some() {
        crate::logic::deep::poison_at(key.game_id, day, army.coord)
    } else {
        0
    };
    let oaths = crate::logic::progression::require(key).oaths;
    let (antidote_rank, expiry_tick) =
        match crate::logic::army_relics::effect(
            crate::army_relics::ArmyRelicEffectKey {
                game_id: key.game_id, explorer_id: key.explorer_id, kind: crate::army_relics::RelicKind::Antidote,
            },
        ) {
        Some(active) => (active.rank, active.expires_at / interval),
        None => (0, 0),
    };
    let after = crate::army_relics::deep_troops_after_ticks(
        army.troops.count, oaths, poison + venom, antidote_rank, last_tick, expiry_tick, tick,
    );
    Some((after, tick))
}

fn deep_tick(key: ExplorerKey) -> Option<u64> {
    crate::state::read().deep.army_ticks.read((key.game_id, key.explorer_id))
}

fn drained(
    key: ExplorerKey, army: ExplorerTroops, before: u128, tick: u64, context: ExecutionContext,
) -> ExplorerTroops {
    if army.troops.count != 0 {
        if deep_tick(key).is_some() {
            write_tick(key, tick);
        } else {
            crate::logic::boss_powers::army_settled_to(key, tick);
        }
    }
    crate::logic::combat::combat_troops(key.game_id)
        .finish_battle(key, army, before, crate::commands::action_context(context));
    army
}

fn write_tick(key: ExplorerKey, tick: u64) {
    crate::state::write().deep.army_ticks.write((key.game_id, key.explorer_id), Some(tick));
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'DeepArmy', keys: keys.span(), values: array![tick.into()].span(),
            },
        ),
    );
}

pub fn remove(key: ExplorerKey) {
    let state = crate::state::write();
    if state.deep.army_ticks.read((key.game_id, key.explorer_id)).is_none() {
        return;
    }
    state.deep.army_ticks.write((key.game_id, key.explorer_id), None);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'DeepArmy', keys: keys.span() },
        ),
    );
}
