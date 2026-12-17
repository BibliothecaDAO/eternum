pub const RUIN_SOURCE: felt252 = 'ruin';
pub const BAND_SOURCE: felt252 = 'band';

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum GloryWin {
    Ruin: u128,
    Band: u8,
    Site: (u64, u8),
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct GloryCarry {
    pub account: starknet::ContractAddress,
    pub glory: u128,
}

#[starknet::interface]
pub trait IGloryWins<T> {
    fn win_glory(ref self: T, home: crate::resources::ResourceKey, win: GloryWin, timestamp: u64);
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct GloryRules {
    pub daily_line: u32,
    pub ruins_a_day: u16,
    pub site_take: u32,
    pub site_held_seconds: u64,
    pub altar_fire: u32,
    pub stage: u32,
    pub veil_band: u32,
    pub hollow_band: u32,
    pub bands_a_day: u16,
    pub bane_day: u32,
}

pub const NO_GLORY: GloryRules = GloryRules {
    daily_line: 0,
    ruins_a_day: 0,
    site_take: 0,
    site_held_seconds: 0,
    altar_fire: 0,
    stage: 0,
    veil_band: 0,
    hollow_band: 0,
    bands_a_day: 0,
    bane_day: 0,
};

pub fn past_the_line(won_today: u128, glory: u128, line: u128) -> u128 {
    let room = if won_today < line {
        line - won_today
    } else {
        0
    };
    let full = core::cmp::min(glory, room);
    full + (glory - full) / 2
}

pub fn band_glory(rules: GloryRules, depth: u8) -> u32 {
    match depth {
        1 => rules.veil_band,
        2 => rules.hollow_band,
        _ => 0,
    }
}

pub fn stage_glory(rules: GloryRules, height: u32, stage_height: u32) -> u128 {
    Into::<u32, u128>::into(height) * rules.stage.into() * crate::rules::RESOURCE_PRECISION / stage_height.into()
}

pub fn site_tag(site: u64) -> felt252 {
    core::poseidon::poseidon_hash_span(array!['take', site.into()].span())
}
