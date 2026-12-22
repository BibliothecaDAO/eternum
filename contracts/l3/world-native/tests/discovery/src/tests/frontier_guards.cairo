pub use world_test_support::tests::frontier_guards::*;


fn ring_tile(layer: u8, ring: u8, day: u64) -> crate::troops::Coord {
    let center = crate::expeditions::site(crate::logic::settlement::spacing(), 7, day, layer);
    let outward: u8 = if ring == crate::expeditions::DARK {
        4
    } else if layer == 0 {
        ring
    } else {
        4 - ring
    };
    crate::geometry::neighbor_at_distance(center, 0, 5 * outward.into() - 1)
}

fn assert_guards_within(
    rules: crate::rules::SliceRules,
    coord: crate::troops::Coord,
    category: u8,
    band: bool,
    troop: TroopType,
    lower: u128,
    upper: u128,
) {
    let mut least = upper;
    let mut most = lower;
    for seed in 0_u32..100 {
        let guard = crate::logic::expeditions::site_guard(1, coord, category, band, seed.into(), rules, 360);
        let count = guard.count / RESOURCE_PRECISION;
        assert_eq!(guard.count % RESOURCE_PRECISION, 0);
        assert!(count >= lower && count <= upper, "guard outside its ring's troops");
        assert_eq!(guard.category, troop);
        assert_eq!(guard.tier, TroopTier::T1);
        least = core::cmp::min(least, count);
        most = core::cmp::max(most, count);
    }
    assert!(most - least > (upper - lower) / 2, "guard size does not spread");
}

#[test]
fn every_found_guard_holds_its_rings_troops_ten_percent_more_or_less_two_times_below_the_surface() {
    let rules = release_rules();
    let surface = array![(900_u128, 1_100_u128), (1_800, 2_200), (3_600, 4_400), (7_200, 8_800)];
    for layer in 0_u8..3 {
        let times: u128 = if layer == 0 {
            1
        } else {
            2
        };
        for ring in 1_u8..5 {
            let coord = ring_tile(layer, ring, 0);
            assert_eq!(crate::logic::expeditions::ring_at(coord), ring);
            let (lower, upper) = *surface.at((ring - 1).into());
            if layer == crate::expeditions::VEIL {
                let boss = crate::veil_boss::troop_of(crate::logic::veil_boss::kind_at(1, coord));
                assert_guards_within(rules, coord, BEASTS_CATEGORY, false, boss, lower * times, upper * times);
                continue;
            }
            if layer == crate::expeditions::HOLLOW {
                continue;
            }
            for (category, band, troop) in array![
                (crate::taxonomy::CAMP_CATEGORY, false, TroopType::Knight), (RIFT_CATEGORY, false, TroopType::Archer),
                (BEASTS_CATEGORY, false, TroopType::Knight), (BEASTS_CATEGORY, true, TroopType::Archer),
            ] {
                assert_guards_within(rules, coord, category, band, troop, lower * times, upper * times);
            }
        }
    }
}

#[test]
fn the_dark_guard_grows_with_each_tile_opened_on_its_map_and_the_next_day_starts_again() {
    let rules = release_rules();
    let camp = crate::taxonomy::CAMP_CATEGORY;
    for (layer, base, growth) in array![(0_u8, 8_000_u128, 5_u128), (1, 16_000, 10)] {
        let dark = ring_tile(layer, crate::expeditions::DARK, 0);
        let elsewhere = crate::geometry::neighbor_at_distance(dark, 3, 40);
        assert!(crate::logic::expedition_rules::is_dark(elsewhere));
        for opened in 0_u32..4 {
            assert_eq!(crate::logic::expeditions::dark(crate::logic::expeditions::dark_key(1, dark)).opened, opened);
            let grown = base * (100 + growth * opened.into()) / 100;
            assert_guards_within(rules, dark, camp, false, camp_side(layer, dark), grown * 9 / 10, grown * 11 / 10);
            crate::logic::expeditions::open_dark(crate::logic::expeditions::dark_key(1, elsewhere));
        }
        let tomorrow = ring_tile(layer, crate::expeditions::DARK, 1);
        assert_eq!(crate::logic::expeditions::dark(crate::logic::expeditions::dark_key(1, tomorrow)).opened, 0);
        let side = camp_side(layer, tomorrow);
        assert_guards_within(rules, tomorrow, camp, false, side, base * 9 / 10, base * 11 / 10);
    }
}

fn camp_side(layer: u8, coord: crate::troops::Coord) -> TroopType {
    if layer == crate::expeditions::VEIL {
        crate::veil_boss::troop_of(crate::logic::veil_boss::kind_at(1, coord))
    } else {
        TroopType::Knight
    }
}

fn release_rules() -> crate::rules::SliceRules {
    crate::game::IGameDispatcherTrait::rules(
        crate::game::IGameDispatcher { contract_address: super::setup(true).games }, 1,
    )
}

#[test]
fn every_beast_of_the_veil_is_of_the_days_boss_side_and_other_layers_keep_their_own() {
    let rules = release_rules();
    let mut melee = 0_u32;
    for day in 0_u64..6 {
        let boss = crate::veil_boss::troop_of(crate::veil_boss::kind_of_day(0, 7, day));
        if boss == TroopType::Knight {
            melee += 1;
        }
        for ring in 1_u8..5 {
            let coord = ring_tile(1, ring, day);
            let beast = crate::logic::expeditions::site_guard(1, coord, BEASTS_CATEGORY, false, 9, rules, 360);
            assert_eq!(beast.category, boss);
        }
        let surface = crate::logic::expeditions::site_guard(
            1, ring_tile(0, 2, day), BEASTS_CATEGORY, false, 9, rules, 360,
        );
        assert_eq!(surface.category, TroopType::Knight);
    }
    assert_eq!(melee, 3);
}

#[test]
fn the_hollow_holds_scouts_then_knights_then_archers_and_its_dark_holds_all_three() {
    let rules = release_rules();
    for (ring, troop, troops) in array![
        (1_u8, TroopType::Paladin, 2_000_u128), (2, TroopType::Knight, 4_000), (3, TroopType::Archer, 8_000),
    ] {
        let coord = ring_tile(crate::expeditions::HOLLOW, ring, 0);
        assert_guards_within(rules, coord, BEASTS_CATEGORY, false, troop, troops * 9 / 10, troops * 11 / 10);
    }
    let dark = ring_tile(crate::expeditions::HOLLOW, crate::expeditions::DARK, 0);
    let (mut scouts, mut knights, mut archers) = (0_u32, 0_u32, 0_u32);
    for seed in 0_u32..300 {
        let guard = crate::logic::expeditions::site_guard(1, dark, BEASTS_CATEGORY, false, seed.into(), rules, 360);
        let count = guard.count / RESOURCE_PRECISION;
        assert!(count >= 14_400 && count <= 17_600);
        match guard.category {
            TroopType::Paladin => scouts += 1,
            TroopType::Knight => knights += 1,
            TroopType::Archer => archers += 1,
        }
    }
    println!("300 stragglers of the Dark: {} Scouts, {} Knights, {} Archers", scouts, knights, archers);
    for kind in array![scouts, knights, archers] {
        assert!(kind >= 75 && kind <= 125, "the three kinds are not alike in the Dark");
    }
}
