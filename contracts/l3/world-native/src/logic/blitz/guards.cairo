use crate::troops::{TroopTier, TroopType, Troops};

pub fn site_guards(category: u8, seed: u256, rules: crate::rules::SliceRules, timestamp: u64) -> Span<Troops> {
    if category == crate::taxonomy::HYPERSTRUCTURE_CATEGORY {
        return hyperstructure_guards(seed, rules, timestamp);
    }
    if category == crate::taxonomy::BEASTS_CATEGORY {
        return array![heavy_guard(any_troop(seed), seed, rules, timestamp)].span();
    }
    assert!(
        category == crate::taxonomy::MINE_CATEGORY || category == crate::taxonomy::CAMP_CATEGORY,
        "invalid guarded structure category",
    );
    array![light_guard(seed, rules, timestamp)].span()
}

fn light_guard(seed: u256, rules: crate::rules::SliceRules, timestamp: u64) -> Troops {
    let limits = rules.troop_limit_config;
    let count = count_between(limits.light_guard_lower_bound, limits.light_guard_upper_bound, seed);
    crate::troops::discovered_guard(any_troop(seed), TroopTier::T1, count, rules, timestamp)
}

fn hyperstructure_guards(seed: u256, rules: crate::rules::SliceRules, timestamp: u64) -> Span<Troops> {
    let categories = array![TroopType::Paladin, TroopType::Knight, TroopType::Archer];
    let mut guards = array![];
    for slot in 0..categories.len() {
        guards.append(heavy_guard(*categories.at(slot), seed + slot.into(), rules, timestamp));
    }
    guards.span()
}

fn heavy_guard(category: TroopType, seed: u256, rules: crate::rules::SliceRules, timestamp: u64) -> Troops {
    let limits = rules.troop_limit_config;
    let count = count_between(limits.heavy_guard_lower_bound, limits.heavy_guard_upper_bound, seed);
    crate::troops::discovered_guard(category, TroopTier::T2, count, rules, timestamp)
}

fn any_troop(seed: u256) -> TroopType {
    match crate::random::range(seed, 2, 3) {
        0 => TroopType::Knight,
        1 => TroopType::Paladin,
        _ => TroopType::Archer,
    }
}

fn count_between(lower: u16, upper: u16, seed: u256) -> u128 {
    let lower: u128 = lower.into();
    lower + crate::random::range(seed, 1, Into::<u16, u128>::into(upper) - lower + 1)
}
