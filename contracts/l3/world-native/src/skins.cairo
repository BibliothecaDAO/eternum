#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SkinGrant {
    pub account: starknet::ContractAddress,
    pub skin: u16,
}

pub fn is_granted_by_hand(skin: u16) -> bool {
    skin == crate::names::SEASON_ONE_REALM_SKIN.into()
        || skin == crate::names::DEVCON_REALM_SKIN.into()
        || skin == crate::names::GOLDEN_DEVCON_REALM_SKIN.into()
        || skin == crate::names::STARKNET_REALM_SKIN.into()
        || skin == crate::names::GIFT_ARCHER_SKIN
}
