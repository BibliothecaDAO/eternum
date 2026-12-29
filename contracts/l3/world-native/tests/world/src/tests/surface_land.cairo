use snforge_std::fs::{FileTrait, read_txt};
use crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
use crate::balance::surface_land::SURFACE;
use crate::expeditions::{DEEP, SURFACE as SURFACE_LAYER, VEIL, region_center, site};
use crate::logic::expedition_rules::surface_land::{Seeds, covers, kind_on, land};
use crate::troops::Coord;

fn next(ref values: Span<felt252>) -> u32 {
    (*values.pop_front().unwrap()).try_into().unwrap()
}

#[test]
fn the_surface_land_is_the_one_the_client_draws() {
    let mut values = read_txt(@FileTrait::new("../fixtures/surface-land.txt")).span();
    let (days, places) = (next(ref values), next(ref values));
    for _ in 0..days {
        let day = next(ref values);
        assert_eq!(kind_on(day.into()), next(ref values));
        for _ in 0..places {
            let coord = Coord { alt: false, x: next(ref values), y: next(ref values) };
            let centre = region_center(coord, SETTLEMENT_SPACING_STEPS);
            let expected: u8 = next(ref values).try_into().unwrap();
            assert_eq!(land(coord, centre, day.into(), Seeds { height: day, rain: day }), expected);
        }
    }
    assert!(values.is_empty());
}

#[test]
fn the_kind_of_day_starts_with_its_first_day_and_on_the_surface_alone() {
    let at = |layer| site(SETTLEMENT_SPACING_STEPS, 1, 3, layer);
    assert!(covers(at(SURFACE_LAYER), SURFACE.first_day, SETTLEMENT_SPACING_STEPS));
    assert!(!covers(at(SURFACE_LAYER), SURFACE.first_day - 1, SETTLEMENT_SPACING_STEPS));
    for layer in VEIL..=DEEP {
        assert!(!covers(at(layer), SURFACE.first_day, SETTLEMENT_SPACING_STEPS));
    }
}

#[test]
fn a_surface_tile_costs_no_more_than_the_land_it_replaces() {
    let centre = site(SETTLEMENT_SPACING_STEPS, 1, 3, SURFACE_LAYER);
    let first_day: u32 = SURFACE.first_day.try_into().unwrap();
    let climate = crate::rules::BiomeClimateConfig {
        elevation_scale_bps: 10000,
        moisture_scale_bps: 10000,
        elevation_bias_bps: 10000,
        moisture_bias_bps: 10000,
        elevation_seed: first_day,
        moisture_seed: first_day,
    };
    let (mut old, mut new, mut new_worst) = (0_u128, 0_u128, 0_u128);
    for step in 0_u32..60 {
        let coord = Coord { alt: false, x: centre.x + step % 13, y: centre.y + step % 15 };
        let day: u32 = first_day + step;
        let before = core::testing::get_available_gas();
        core::gas::withdraw_gas().unwrap();
        crate::biome::get_biome_with_climate(false, coord.x.into(), coord.y.into(), climate);
        let between = core::testing::get_available_gas();
        core::gas::withdraw_gas().unwrap();
        land(coord, centre, day.into(), Seeds { height: day, rain: day });
        let after = core::testing::get_available_gas();
        old += before - between;
        new += between - after;
        new_worst = core::cmp::max(new_worst, between - after);
    }
    println!("land of a tile, gas: replaced {}, by kind of day {}, dearest {}", old / 60, new / 60, new_worst);
    assert!(new <= old, "the land by kind of day costs more than the land it replaces");
}
