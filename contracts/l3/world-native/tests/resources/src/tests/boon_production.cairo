use crate::boons::RateWindow;
use crate::resources::{Production, ProductionPacking, SettledResource, UNLIMITED_OUTPUT, Weight, settle_windows};

fn producer() -> SettledResource {
    SettledResource {
        balance: 0,
        production: Production {
            building_count: 1,
            production_rate: 7,
            output_amount_left: UNLIMITED_OUTPUT,
            last_settled_at: 100,
            remainder: 0,
        },
        weight: Weight { capacity: UNLIMITED_OUTPUT, weight: 0 },
        limit: None,
    }
}

#[test]
fn production_keeps_every_packed_value_and_reads_those_stored_before_the_fraction() {
    let original = Production {
        building_count: 255,
        production_rate: 0xffffffffffffffff,
        output_amount_left: UNLIMITED_OUTPUT,
        last_settled_at: 0xffffffff,
        remainder: 99,
    };
    assert_eq!(ProductionPacking::unpack(ProductionPacking::pack(original)), original);
    let legacy = Production { remainder: 0, ..original };
    let packed = u256 {
        low: legacy.output_amount_left,
        high: Into::<u64, u128>::into(legacy.production_rate)
            + Into::<u32, u128>::into(legacy.last_settled_at) * 0x10000000000000000
            + Into::<u8, u128>::into(legacy.building_count) * 0x1000000000000000000000000,
    };
    assert_eq!(ProductionPacking::unpack(packed.try_into().unwrap()), legacy);
}

fn windows_until(windows: Span<RateWindow>, now: u32) -> Span<RateWindow> {
    let mut reached = array![];
    for window in windows {
        if *window.start < now {
            reached.append(RateWindow { end: core::cmp::min(*window.end, now), ..*window });
        }
    }
    reached.span()
}

#[test]
fn production_settled_every_second_or_once_makes_the_same_across_a_windows_edges() {
    let windows = array![RateWindow { rate: 9, start: 103, end: 110 }, RateWindow { rate: 5, start: 110, end: 112 }]
        .span();
    let mut whole = producer();
    settle_windows(crate::resources::LABOR, ref whole, 0, 113, windows);
    assert_eq!(whole.balance, 3 * 7 + 7 * 9 + 2 * 5 + 7);
    assert_eq!(whole.production.production_rate, 7);
    let mut pieces = producer();
    for now in 101_u32..114 {
        settle_windows(crate::resources::LABOR, ref pieces, 0, now, windows_until(windows, now));
    }
    assert_eq!(pieces.balance, whole.balance);
    assert_eq!(pieces.production, whole.production);
    assert_eq!(pieces.weight, whole.weight);
}

#[test]
fn exhausted_output_and_full_stores_stop_production_inside_a_window() {
    let window = array![RateWindow { rate: 9, start: 100, end: 101 }].span();
    for case in 0_u8..3 {
        let mut resource = producer();
        if case == 0 {
            resource.production.output_amount_left = 3;
        } else if case == 1 {
            resource.limit = Some(3);
        } else {
            resource.weight.capacity = 3;
        }
        settle_windows(crate::resources::LABOR, ref resource, 1, 101, window);
        assert_eq!(resource.balance, 3);
        if case == 0 {
            assert_eq!(resource.production.output_amount_left, 0);
        } else if case == 2 {
            assert_eq!(resource.weight.weight, 3);
        }
    }
}
