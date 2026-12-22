use core::poseidon::poseidon_hash_span;
use crate::troops::TroopType;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum VeilBossKind {
    Hydra,
    Wyvern,
    Ammit,
    Kappa,
    Kitsune,
    Basilisk,
}

pub const VEIL_BOSS_KINDS: [VeilBossKind; 6] = [
    VeilBossKind::Hydra, VeilBossKind::Wyvern, VeilBossKind::Ammit, VeilBossKind::Kappa, VeilBossKind::Kitsune,
    VeilBossKind::Basilisk,
];
const KIND_ORDERS: u256 = 720;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct VeilBoss {
    pub kind: VeilBossKind,
    pub points: u8,
    pub troops_counted: u128,
    pub site_id: u64,
    pub beaten: bool,
}

#[derive(Copy, Drop)]
pub struct VeilBossRules {
    pub points_base: u8,
    pub points_limit: u8,
    pub troops_per_point: u32,
    pub first_ring_percent: u8,
}

#[starknet::interface]
pub trait IVeilBoss<T> {
    fn raise_veil_boss(
        ref self: T,
        home: crate::resources::ResourceKey,
        center: crate::troops::Coord,
        context: crate::commands::ActionContext,
    );
}

pub fn kind_of_day(seed: felt252, region_id: u32, day: u64) -> VeilBossKind {
    let draw: u256 = poseidon_hash_span(array![seed, 'veil boss', region_id.into()].span()).into();
    let order = order_kinds((draw % KIND_ORDERS).try_into().unwrap());
    *order.at((day % order.len().into()).try_into().unwrap())
}

pub fn order_kinds(mut order: u32) -> Span<VeilBossKind> {
    let mut left = VEIL_BOSS_KINDS.span();
    let mut kinds = array![];
    while !left.is_empty() {
        let pick = order % left.len();
        order /= left.len();
        let mut rest = array![];
        for index in 0..left.len() {
            if index == pick {
                kinds.append(*left.at(index));
            } else {
                rest.append(*left.at(index));
            }
        }
        left = rest.span();
    }
    kinds.span()
}

pub fn troop_of(kind: VeilBossKind) -> TroopType {
    match kind {
        VeilBossKind::Hydra | VeilBossKind::Wyvern | VeilBossKind::Ammit => TroopType::Knight,
        VeilBossKind::Kappa | VeilBossKind::Kitsune | VeilBossKind::Basilisk => TroopType::Archer,
    }
}

pub fn count_beaten(boss: VeilBoss, troops: u128, rules: VeilBossRules) -> VeilBoss {
    let point = rules.troops_per_point.into() * crate::rules::RESOURCE_PRECISION;
    let counted = boss.troops_counted + troops;
    let points = Into::<u8, u128>::into(boss.points) + counted / point;
    if points >= rules.points_limit.into() {
        return VeilBoss { points: rules.points_limit, troops_counted: 0, ..boss };
    }
    VeilBoss { points: points.try_into().unwrap(), troops_counted: counted % point, ..boss }
}
