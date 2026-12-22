use crate::resources::ResourceKey;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum BoonKind {
    Traveller,
    Hunter,
    Worker,
    Warrior,
}

pub const BOON_KINDS: [BoonKind; 4] = [BoonKind::Traveller, BoonKind::Hunter, BoonKind::Worker, BoonKind::Warrior];

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct AltarMinutes {
    pub traveller: u32,
    pub hunter: u32,
    pub worker: u32,
    pub warrior: u32,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BoonDayKey {
    pub game_id: u32,
    pub aspect: u8,
    pub day: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BoonDay {
    pub boon: Option<BoonKind>,
    pub banes: Span<SentBane>,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SentBane {
    pub kind: BoonKind,
    pub sender: u8,
}

#[derive(Copy, Drop, Serde)]
pub struct BoonRules {
    pub traveller_percent: u8,
    pub hunter_percent: u8,
    pub worker_percent: u8,
    pub warrior_percent: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct BoonWindow {
    pub percent: u16,
    pub start: u64,
    pub end: u64,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct RateWindow {
    pub rate: u64,
    pub start: u32,
    pub end: u32,
}

#[starknet::interface]
pub trait IBoonEffects<T> {
    fn traveller_windows(self: @T, home: ResourceKey, from: u64, until: u64) -> Span<BoonWindow>;
    fn worker_rates(
        self: @T, home: ResourceKey, resource_types: Span<u8>, from: u64, until: u64,
    ) -> Span<Span<RateWindow>>;
}

pub fn step_of(rules: BoonRules, kind: BoonKind) -> u16 {
    match kind {
        BoonKind::Traveller => rules.traveller_percent,
        BoonKind::Hunter => rules.hunter_percent,
        BoonKind::Worker => rules.worker_percent,
        BoonKind::Warrior => rules.warrior_percent,
    }.into()
}

pub fn percent_on(day: BoonDay, kind: BoonKind, step: u16) -> u16 {
    let blessed = day.boon == Some(kind);
    if blessed == is_cursed(day, kind) {
        return 100;
    }
    let raises = blessed == (kind != BoonKind::Warrior);
    if raises {
        100 + step
    } else {
        100 - step
    }
}

fn is_cursed(day: BoonDay, kind: BoonKind) -> bool {
    for bane in day.banes {
        if *bane.kind == kind {
            return true;
        }
    }
    false
}
