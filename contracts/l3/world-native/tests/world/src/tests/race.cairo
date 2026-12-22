use crate::deep::DeepShare;
use crate::race::split_payment;

#[test]
fn an_archive_pays_three_at_the_heart_and_one_on_every_ring() {
    let pay = crate::balance::deep::DEEP_SETTINGS.building_pay;
    assert_eq!(crate::deep::site_pay(pay, 0), 3);
    for ring in 1_u8..5 {
        assert_eq!(crate::deep::site_pay(pay, ring), 1);
    }
}

#[test]
fn the_heart_alone_reaches_the_hundred_thousand_goal_in_33334_minutes() {
    let goal = crate::balance::race::RACE_RULES.stage_height * crate::race::STAGE_COUNT.into();
    let heart = crate::balance::deep::DEEP_SETTINGS.building_pay.center;
    assert_eq!(goal, 100000);
    assert!(33333 * heart < goal && 33334 * heart >= goal);
}

#[test]
fn glory_is_split_by_troops_and_preserves_every_fractional_unit() {
    let amount = 5 * crate::rules::RESOURCE_PRECISION;
    let shares = array![DeepShare { home: 30, troops: 1000 }, DeepShare { home: 10, troops: 3000 }].span();
    assert_eq!(split_payment(amount, shares), array![amount / 4, 3 * amount / 4].span());
    let thirds = array![
        DeepShare { home: 30, troops: 1 }, DeepShare { home: 10, troops: 1 }, DeepShare { home: 20, troops: 1 },
    ]
        .span();
    let paid = split_payment(amount, thirds);
    assert_eq!(paid, array![amount / 3, amount / 3 + 1, amount / 3 + 1].span());
    assert_eq!(*paid.at(0) + *paid.at(1) + *paid.at(2), amount);
    assert_eq!(split_payment(0, thirds), array![0, 0, 0].span());
}

#[test]
fn slots_with_the_same_home_share_remainders_in_slot_order() {
    let shares = array![
        DeepShare { home: 30, troops: 1 }, DeepShare { home: 10, troops: 1 }, DeepShare { home: 10, troops: 1 },
    ]
        .span();
    assert_eq!(split_payment(1, shares), array![0, 1, 0].span());
    assert_eq!(split_payment(2, shares), array![0, 1, 1].span());
}

#[test]
fn remainder_follows_home_identity_instead_of_guard_slot_order() {
    let first = array![DeepShare { home: 9, troops: 1 }, DeepShare { home: 3, troops: 1 }].span();
    let second = array![DeepShare { home: 3, troops: 1 }, DeepShare { home: 9, troops: 1 }].span();
    assert_eq!(split_payment(5, first), array![2, 3].span());
    assert_eq!(split_payment(5, second), array![3, 2].span());
}
