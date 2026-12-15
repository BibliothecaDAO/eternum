use starknet::ContractAddress;

pub const SEAL_FRAGMENTS: u16 = 1000;
pub const STARKNET_WALLET_FRAGMENTS: u16 = 100;
pub const SEAL_DAILY_QUEST_FRAGMENTS: u16 = 20;
pub const WELCOME_PACK_DAILY_QUEST_FRAGMENTS: u16 = 20;
pub const CACHE_TROOPS_PER_GLORY: u16 = 100;
pub const SURFACE_CACHE_PERCENT: u8 = 19;
pub const VEIL_CACHE_PERCENT: u8 = 10;
pub const HOLLOW_CACHE_PERCENT: u8 = 5;

pub const ITEM_PRICE_STAMINA_REFILL: u16 = 100;
pub const ITEM_PRICE_OATH_REROLL: u16 = 25;
pub const ITEM_PRICE_FILL_RELICS: u16 = 75;
pub const ITEM_PRICE_SWORD: u16 = 100;
pub const ITEM_PRICE_SHIELD: u16 = 100;
pub const PACK_PRICE_WELCOME: u16 = 499;
pub const PACK_PRICE_EXPEDITION: u16 = 299;
pub const PACK_PRICE_REFILLS_10: u16 = 799;
pub const PACK_PRICE_REROLLS_10: u16 = 199;
pub const PACK_PRICE_FILL_RELICS_10: u16 = 499;
pub const PACK_PRICE_SWORDS_SHIELDS_5: u16 = 799;
pub const WELCOME_PACK_FRAGMENTS: u16 = 500;
pub const WELCOME_PACK_REFILLS: u8 = 1;
pub const WELCOME_PACK_REROLLS: u8 = 1;
pub const WELCOME_PACK_BOOST_SECONDS: u32 = 432000;
pub const EXPEDITION_PACK_REFILLS: u8 = 3;
pub const EXPEDITION_PACK_REROLLS: u8 = 3;
pub const EXPEDITION_PACK_FILL_RELICS: u8 = 1;
pub const REFILL_PACK_QTY: u8 = 10;
pub const REROLL_PACK_QTY: u8 = 10;
pub const FILL_RELICS_PACK_QTY: u8 = 10;
pub const SWORDS_SHIELDS_PACK_QTY: u8 = 5;
pub const STAMINA_REFILL_DAILY_LIMIT: u8 = 1;
pub const SEASON_ITEM_MASK: u16 = 24;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum ShopItemKind {
    StaminaRefill,
    OathReroll,
    FillRelics,
    Sword,
    Shield,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum ShopPackId {
    Welcome,
    Expedition,
    Refills10,
    Rerolls10,
    FillRelics10,
    SwordsShields5,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct FragmentCredit {
    pub id: felt252,
    pub account: ContractAddress,
    pub amount: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct PackCredit {
    pub id: felt252,
    pub account: ContractAddress,
    pub pack_id: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SealCredit {
    pub id: felt252,
    pub account: ContractAddress,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BuyItem {
    pub item_kind: ShopItemKind,
    pub quantity: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SpendGlory {
    pub home: u64,
    pub amount: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct UseItem {
    pub item_kind: ShopItemKind,
    pub explorer_id: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct GiftSealBought {
    pub id: u64,
}

#[starknet::interface]
pub trait ISealShop<T> {
    fn buy_seal(ref self: T, game_id: u32, actor: ContractAddress, context: crate::commands::ActionContext);
    fn buy_gift_seal(ref self: T, game_id: u32, actor: ContractAddress, context: crate::commands::ActionContext);
    fn buy_item(
        ref self: T, game_id: u32, actor: ContractAddress, command: BuyItem, context: crate::commands::ActionContext,
    );
    fn spend_glory(
        ref self: T, game_id: u32, actor: ContractAddress, command: SpendGlory, context: crate::commands::ActionContext,
    );
}

#[starknet::interface]
pub trait IItemShop<T> {
    fn use_item(
        ref self: T, game_id: u32, actor: ContractAddress, command: UseItem, context: crate::commands::ActionContext,
    );
}

pub fn item_kind_id(kind: ShopItemKind) -> u8 {
    match kind {
        ShopItemKind::StaminaRefill => 0,
        ShopItemKind::OathReroll => 1,
        ShopItemKind::FillRelics => 2,
        ShopItemKind::Sword => 3,
        ShopItemKind::Shield => 4,
    }
}

pub fn pack_id_index(pack: ShopPackId) -> u8 {
    match pack {
        ShopPackId::Welcome => 0,
        ShopPackId::Expedition => 1,
        ShopPackId::Refills10 => 2,
        ShopPackId::Rerolls10 => 3,
        ShopPackId::FillRelics10 => 4,
        ShopPackId::SwordsShields5 => 5,
    }
}

pub fn pack_of(pack_id: u8) -> ShopPackId {
    let mut fields = array![pack_id.into()].span();
    Serde::deserialize(ref fields).expect('unknown pack')
}

pub fn item_price(kind: ShopItemKind) -> u128 {
    match kind {
        ShopItemKind::StaminaRefill => ITEM_PRICE_STAMINA_REFILL.into(),
        ShopItemKind::OathReroll => ITEM_PRICE_OATH_REROLL.into(),
        ShopItemKind::FillRelics => ITEM_PRICE_FILL_RELICS.into(),
        ShopItemKind::Sword => ITEM_PRICE_SWORD.into(),
        ShopItemKind::Shield => ITEM_PRICE_SHIELD.into(),
    }
}


pub fn is_season_item(kind: ShopItemKind) -> bool {
    (SEASON_ITEM_MASK / core::num::traits::Pow::pow(2_u16, item_kind_id(kind).into())) % 2 == 1
}

pub fn holds_cache(seed: u256, depth: u8) -> bool {
    let percent = match depth {
        0 => SURFACE_CACHE_PERCENT,
        1 => VEIL_CACHE_PERCENT,
        2 => HOLLOW_CACHE_PERCENT,
        _ => 0,
    };
    let roll: u256 = core::poseidon::poseidon_hash_span(array!['cache', seed.low.into(), seed.high.into()].span())
        .into();
    roll % 100 < percent.into()
}

pub fn cache_glory(relic: crate::army_relics::ArmyRelic, depth: u8) -> u128 {
    crate::expeditions::depth_reward(
        crate::army_relics::ruin_strength(relic.rank, depth) / CACHE_TROOPS_PER_GLORY.into(), depth,
    )
}
