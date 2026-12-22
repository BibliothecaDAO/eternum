use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
use crate::resources::ResourceKey;
use crate::troops::{ExplorerKey, ExplorerTroops, IArmyDaysDispatcherTrait, IArmyDaysLibraryDispatcher};

#[inline(always)]
pub fn today(game: crate::game::GameRegistry, timestamp: u64) -> u64 {
    if crate::rules::DAYS_IN_PLAY {
        crate::days::day_of(game, crate::clock::day_unit_seconds(game), timestamp).index
    } else {
        0
    }
}

pub fn nightfall(game: crate::game::GameRegistry, day: u64) -> u64 {
    crate::days::day_at_index(game, crate::clock::day_unit_seconds(game), day).end
}

pub fn require(key: ExplorerKey) -> u64 {
    if crate::rules::DAYS_IN_PLAY {
        crate::state::read().troops.army_days.read((key.game_id, key.explorer_id)).expect('missing army day')
    } else {
        0
    }
}

pub fn create(key: ExplorerKey, day: u64) {
    let state = crate::state::write();
    assert!(state.troops.army_days.read((key.game_id, key.explorer_id)).is_none(), "army day already assigned");
    state.troops.army_days.write((key.game_id, key.explorer_id), Some(day));
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'ArmyDay', keys: keys.span(), values: array![day.into()].span(),
            },
        ),
    );
}

pub fn remove(key: ExplorerKey) {
    let state = crate::state::write();
    if state.troops.army_days.read((key.game_id, key.explorer_id)).is_none() {
        return;
    }
    state.troops.army_days.write((key.game_id, key.explorer_id), None);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'ArmyDay', keys: keys.span() },
        ),
    );
}

pub fn end_home_armies(home: ResourceKey, context: ExecutionContext) {
    if crate::rules::DAYS_IN_PLAY {
        army_days(home.game_id).expire_home_armies(home, crate::commands::action_context(context));
    }
}

pub fn end_army(key: ExplorerKey, army: ExplorerTroops, context: ExecutionContext) {
    army_days(key.game_id).expire_explorer(key, army, crate::commands::action_context(context));
}

fn army_days(game_id: u32) -> IArmyDaysLibraryDispatcher {
    IArmyDaysLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::ECONOMY) }
}

pub fn expire_explorer(key: ExplorerKey, army: ExplorerTroops, context: ExecutionContext) {
    let day = require(key);
    if let Some(survivors) = settle_expired(key, army, context) {
        crate::logic::stores::send_troops_home(
            ResourceKey { game_id: key.game_id, entity_id: army.owner }, day, array![survivors].span(),
        );
    }
}

pub fn expire_home_armies(home: ResourceKey, context: ExecutionContext) {
    let current_day = today(context.game.unbox(), context.timestamp);
    let mut ended = current_day;
    let mut survivors = array![];
    for id in crate::logic::troops::home_armies(home) {
        let key = ExplorerKey { game_id: home.game_id, explorer_id: *id };
        let army = crate::logic::troops::explorer(key).expect('missing home army');
        let day = require(key);
        if day != current_day {
            ended = day;
            if let Some(troops) = settle_expired(key, army, context) {
                survivors.append(troops);
            }
        } else if crate::logic::deep_armies::is_dead(key, army, context) {
            reap_deep_explorer(key, army, context);
        }
    }
    crate::logic::stores::send_troops_home(home, ended, survivors.span());
}

fn settle_expired(
    key: ExplorerKey, mut explorer: ExplorerTroops, context: ExecutionContext,
) -> Option<crate::resources::ReturningArmy> {
    let current_day = today(context.game.unbox(), context.timestamp);
    assert!(require(key) < current_day, "army has not expired");
    explorer = crate::logic::army_slots::resolve(key, explorer, None);
    explorer = crate::logic::deep_armies::settle(key, explorer, context);
    if explorer.troops.count == 0 {
        return None;
    }
    crate::logic::troops::end_explorer(key, explorer, false);
    Some(
        crate::resources::ReturningArmy {
            troops: crate::resources::ResourceAmount {
                resource_type: crate::troops::stock_resource(explorer.troops.category, explorer.troops.tier),
                amount: explorer.troops.count,
            },
            from_deep: crate::logic::deep::contains(key.game_id, explorer.coord),
        },
    )
}

fn reap_deep_explorer(key: ExplorerKey, explorer: ExplorerTroops, context: ExecutionContext) {
    let resolved = crate::logic::army_slots::resolve(key, explorer, None);
    let settled = crate::logic::deep_armies::settle(key, resolved, context);
    assert!(settled.troops.count == 0, "living army cannot be reaped");
}
