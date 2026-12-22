use starknet::ContractAddress;

pub const SEAL_FRAGMENTS: u16 = 1000;
pub const STARKNET_WALLET_FRAGMENTS: u16 = 100;
pub const SEAL_DAILY_QUEST_FRAGMENTS: u16 = 20;
pub const WELCOME_PACK_DAILY_QUEST_FRAGMENTS: u16 = 20;

pub const ITEM_PRICE_STAMINA_REFILL: u16 = 100;
pub const ITEM_PRICE_OATH_REROLL: u16 = 25;
pub const ITEM_PRICE_FILL_RELICS: u16 = 75;
pub const ITEM_PRICE_SWORD: u16 = 100;
pub const ITEM_PRICE_SHIELD: u16 = 100;
pub const STAMINA_REFILL_DECAY_PERCENT: u8 = 20;
pub const SEASON_ITEM_MASK: u16 = 24;
const SECONDS_PER_DAY: u64 = 86400;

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
    FirstPurchaseGift,
    City,
    Kingdom,
    Empire,
    Boss,
    Boon,
}

#[derive(Copy, Drop, Debug, PartialEq)]
pub enum OfferRepeat {
    Always,
    Season,
    Account,
    Boon,
}

#[derive(Copy, Drop)]
pub struct ShopOffer {
    pub repeat: OfferRepeat,
    pub fragments: u16,
    pub item_counts: [u8; 5],
    pub quest_boost_days: u8,
    pub archer_skin: bool,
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
        ShopPackId::FirstPurchaseGift => 6,
        ShopPackId::City => 7,
        ShopPackId::Kingdom => 8,
        ShopPackId::Empire => 9,
        ShopPackId::Boss => 10,
        ShopPackId::Boon => 11,
    }
}

pub fn pack_of(pack_id: u8) -> ShopPackId {
    let mut fields = array![pack_id.into()].span();
    Serde::deserialize(ref fields).expect('unknown pack')
}

pub fn offer(pack: ShopPackId) -> ShopOffer {
    *crate::balance::offers::OFFERS.span().at(pack_id_index(pack).into())
}

pub fn quest_boost_seconds(pack: ShopPackId) -> u64 {
    offer(pack).quest_boost_days.into() * SECONDS_PER_DAY
}

fn item_kind_of(kind_id: u8) -> ShopItemKind {
    let mut fields = array![kind_id.into()].span();
    Serde::deserialize(ref fields).expect('unknown item')
}

pub fn offered_items(offer: ShopOffer) -> Array<(ShopItemKind, u8)> {
    let mut items = array![];
    let mut kind_id: u8 = 0;
    for count in offer.item_counts.span() {
        if *count != 0 {
            items.append((item_kind_of(kind_id), *count));
        }
        kind_id += 1;
    }
    items
}

pub fn stamina_refill_gain(maximum: u64, used_today: u8) -> u64 {
    let kept: u256 = (100 - STAMINA_REFILL_DECAY_PERCENT).into();
    let mut gain: u256 = maximum.into();
    let mut whole: u256 = 1;
    for _ in 0..used_today {
        gain = gain * kept;
        whole = whole * 100;
        if gain < whole {
            return 0;
        }
    }
    (gain / whole).try_into().unwrap()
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
