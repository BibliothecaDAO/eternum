use core::dict::{Felt252Dict, Felt252DictTrait};
use crate::expeditions::DARK;
use crate::troops::Coord;

fn spacing() -> u32 {
    crate::logic::settlement::spacing()
}

fn out_from(center: Coord, direction: u8, distance: u32) -> Coord {
    crate::geometry::neighbor_at_distance(center, direction, distance)
}

fn region(coord: Coord) -> felt252 {
    Into::<u32, felt252>::into(coord.x / spacing()) * 0x100000000 + Into::<u32, felt252>::into(coord.y / spacing())
}

#[test]
fn rings_count_out_on_the_surface_and_in_below_and_the_dark_is_every_tile_past_fifteen() {
    let surface = array![(0_u32, 1_u8), (1, 1), (5, 1), (6, 2), (10, 2), (11, 3), (15, 3), (16, DARK), (24_000, DARK)];
    let below = array![(0_u32, 3_u8), (1, 3), (5, 3), (6, 2), (10, 2), (11, 1), (15, 1), (16, DARK), (24_000, DARK)];
    for layer in 0_u8..3 {
        let center = crate::expeditions::site(spacing(), 9, 4, layer);
        let rows = if layer == 0 {
            surface.span()
        } else {
            below.span()
        };
        for (distance, ring) in rows {
            for direction in 0_u8..6 {
                let tile = out_from(center, direction, *distance);
                assert_eq!(crate::logic::expeditions::ring_at(tile), *ring);
                assert_eq!(crate::logic::expedition_rules::is_dark(tile), *ring == DARK);
            }
        }
    }
}

#[test]
fn the_deep_has_no_ring_of_dark() {
    let heart = crate::deep::center(spacing());
    assert!(!crate::logic::expedition_rules::is_dark(out_from(heart, 0, 16)));
    assert!(!crate::logic::expedition_rules::is_dark(out_from(heart, 3, 20)));
}

#[test]
fn each_aspect_has_one_hollow_a_day_on_no_realms_map() {
    let mut regions: Felt252Dict<u8> = Default::default();
    for day in 0_u64..3 {
        for realm in array![1_u32, 2, 3, 4, 7_999] {
            for layer in 0_u8..2 {
                let key = region(crate::expeditions::site(spacing(), realm, day, layer));
                assert_eq!(regions.get(key), 0);
                regions.insert(key, 1);
            }
        }
        for aspect in 1_u8..5 {
            let hollow = crate::expeditions::hollow(spacing(), aspect, day);
            assert_eq!(crate::logic::expeditions::depth_at(1, hollow), 2);
            assert_eq!(crate::expeditions::region_day(hollow, spacing()), day);
            assert_eq!(regions.get(region(hollow)), 0);
            regions.insert(region(hollow), 1);
        }
    }
}

#[test]
fn a_landing_corner_is_on_the_outer_ring_below_on_the_side_of_the_spire_above() {
    let surface = crate::expeditions::site(spacing(), 12, 2, 0);
    let veil = crate::expeditions::site(spacing(), 12, 2, 1);
    let hollow = crate::expeditions::hollow(spacing(), 3, 2);
    for direction in 0_u8..6 {
        for distance in array![11_u32, 13, 15] {
            let spire = crate::geometry::neighbor(out_from(surface, direction, distance), (direction + 2) % 6);
            assert_eq!(crate::logic::expeditions::ring_at(spire), 3);
            let corner = crate::logic::expeditions::landing_corner(spire, veil);
            assert_eq!(corner, out_from(veil, direction, 15));
            assert_eq!(crate::logic::expeditions::ring_at(corner), 1);
            assert_eq!(crate::logic::expeditions::landing_corner(corner, hollow), out_from(hollow, direction, 15));
        }
    }
}

const ESSENCE_ABOVE_A_SEASONS_EARNINGS: u128 = 100000000;

fn stamina_level_bought_with(essence: u128) -> u16 {
    let row = crate::logic::research::row(crate::research::STAMINA_RESEARCH);
    let increase = crate::balance::rules::BUILDING_CONFIG.base_cost_percent_increase;
    let mut left = essence * crate::rules::RESOURCE_PRECISION;
    let mut level = 0;
    loop {
        let price = crate::logic::research::essence_price(row, level + 1, increase);
        if price > left {
            break level;
        }
        left -= price;
        level += 1;
    }
}

#[test]
fn no_army_reaches_the_border_of_its_map_in_one_day_on_more_essence_than_a_realm_earns_in_a_season() {
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let tiers = crate::balance::troops::STAMINA_TIERS;
    let cap: u128 = crate::rules::ATTRIBUTE_CAP.into();
    let bar: u128 = core::cmp::max(
        core::cmp::max(stamina.stamina_knight_max, stamina.stamina_paladin_max), stamina.stamina_archer_max,
    )
        .into()
        + core::cmp::max(tiers.t2_max_bonus, tiers.t3_max_bonus).into()
        + crate::rules::research_stamina(stamina_level_bought_with(ESSENCE_ABOVE_A_SEASONS_EARNINGS)).into()
        + crate::oaths::TITANS_STAMINA.into();
    let day_seconds: u128 = crate::days::UNITS_PER_BAG.into() * crate::balance::rules::SWITCHES.day_unit_seconds.into();
    let ticks = day_seconds / crate::balance::rules::TICK_CONFIG.armies_tick_in_seconds.into();
    let regen_percent = Into::<u16, u128>::into(crate::balance::race::RACE_RULES.second_wind_percent)
        * (100 + Into::<u32, u128>::into(crate::rules::STAMINA_REGEN_RELIC_STEP_PERCENT) * cap)
        / 100;
    let regained = ticks * Into::<u16, u128>::into(stamina.stamina_gain_per_tick) * regen_percent / 100
        + Into::<u16, u128>::into(crate::oaths::ENLIGHTENMENT_REGEN_STAMINA) * day_seconds / 3600;
    let reach: u128 = (crate::expeditions::RING_COUNT * crate::logic::expedition_rules::ring_width()).into();
    let ring_tiles = 3 * reach * (reach + 1);
    let well = core::cmp::max(crate::rules::WELL_REFILL_PERCENT, crate::oaths::REFLECTION_WELL_PERCENT);
    let wells = ring_tiles * bar * well.into() / 100;
    let scout_step = Into::<u8, u128>::into(crate::rules::SCOUT_EXPLORE_STAMINA)
        * (100 - crate::oaths::FOX_REVEAL_DISCOUNT_PERCENT.into())
        / 100;
    let step = core::cmp::min(scout_step, (stamina.stamina_travel_stamina_cost - stamina.stamina_bonus_value).into());
    let bought = Into::<u8, u128>::into(crate::fragments::STAMINA_REFILL_DAILY_LIMIT) * bar;
    let tiles = (bar + regained + wells + bought) / step;
    assert!(reach + tiles < (spacing() / 2).into(), "an army can reach the border of its map in one day");
}
