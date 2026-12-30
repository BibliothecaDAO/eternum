use crate::troops::Troops;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct GuardKey {
    pub game_id: u32,
    pub structure_id: u64,
    pub slot: u8,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq, Default, starknet::Store)]
pub struct Guard {
    pub troops: Troops,
    pub destroyed_tick: u32,
    pub oaths: u16,
    pub antidote: crate::army_relics::ArmyRelicEffect,
}
#[starknet::interface]
pub trait IGuardCombat<T> {
    fn battle_guard(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: crate::commands::Battle,
        context: crate::commands::ActionContext,
    );
}
#[starknet::interface]
pub trait IAmbush<T> {
    fn ambush(
        ref self: T,
        actor: starknet::ContractAddress,
        army: crate::troops::ExplorerKey,
        site: u64,
        context: crate::commands::ActionContext,
    );
}
#[starknet::interface]
pub trait IGuards<T> {
    fn guard(self: @T, key: GuardKey) -> Guard;
    fn add_starting_guard(
        ref self: T,
        key: crate::resources::ResourceKey,
        category: crate::troops::TroopType,
        amount: u128,
        timestamp: u64,
        game_context: crate::commands::ActionContext,
    );
}

#[starknet::interface]
pub trait IGuardInitialization<T> {
    fn initialize_structure_guards(
        ref self: T, key: crate::resources::ResourceKey, seed: u256, timestamp: u64, rules: crate::rules::SliceRules,
    );
}

#[starknet::interface]
pub trait IFrontierGuardInitialization<T> {
    fn initialize_structure_guards(
        ref self: T,
        key: crate::resources::ResourceKey,
        home: u64,
        seed: u256,
        timestamp: u64,
        rules: crate::rules::SliceRules,
        band: bool,
    );
}
