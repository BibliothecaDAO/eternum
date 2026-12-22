use crate::boons::{BoonDayKey, BoonKind, BoonWindow, RateWindow};
use crate::resources::ResourceKey;

#[inline(always)]
pub fn percent(_key: BoonDayKey, _kind: BoonKind) -> u16 {
    100
}

#[inline(always)]
pub fn home_percent(_home: ResourceKey, _day: u64, _kind: BoonKind) -> u16 {
    100
}

#[inline(always)]
pub fn foes_sent(_home: ResourceKey, _day: u64, troops: u128) -> u128 {
    troops
}

#[inline(always)]
pub fn traveller_windows(_home: ResourceKey, _from: u64, _until: u64) -> Span<BoonWindow> {
    array![].span()
}

#[inline(always)]
pub fn worker_rates(_home: ResourceKey, resource_types: Span<u8>, _from: u64, _until: u64) -> Span<Span<RateWindow>> {
    let mut rates = array![];
    for _ in resource_types {
        rates.append(array![].span());
    }
    rates.span()
}

pub fn read_windows(_home: ResourceKey, _kind: BoonKind, _from: u64, _until: u64) -> Span<BoonWindow> {
    array![].span()
}

pub fn read_worker_rates(
    home: ResourceKey, resource_types: Span<u8>, from: u64, until: u64,
) -> Span<Span<RateWindow>> {
    worker_rates(home, resource_types, from, until)
}
