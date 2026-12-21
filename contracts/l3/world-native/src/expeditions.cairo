use crate::rules::BiomeClimateConfig;
use crate::troops::Coord;

// A site retains its category and clear receipt after its structure and guards are removed.

pub fn is_site_category(category: u8) -> bool {
    category == crate::taxonomy::CAMP_CATEGORY
        || category == crate::taxonomy::RIFT_CATEGORY
        || category == crate::taxonomy::RUIN_CATEGORY
        || category == crate::taxonomy::BEASTS_CATEGORY
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct ExpeditionSite {
    pub category: u8,
    pub initial_guard_count: u128,
    pub alt: bool,
    pub col: u32,
    pub row: u32,
    pub clear: Option<SiteClear>,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct SiteClear {
    pub explorer_id: u64,
    pub home_id: u64,
    pub reward: Option<crate::resources::ResourceAmount>,
}

#[starknet::interface]
pub trait IExpeditionSite<T> {
    fn expedition_site(self: @T, key: crate::resources::ResourceKey) -> Option<ExpeditionSite>;
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SitePayout {
    pub structure_id: u64,
    pub explorer_id: u64,
    pub site_id: u64,
    pub category: u8,
    pub reward: Option<crate::resources::ResourceAmount>,
}

// Camps pay labor, herds wheat, and rifts Essence.
pub fn site_reward(
    category: u8, site: ExpeditionSite, depth: u8, band: bool, rules: DepthRules,
) -> Option<crate::resources::ResourceAmount> {
    if band {
        return None;
    }
    use crate::resources::{ESSENCE, LABOR, ResourceAmount, WHEAT};
    let reward = if category == crate::taxonomy::CAMP_CATEGORY {
        Some(
            ResourceAmount {
                resource_type: LABOR, amount: site.initial_guard_count * rules.camp_labor_bps.into() / 10000,
            },
        )
    } else if category == crate::taxonomy::BEASTS_CATEGORY {
        Some(ResourceAmount { resource_type: WHEAT, amount: site.initial_guard_count * 4 })
    } else if category == crate::taxonomy::RIFT_CATEGORY {
        Some(
            ResourceAmount {
                resource_type: ESSENCE, amount: site.initial_guard_count * rules.rift_essence_bps.into() / 10000,
            },
        )
    } else {
        None
    };
    reward.map(|reward| ResourceAmount { amount: depth_reward(reward.amount, depth), ..reward })
}


pub fn is_supply_post(site: ExpeditionSite, home: u64, today: u64, spacing: u32) -> bool {
    !site.alt
        && site.category == crate::taxonomy::CAMP_CATEGORY
        && (site.row / spacing) % 4 < 3
        && Into::<u32, u64>::into(site.row / spacing / 4) == today
        && site.clear.map(|receipt| receipt.home_id == home).unwrap_or(false)
}

pub fn depth_reward(amount: u128, depth: u8) -> u128 {
    amount * (2 + depth.into()) / 2
}

pub fn validate_game(game: crate::game::GameRegistry) {
    let tick = crate::clock::armies_tick_seconds(game);
    let duration = game.end_at - game.start_main_at;
    assert!(game.start_main_at % tick == 0, "season does not start on a tick");
    assert!(duration > 0 && duration % tick == 0, "season does not end on a tick");
    assert_season_fits_map(game, duration);
}

#[cfg(feature: "blitz")]
fn assert_season_fits_map(game: crate::game::GameRegistry, duration: u64) {}

#[cfg(not(feature: "blitz"))]
fn assert_season_fits_map(game: crate::game::GameRegistry, duration: u64) {
    let spacing: u128 = crate::logic::settlement::spacing().into();
    // Before the seed is drawn, bound the map using the shortest possible day.
    let season_days: u128 = (duration / (2 * Into::<u32, u64>::into(crate::clock::day_unit_seconds(game)))).into() + 3;
    assert!(season_days * 4 * spacing < 0x7fffffff, "expedition season exceeds map");
}

/// A realm's site on a day's map: its region's centre, one region per realm and day, four bands deep.
pub fn site(spacing: u32, region_id: u32, day: u64, depth: u8) -> Coord {
    assert!(region_id > 0, "invalid expedition region");
    assert!(depth < 4, "invalid expedition depth");
    let width: u64 = spacing.into();
    Coord {
        alt: false,
        x: ((Into::<u32, u64>::into(region_id) - 1) * width + width / 2).try_into().expect('expedition map exhausted'),
        y: ((day * 4 + Into::<u8, u64>::into(depth)) * width + width / 2).try_into().expect('expedition map exhausted'),
    }
}

/// The day a map coordinate belongs to: its band of four regions.
pub fn region_day(coord: Coord, spacing: u32) -> u64 {
    (coord.y / spacing / 4).into()
}

pub fn layer(coord: Coord, spacing: u32) -> u8 {
    (coord.y / spacing % 4).try_into().unwrap()
}

pub fn hollow(spacing: u32, aspect: u8, day: u64) -> Coord {
    site(spacing, aspect.into(), day, 2)
}

// A realm's home ring: its region's surface site and the six tiles around it. It counts as explored from the day's
// first second, by rule and for every realm, so no transaction opens a day; storage catches up when a command first
// uses the ring, atomically materializing all seven tiles. Every surface region is one realm's day, so the ring follows
// from the coordinate alone.
pub fn is_home_ring(coord: Coord, spacing: u32) -> bool {
    if coord.alt || layer(coord, spacing) != 0 {
        return false;
    }
    crate::geometry::distance(coord, region_center(coord, spacing)) <= 1
}

pub fn region_center(coord: Coord, spacing: u32) -> Coord {
    Coord { alt: false, x: coord.x / spacing * spacing + spacing / 2, y: coord.y / spacing * spacing + spacing / 2 }
}

pub const RING_COUNT: u32 = 3;
pub const DARK: u8 = 4;

pub fn ring(coord: Coord, spacing: u32, width: u32) -> u8 {
    let distance = crate::geometry::distance(coord, region_center(coord, spacing));
    if distance == 0 {
        return 0;
    }
    let outward: u8 = ((distance - 1) / width.into() + 1).try_into().unwrap_or(DARK);
    if outward > RING_COUNT.try_into().unwrap() {
        return DARK;
    }
    if layer(coord, spacing) == 0 {
        outward
    } else {
        DARK - outward
    }
}

pub fn is_dark(coord: Coord, spacing: u32, width: u32) -> bool {
    !coord.alt && layer(coord, spacing) < 3 && ring(coord, spacing, width) == DARK
}

pub fn landing_corner(spire: Coord, below: Coord, spacing: u32, width: u32) -> Coord {
    let reach = RING_COUNT * width;
    let above = region_center(spire, spacing);
    let mut side = 0_u8;
    let mut nearest = crate::geometry::distance(spire, crate::geometry::neighbor_at_distance(above, 0, reach));
    for direction in 1_u8..6 {
        let distance = crate::geometry::distance(spire, crate::geometry::neighbor_at_distance(above, direction, reach));
        if distance < nearest {
            side = direction;
            nearest = distance;
        }
    }
    crate::geometry::neighbor_at_distance(region_center(below, spacing), side, reach)
}

pub fn assert_same_region(origin: Coord, destination: Coord, spacing: u32) {
    assert!(inside_region(origin, destination, spacing), "outside expedition region");
}

pub fn inside_region(origin: Coord, destination: Coord, spacing: u32) -> bool {
    !destination.alt && origin.x / spacing == destination.x / spacing && origin.y / spacing == destination.y / spacing
}

// Each day's map draws its own terrain: the climate seeds move by the day, counted in units from absolute time so
// two seasons' days differ too.
pub fn climate(
    config: BiomeClimateConfig, coord: Coord, start: u64, unit_seconds: u32, spacing: u32,
) -> BiomeClimateConfig {
    let shift = (start / unit_seconds.into() + region_day(coord, spacing)) % 0x100000000;
    BiomeClimateConfig {
        elevation_seed: ((Into::<u32, u64>::into(config.elevation_seed) + shift) % 0x100000000).try_into().unwrap(),
        moisture_seed: ((Into::<u32, u64>::into(config.moisture_seed) + shift) % 0x100000000).try_into().unwrap(),
        ..config,
    }
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct DepthRules {
    pub reveal_percent: u16,
    pub reveal_cap: u32,
    pub camp_labor_bps: u16,
    pub rift_essence_bps: u16,
    pub site_guard_lower: u16,
    pub site_guard_upper: u16,
    pub rift_guard_lower: u16,
    pub rift_guard_upper: u16,
    pub reveal_site_neighbors: bool,
    // Each chest tier's odds, in basis points, for a ruin found at this depth.
    pub chest: crate::relics::ChestTiers,
    pub guard_step: u32,
    pub beast_weak_lower: u16,
    pub beast_weak_upper: u16,
    pub beast_strong_lower: u16,
    pub beast_strong_upper: u16,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct RingGuard {
    pub troops: u32,
    pub spread_percent: u8,
    pub growth_percent: u8,
}

pub fn guard_count(guard: RingGuard, opened: u32, seed: u256) -> u128 {
    let base: u128 = guard.troops.into() * (100 + Into::<u8, u128>::into(guard.growth_percent) * opened.into()) / 100;
    let spread: u128 = base * guard.spread_percent.into() / 100;
    base - spread + crate::random::range(seed, 1, 2 * spread + 1)
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ExpeditionDark {
    pub opened: u32,
}

#[starknet::interface]
pub trait IExpeditionRules<T> {
    #[cfg(feature: "test_support")]
    fn depth_rules(self: @T, game_id: u32, depth: u8) -> DepthRules;
    #[cfg(feature: "test_support")]
    fn ring_guard(self: @T, game_id: u32, layer: u8, ring: u8) -> RingGuard;
    #[cfg(feature: "test_support")]
    fn expedition_dark(self: @T, key: crate::map::TileKey) -> ExpeditionDark;
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct FrontierDiscoveryRules {
    pub herd_bps: u16,
    pub band_bps: u16,
    pub camp_bps: u16,
    pub rift_bps: u16,
    pub ruin_bps: u16,
    pub shrine_bps: u16,
    pub well_bps: u16,
    pub empty_reveal_limit: u8,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ExpeditionDiscoveryKey {
    pub game_id: u32,
    pub structure_id: u64,
    // The season day index (crate::days), under the field's historical name.
    pub epoch: u64,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ExpeditionDiscovery {
    // Aggregate daily history; per-depth eligibility comes from the clear receipts.
    pub ruin_cleared: bool,
}
#[starknet::interface]
pub trait IFrontierDiscovery<T> {
    fn expedition_discovery(self: @T, key: ExpeditionDiscoveryKey) -> Option<ExpeditionDiscovery>;
}

#[starknet::interface]
pub trait ISiteRewards<T> {
    fn pay_expedition_site(
        ref self: T,
        key: crate::resources::ResourceKey,
        explorer: crate::troops::ExplorerKey,
        home_id: u64,
        clean: bool,
        context: crate::commands::ActionContext,
    );
}
