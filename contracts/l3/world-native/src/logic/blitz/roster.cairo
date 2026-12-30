use core::num::traits::Zero;
use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::resources::IResourceOperationsDispatcherTrait;
use crate::stamina::StaminaSourceTrait;

pub fn record(game_id: u32, players: Span<ContractAddress>) {
    assert!(crate::logic::game::game_exists(game_id), "game does not exist");
    assert!(crate::logic::game::game(game_id).family == crate::game::BLITZ, "not a Blitz game");
    assert!(!players.is_empty(), "empty roster");
    assert!(players.len() <= crate::balance::map::REALM_PLACES.span().len(), "invalid roster");
    let state = crate::state::write();
    assert!(state.roster.sizes.read(game_id) == 0, "roster already recorded");
    let mut seen: core::dict::Felt252Dict<u8> = Default::default();
    for index in 0..players.len() {
        let player = *players.at(index);
        assert!(player.is_non_zero(), "zero roster player");
        assert!(seen.get(player.into()) == 0, "duplicate roster player");
        seen.insert(player.into(), 1);
        state.roster.players.write((game_id, index), player);
    }
    state.roster.sizes.write(game_id, players.len());
}

pub fn enter(game_id: u32, player: ContractAddress, timestamp: u64) {
    let game = crate::logic::game::game(game_id);
    if timestamp >= game.start_main_at {
        return;
    }
    assert!(
        crate::logic::settlement::entry(crate::settlement::EntryKey { game_id, owner: player }).is_some(),
        "not in the roster",
    );
    let state = crate::state::write();
    if state.roster.entered.read((game_id, player)) {
        return;
    }
    state.roster.entered.write((game_id, player), true);
    let entered = state.roster.entered_count.read(game_id) + 1;
    state.roster.entered_count.write(game_id, entered);
    if entered == size(game_id) {
        start_now(game_id, game, timestamp);
    }
}

fn start_now(game_id: u32, game: crate::game::GameRegistry, now: u64) {
    for realm in 1..size(game_id) + 1 {
        restart_starting_army(crate::resources::ResourceKey { game_id, entity_id: realm.into() }, now);
    }
    crate::logic::game::write_game(
        game_id,
        crate::game::GameRegistry {
            start_settling_at: now,
            start_main_at: now,
            end_at: now + (game.end_at - game.start_main_at),
            scheduled_end_at: now + (game.scheduled_end_at - game.start_main_at),
            ..game,
        },
    );
}

pub fn size(game_id: u32) -> u32 {
    crate::state::read().roster.sizes.read(game_id)
}

pub fn seating(game_id: u32) -> bool {
    crate::state::read().settlements.progress.read(game_id).registered.into() < size(game_id)
}

pub fn draw_player(game_id: u32, seat: u32, seed: u256) -> ContractAddress {
    let state = crate::state::write();
    let remaining = size(game_id) - seat;
    let pick = seat + crate::random::range(seed, 98139, remaining.into()).try_into().unwrap();
    let player = state.roster.players.read((game_id, pick));
    state.roster.players.write((game_id, pick), state.roster.players.read((game_id, seat)));
    state.roster.players.write((game_id, seat), player);
    player
}

fn restart_starting_army(home: crate::resources::ResourceKey, now: u64) {
    for army in crate::logic::troops::home_armies(home) {
        let key = crate::troops::ExplorerKey { game_id: home.game_id, explorer_id: *army };
        let explorer = crate::logic::troops::explorer(key).expect('missing army');
        let mut troops = crate::logic::army_slots::resolve(key, explorer, Option::None).troops;
        if troops.stamina.inline().settled_at.into() > now {
            troops.stamina.set_settled_at(now);
            crate::logic::troops::TroopState::update_troops(key, troops);
        }
    }
    crate::logic::structure_actions::resources_dispatcher(home.game_id)
        .restart_troop_clocks(
            home,
            crate::troops::stock_resource(crate::balance::settlement::STARTING_TROOP, crate::troops::TroopTier::T1),
            now,
        );
}
