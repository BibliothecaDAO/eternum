pub use world_test_support::tests::frontier_discovery::*;


#[test]
fn frontier_draws_the_ruled_odds_over_100k_reveals() {
    let preset = crate::logic::expedition_rules::ring_rules(0, 3).discovery;
    let mut counts: Felt252Dict<u32> = Default::default();
    for sample in 0_u64..100000 {
        let seed = 0x46524f4e54494552 + Into::<u64, u256>::into(sample);
        let key = bucket(frontier(preset, 100, 0, seed));
        let count = counts.get(key);
        counts.insert(key, count + 1);
    }
    // 100,000 reveals hold each rate within 0.2 percentage points.
    for (index, bps) in array![
        (0_u8, preset.herd_bps), (6, preset.band_bps), (1, preset.camp_bps), (2, preset.rift_bps),
        (4, preset.shrine_bps), (5, preset.well_bps),
    ] {
        let expected: u32 = Into::<u16, u32>::into(bps) * 10;
        let value = counts.get(index.into());
        println!("kind {} of 100000: {}", index, value);
        assert!(within(value, expected, 200), "discovery odds drift");
    }
}


#[test]
fn the_floor_draws_only_kinds_still_allowed() {
    let unlocked = crate::logic::expedition_rules::ring_rules(0, 3).discovery;
    let locked = crate::logic::discovery::lore_rules(0, 3, 0);
    let mut empty = 0_u8;
    for sample in 0_u64..20000 {
        let session = frontier(locked, 100, empty, 0x464c4f4f52 + Into::<u64, u256>::into(sample));
        if empty == 7 {
            assert!(
                session == Discovery::Camp
                    || session == Discovery::Rift
                    || session == Discovery::Beasts
                    || session == Discovery::BeastBand,
                "floor drew a kind that is not allowed",
            );
        }
        empty = if session == Discovery::None {
            empty + 1
        } else {
            0
        };
        let floored = frontier(unlocked, 100, 7, 0x464c4f4f52 + Into::<u64, u256>::into(sample));
        assert!(floored != Discovery::None);
    }
}

#[test]
fn shrine_and_well_appear_only_once_researched() {
    let unlocked = crate::logic::expedition_rules::ring_rules(0, 3).discovery;
    let locked = crate::logic::discovery::lore_rules(0, 3, 0);
    for sample in 0_u64..20000 {
        let without = frontier(locked, 100, 0, 0x5349544553 + Into::<u64, u256>::into(sample));
        assert!(without != Discovery::Shrine && without != Discovery::Well);
        let draw = frontier(unlocked, 100, 0, 0x5349544553 + Into::<u64, u256>::into(sample));
        if draw != Discovery::Shrine && draw != Discovery::Well {
            assert_eq!(draw, without);
        }
    }
}


#[test]
fn locked_discoveries_stay_unavailable_even_at_the_floor() {
    let preset = crate::logic::expedition_rules::ring_rules(0, 3).discovery;
    for sample in 0_u64..1000 {
        let seed = sample.into();
        for empty in array![0_u8, 7] {
            let shrine_only = FrontierDiscoveryRules { well_bps: 0, ..preset };
            let well_only = FrontierDiscoveryRules { shrine_bps: 0, ..preset };
            assert!(frontier(shrine_only, 100, empty, seed) != Discovery::Well);
            assert!(frontier(well_only, 100, empty, seed) != Discovery::Shrine);
            let draw = frontier(crate::logic::discovery::lore_rules(0, 3, 0), 100, empty, seed);
            assert!(draw != Discovery::Shrine && draw != Discovery::Well);
        }
    }
}

#[test]
fn clear_mist_doubles_every_find_weight_and_preserves_the_empty_floor() {
    let rules = FrontierDiscoveryRules {
        herd_bps: 500,
        band_bps: 500,
        camp_bps: 1000,
        rift_bps: 1000,
        ruin_bps: 0,
        shrine_bps: 500,
        well_bps: 500,
        empty_reveal_limit: 7,
    };
    let outcomes = array![
        Discovery::Beasts, Discovery::BeastBand, Discovery::Camp, Discovery::Rift, Discovery::Shrine, Discovery::Well,
    ];
    // Cover the boundaries of every interval in the categorical draw.
    for target in array![0_u128, 999, 1000, 1999, 2000, 3999, 4000, 5999, 6000, 6999, 7000, 7999] {
        let mut sample = 0_u64;
        loop {
            assert!(sample < 200000, "missing draw boundary");
            let seed = sample.into();
            if crate::random::range(seed, 29, 10000) == target {
                let boosted = frontier(rules, 200, 0, seed);
                let index = if target < 2000 {
                    target / 1000
                } else if target < 6000 {
                    2 + (target - 2000) / 2000
                } else {
                    4 + (target - 6000) / 1000
                };
                assert_eq!(boosted, *outcomes.at(index.try_into().unwrap()));
                assert!(frontier(rules, 200, 7, seed) != Discovery::None);
                if target >= 4000 {
                    assert_eq!(frontier(rules, 100, 0, seed), Discovery::None);
                }
                break;
            }
            sample += 1;
        }
    }
}

#[test]
fn each_rings_draw_gives_its_rows_odds_and_no_other_kind_at_every_lore_tier() {
    for layer in 0_u8..3 {
        for ring in 1_u8..5 {
            let row = crate::logic::expedition_rules::ring_rules(layer, ring).discovery;
            assert_eq!(row.ruin_bps, 0);
            for lore in 0_u16..4 {
                assert_draw(crate::logic::discovery::lore_rules(layer, ring, lore), row, lore);
            }
        }
    }
}

fn assert_draw(rules: FrontierDiscoveryRules, row: FrontierDiscoveryRules, lore: u16) {
    let kinds = crate::logic::discovery::frontier_weights(rules);
    let expected = array![
        (Discovery::Beasts, row.herd_bps), (Discovery::BeastBand, row.band_bps), (Discovery::Camp, row.camp_bps),
        (Discovery::Rift, row.rift_bps),
        (Discovery::Shrine, if lore >= crate::research::LORE_SHRINES.into() {
            row.shrine_bps
        } else {
            0
        }),
        (Discovery::Well, if lore >= crate::research::LORE_WELLS.into() {
            row.well_bps
        } else {
            0
        }),
    ];
    for percent in array![100_u16, 200] {
        let mut offset = 0_u128;
        for (kind, bps) in expected.span() {
            let weight = Into::<u16, u128>::into(*bps) * percent.into() / 100;
            if weight != 0 {
                assert_eq!(crate::logic::discovery::frontier_at_roll(kinds.span(), percent, offset), *kind);
                assert_eq!(
                    crate::logic::discovery::frontier_at_roll(kinds.span(), percent, offset + weight - 1), *kind,
                );
                offset += weight;
            }
        }
        assert!(offset != 0 && offset < 10000);
        assert_eq!(crate::logic::discovery::frontier_at_roll(kinds.span(), percent, offset), Discovery::None);
        for sample in 0_u64..50 {
            let sure = frontier(rules, percent, row.empty_reveal_limit, sample.into());
            let mut weight = 0_u16;
            for (kind, bps) in expected.span() {
                if *kind == sure {
                    weight = *bps;
                }
            }
            assert!(weight != 0, "a sure find drew nothing or a kind its ring does not hold");
        }
    }
}
