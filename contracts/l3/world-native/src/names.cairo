use starknet::ContractAddress;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct EntityName {
    pub name: felt252,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SetEntityName {
    pub entity_id: u64,
    pub name: felt252,
}

pub const DEFAULT_REALM_SKIN: u8 = 0;
pub const BASE_REALM_SKIN: u8 = 1;
pub const SEASON_ONE_REALM_SKIN: u8 = 2;
pub const WONDER_REALM_SKIN: u8 = 3;
pub const DEVCON_REALM_SKIN: u8 = 4;
pub const GOLDEN_DEVCON_REALM_SKIN: u8 = 5;
pub const STARKNET_REALM_SKIN: u8 = 6;
pub const PROWESS_KNIGHT_SKIN: u16 = 7;
pub const LUMINARY_KNIGHT_SKIN: u16 = 8;
pub const HAVOC_KNIGHT_SKIN: u16 = 9;
pub const INSIGHT_KNIGHT_SKIN: u16 = 10;
pub const GIFT_ARCHER_SKIN: u16 = 11;
pub const KNIGHT_SKINS: [u16; 4] = [PROWESS_KNIGHT_SKIN, LUMINARY_KNIGHT_SKIN, HAVOC_KNIGHT_SKIN, INSIGHT_KNIGHT_SKIN];

pub fn holds_realm_skin(account_held: bool, aspect: u8, has_wonder: bool, dev_unlocked: bool, family: u8) -> bool {
    if family == DEFAULT_REALM_SKIN || family == BASE_REALM_SKIN {
        return true;
    }
    if family == WONDER_REALM_SKIN {
        return has_wonder || (dev_unlocked && aspect != 0);
    }
    if family == SEASON_ONE_REALM_SKIN {
        return (account_held || dev_unlocked) && aspect != 0;
    }
    if family == DEVCON_REALM_SKIN || family == GOLDEN_DEVCON_REALM_SKIN || family == STARKNET_REALM_SKIN {
        return account_held || dev_unlocked;
    }
    false
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct RealmSkin {
    pub family: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SetAccountSkin {
    pub slot: u8,
    pub skin: u16,
}

#[starknet::interface]
pub trait INames<T> {
    #[cfg(feature: "test_support")]
    fn entity_name(self: @T, key: crate::resources::ResourceKey) -> EntityName;
    fn set_entity_name(
        ref self: T,
        game_id: u32,
        actor: ContractAddress,
        command: SetEntityName,
        context: crate::commands::ActionContext,
    );
    #[cfg(feature: "test_support")]
    fn equipped_skin(self: @T, game_id: u32, account: ContractAddress, slot: u8) -> Option<u16>;
    fn set_account_skin(
        ref self: T,
        game_id: u32,
        actor: ContractAddress,
        command: SetAccountSkin,
        context: crate::commands::ActionContext,
    );
}
