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
    for (layer, base, growth) in array![(0_u8, 8_000_u128, 5_u128), (1, 16_000, 10), (2, 16_000, 10)] {
        let dark = ring_tile(layer, crate::expeditions::DARK, 0);
        let elsewhere = crate::geometry::neighbor_at_distance(dark, 3, 40);
        assert!(crate::logic::expedition_rules::is_dark(elsewhere));
        for opened in 0_u32..4 {
            assert_eq!(crate::logic::expeditions::dark(crate::logic::expeditions::dark_key(1, dark)).opened, opened);
            let grown = base * (100 + growth * opened.into()) / 100;
            assert_guards_within(rules, dark, camp, false, TroopType::Knight, grown * 9 / 10, grown * 11 / 10);
            crate::logic::expeditions::open_dark(crate::logic::expeditions::dark_key(1, elsewhere));
        }
        let tomorrow = ring_tile(layer, crate::expeditions::DARK, 1);
        assert_eq!(crate::logic::expeditions::dark(crate::logic::expeditions::dark_key(1, tomorrow)).opened, 0);
        assert_guards_within(rules, tomorrow, camp, false, TroopType::Knight, base * 9 / 10, base * 11 / 10);
    }
}

#[test]
fn ruin_guards_follow_their_relics_place_on_the_layer_doubled_each_layer_down() {
    let rules = release_rules();
    for (depth, rank, base) in array![
        (0_u8, 1_u8, 1000_u128), (0, 2, 1500), (0, 3, 2500), (1, 2, 2000), (1, 3, 3000), (1, 4, 5000), (2, 3, 4000),
        (2, 4, 6000), (2, 5, 10000),
    ] {
        let lower = base - base / 10;
        let upper = base + base / 10;
        let mut saw_lower = false;
        let mut saw_upper = false;
        for seed in 0_u32..1000 {
            let guard = crate::troops::ruin_guard(
                crate::army_relics::ArmyRelic { kind: crate::army_relics::RelicKind::Blade, rank },
                depth,
                seed.into(),
                rules,
                360,
            );
            let count = guard.count / RESOURCE_PRECISION;
            assert!(count >= lower && count <= upper);
            assert_eq!((count - lower) % 50, 0);
            assert_eq!(guard.category, TroopType::Knight);
            assert_eq!(guard.tier, TroopTier::T1);
            saw_lower = saw_lower || count == lower;
            saw_upper = saw_upper || count == upper;
        }
        assert!(saw_lower && saw_upper);
    }
}

#[test]
#[should_panic(expected: "relic outside its layer")]
fn a_ruin_refuses_a_relic_below_its_layer() {
    crate::army_relics::ruin_strength(1, 1);
}

#[test]
#[should_panic(expected: "relic outside its layer")]
fn a_ruin_refuses_a_relic_above_its_layer() {
    crate::army_relics::ruin_strength(4, 0);
}

fn release_rules() -> crate::rules::SliceRules {
    crate::game::IGameDispatcherTrait::rules(
        crate::game::IGameDispatcher { contract_address: super::setup(true).games }, 1,
    )
}
