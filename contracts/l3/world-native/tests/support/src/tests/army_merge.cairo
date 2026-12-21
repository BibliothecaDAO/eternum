pub use crate::progression::ArmyProgress;
pub use crate::rules::RESOURCE_PRECISION;
pub use crate::tests::state::{GameState, TroopObservationTrait};
pub use crate::troops::{ExplorerKey, StaminaSource, TroopSlotKey};
pub use super::progression::{stamina_level, write_stamina_level};
pub use super::registrar::{day_start, expedition_armies, expedition_home, setup, transfer};
pub use super::resource_commands::execute_in_game;
pub fn progress(d: super::Deployment, key: ExplorerKey) -> Option<ArmyProgress> {
    snforge_std::interact_with_state(d.games, || crate::logic::progression::read(key))
}
pub fn write_progress(d: super::Deployment, key: ExplorerKey, value: ArmyProgress) {
    snforge_std::interact_with_state(d.games, || crate::logic::progression::write(key, value));
}
pub fn slot_at_home(d: super::Deployment, key: ExplorerKey, home: u64, index: u8) -> crate::troops::ArmySlot {
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::army_slot_storage::read(
            TroopSlotKey { game_id: key.game_id, structure_id: home, category: 0, slot: index },
        )
            .unwrap(),
    )
}
pub fn timers(d: super::Deployment, key: ExplorerKey, amount: u64, cooldown: u32) {
    let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let settled_at = super::play_fixture::FIXTURE_START.try_into().unwrap();
    army.troops.stamina = crate::troops::Stamina { amount, settled_at, remainder: 0 }.into();
    army.troops.battle_cooldown_end = cooldown;
    super::resource_commands::set_explorer_fixture(d.games, key, army);
}
