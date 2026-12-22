use snforge_std::fs::{FileTrait, read_txt};
use crate::aspects::{order_aspect, pack};
use crate::banes::{BaneEffects, BaneWindow, required};
use crate::deep::{self, DeepSlot};
use crate::quests::{ClaimDailyQuest, reward};
use crate::troops::Coord;

#[test]
fn aspect_orders_pack_without_losing_the_first_or_last_order() {
    let orders = array![1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4, 1, 2, 3, 4];
    let packed = pack(orders.span());
    for index in 0_u32..16 {
        assert_eq!(order_aspect(packed, (index + 1).try_into().unwrap()), *orders.at(index));
    }
}

#[test]
fn quest_rewards_double_at_every_level_and_both_receive_the_bonus() {
    assert_eq!(reward(1000, 200, 100, 1), (1000, 200));
    assert_eq!(reward(1000, 200, 125, 2), (2500, 500));
    assert_eq!(reward(1000, 200, 150, 3), (6000, 1200));
    assert_eq!(reward(1000, 200, 100, 4), (8000, 1600));
}

#[test]
fn bane_quorum_rounds_up_from_active_members() {
    assert_eq!(required(0, 25), 0);
    assert_eq!(required(1, 25), 1);
    assert_eq!(required(4, 25), 1);
    assert_eq!(required(5, 25), 2);
    assert_eq!(required(21, 25), 6);
    assert_eq!(required(0xffffffff, 100), 0xffffffff);
}

#[test]
fn claim_and_effect_consumers_share_the_published_wire_shapes() {
    let mut claim = array![];
    ClaimDailyQuest { home: 7, day: 3 }.serialize(ref claim);
    assert_eq!(claim.span(), array![7, 3].span());
    let mut effects = array![];
    BaneEffects {
        windows: array![BaneWindow { kind: 1, start: 10, end: 20 }].span(),
        beast_percent: 140,
        stamina_percent: 50,
        production_percent: 70,
    }
        .serialize(ref effects);
    assert_eq!(effects.span(), array![1, 1, 10, 20, 140, 50, 70].span());
}

#[test]
fn each_world_bane_names_its_shared_quest_kind() {
    assert_eq!(crate::banes::quest_kind(crate::banes::BLOOD_MOON), crate::quests::STAND);
    assert_eq!(crate::banes::quest_kind(crate::banes::MIST_TIDE), crate::quests::LIGHTS);
    assert_eq!(crate::banes::quest_kind(crate::banes::ASH_FALL), crate::quests::CULL);
}

#[test]
fn race_result_keeps_the_scheduled_end_beside_the_actual_finish() {
    let result = crate::race::RaceResult { winner: Some(2), ended_at: 42, scheduled_end_at: 100 };
    let mut encoded = array![];
    result.serialize(ref encoded);
    assert_eq!(encoded.span(), array![0, 2, 42, 100].span());
    let mut frame = encoded.span();
    assert_eq!(Serde::<crate::race::RaceResult>::deserialize(ref frame), Some(result));
    assert!(frame.is_empty());
}

#[derive(Serde, Drop)]
struct DeepSiteVector {
    index: u8,
    slot: DeepSlot,
    size: u8,
    axial: (i32, i32),
    at_100: (u32, u32),
    at_1024: (u32, u32),
}

fn coord(offset: (u32, u32)) -> Coord {
    let (x, y) = offset;
    Coord { alt: false, x, y }
}

#[test]
fn deep_site_slots_and_gates_match_the_vectors() {
    let data = read_txt(@FileTrait::new("../fixtures/deep-map-sites.txt"));
    let mut fields = data.span();
    let settings = crate::balance::deep::DEEP_SETTINGS;
    assert_eq!(deep::site_count(1), 13);
    assert_eq!(deep::site_count(2), 25);
    let sites: Span<DeepSiteVector> = Serde::deserialize(ref fields).unwrap();
    for row in sites {
        assert_eq!(deep::site_slot(*row.index), *row.slot);
        assert_eq!(deep::slot_index(*row.slot), *row.index);
        for size in 1_u8..3 {
            assert_eq!(deep::is_present(size, *row.slot), size >= *row.size);
        }
        let (q, r) = *row.axial;
        assert_eq!(deep::to_coord(q, r, 100), coord(*row.at_100));
        assert_eq!(deep::to_coord(q, r, 1024), coord(*row.at_1024));
        assert_eq!(deep::site_place(*row.slot, 100, settings), coord(*row.at_100));
        assert_eq!(deep::site_place(*row.slot, 1024, settings), coord(*row.at_1024));
    }
    let gates: Span<(u8, u8, (u32, u32), (u32, u32))> = Serde::deserialize(ref fields).unwrap();
    for (size, point, at_100, at_1024) in gates {
        assert_eq!(deep::gate(*size, *point, 100, settings), coord(*at_100));
        assert_eq!(deep::gate(*size, *point, 1024, settings), coord(*at_1024));
    }
    assert!(fields.is_empty());
}

#[derive(Serde, Drop)]
struct DeepPoisonVector {
    size: u8,
    ring: u8,
    axial: (i32, i32),
    poison: u128,
    troops: u128,
    minutes: u64,
    left: u128,
}

#[test]
fn every_ring_of_both_sizes_takes_its_own_poison_up_to_its_borders() {
    let data = read_txt(@FileTrait::new("../fixtures/deep-map-poison.txt"));
    let mut fields = data.span();
    let rows: Span<DeepPoisonVector> = Serde::deserialize(ref fields).unwrap();
    assert!(fields.is_empty());
    let settings = crate::balance::deep::DEEP_SETTINGS;
    for row in rows {
        let (q, r) = *row.axial;
        for spacing in array![200_u32, 1024] {
            let distance = deep::from_heart(deep::to_coord(q, r, spacing), spacing);
            assert_eq!(deep::ring_at(distance, settings, *row.size), *row.ring);
        }
        let poison = crate::logic::deep_rules::ring_rules(*row.size, *row.ring).poison;
        assert_eq!(poison, *row.poison);
        assert_eq!(deep::troops_after_ticks(*row.troops, 10, 10 + *row.minutes, poison), *row.left);
    }
}

#[test]
fn the_deep_is_its_whole_region_and_nothing_above_it() {
    let spacing = 200;
    let inside = Coord { alt: false, x: spacing - 1, y: 4 * spacing - 1 };
    assert!(deep::contains(inside, spacing));
    assert!(deep::contains(Coord { alt: false, x: 0, y: 3 * spacing }, spacing));
    assert!(!deep::contains(Coord { x: spacing, ..inside }, spacing));
    assert!(!deep::contains(Coord { y: 4 * spacing, ..inside }, spacing));
    assert!(!deep::contains(Coord { y: 3 * spacing - 1, ..inside }, spacing));
    assert!(!deep::contains(Coord { alt: true, ..inside }, spacing));
}

#[derive(Serde, Drop)]
pub struct DeepDayVector {
    pub game_id: u32,
    pub day: u64,
    pub entries: u32,
    pub retry: bool,
    pub incoming: u256,
    pub root: u256,
    pub draw: u256,
    pub prior_mask: u8,
    pub mask: u8,
    pub size: u8,
    pub arrangement: u8,
    pub mirror: u8,
    pub points: Span<u8>,
    pub gates_100: Span<(u32, u32)>,
    pub gates_1024: Span<(u32, u32)>,
    pub kinds: Span<u8>,
    pub ring_draws: Span<u256>,
}

fn poseidon_answer(hashes: Span<(Span<felt252>, felt252)>, index: u32) -> u256 {
    let (_, answer) = *hashes.at(index);
    answer.into()
}

#[test]
fn deep_seats_and_kinds_match_the_daily_draw_vectors() {
    let data = read_txt(@FileTrait::new("../fixtures/deep-map-days.txt"));
    let mut fields = data.span();
    let hashes: Span<(Span<felt252>, felt252)> = Serde::deserialize(ref fields).unwrap();
    for (input, expected) in hashes {
        assert_eq!(core::poseidon::poseidon_hash_span(*input), *expected);
    }
    assert_eq!(deep::seat_draw(u256 { low: 4660, high: 22136 }, 7, 3), poseidon_answer(hashes, 4));
    assert_eq!(deep::seat_draw(u256 { low: 22136, high: 4660 }, 7, 3), poseidon_answer(hashes, 5));
    assert_eq!(deep::ring_draw(u256 { low: 4660, high: 22136 }, 7, 2, 3), poseidon_answer(hashes, 6));
    let days: Span<DeepDayVector> = Serde::deserialize(ref fields).unwrap();
    for row in days {
        let draw = deep::seat_draw(*row.root, *row.game_id, *row.day);
        assert_eq!(draw, *row.draw);
        let bit = deep::seat_bit(*row.arrangement);
        let before = if *row.retry {
            assert_eq!(*row.prior_mask, *row.mask);
            assert!(*row.mask & bit != 0);
            *row.mask ^ bit
        } else {
            assert_eq!(*row.mask, *row.prior_mask | bit);
            *row.prior_mask
        };
        assert_eq!(deep::seat(draw, before), (*row.arrangement, *row.mirror));
        for aspect in 1_u8..5 {
            let index: u32 = (aspect - 1).into();
            let point = deep::point_of(*row.arrangement, *row.mirror, aspect);
            assert_eq!(point, *(*row.points).at(index));
            let settings = crate::balance::deep::DEEP_SETTINGS;
            assert_eq!(deep::gate(*row.size, point, 100, settings), coord(*(*row.gates_100).at(index)));
            assert_eq!(deep::gate(*row.size, point, 1024, settings), coord(*(*row.gates_1024).at(index)));
        }
        let mut kinds_by_ring = array![];
        for ring in 0..*row.size + 2 {
            let draw = deep::ring_draw(*row.root, *row.game_id, ring, *row.day);
            assert_eq!(draw, *(*row.ring_draws).at(ring.into()));
            kinds_by_ring.append(deep::ring_kinds(draw, crate::logic::deep_rules::ring_sites(*row.size, ring)));
        }
        assert_eq!((*row.kinds).len(), deep::site_count(*row.size).into());
        for index in 0..deep::site_count(*row.size) {
            let slot = deep::site_slot(index);
            let kinds = *kinds_by_ring.at(slot.ring.into());
            assert_eq!(*kinds.at(deep::ring_position(*row.size, slot).into()), *(*row.kinds).at(index.into()));
        }
    }
    assert!(fields.is_empty());
}

#[test]
fn deep_troop_projection_stops_at_zero_and_never_drains_a_future_cursor() {
    assert_eq!(crate::deep::troops_after_ticks(1000, 10, 13, 200), 400);
    assert_eq!(crate::deep::troops_after_ticks(1000, 10, 15, 200), 0);
    assert_eq!(crate::deep::troops_after_ticks(1000, 10, 100, 200), 0);
    assert_eq!(crate::deep::troops_after_ticks(1000, 10, 9, 200), 1000);
}

#[test]
fn two_hundred_daily_quests_match_the_client_and_herald_calendar() {
    let expected = array![
        0x932739d8788d9cc64ec6d2784_u128, 0xe72e46cb4c6721e4e1b4b4b78, 0x8dd26c4ed2d2c9c9d8e44ee4d,
        0x2c9b49cd26c4b72398d8d3639,
    ];
    for part in 0_u32..expected.len() {
        let mut packed = 0_u128;
        for index in 0_u32..50 {
            packed = packed * 4 + crate::quests::daily_quest(5, (part * 50 + index).into()).into();
        }
        assert_eq!(packed, *expected.at(part));
    }
}

#[test]
fn every_four_days_have_every_quest_and_no_day_repeats_the_one_before() {
    for seed in 0_u32..3 {
        let mut previous = 255_u8;
        for round in 0_u64..50 {
            let mut seen = array![false, false, false, false];
            for index in 0_u64..4 {
                let quest = crate::quests::daily_quest(seed.into(), round * 4 + index);
                assert!(quest < crate::quests::QUEST_COUNT);
                assert!(quest != previous);
                let mut next = array![];
                for kind in 0_u8..4 {
                    let found = *seen.at(kind.into());
                    assert!(kind != quest || !found);
                    next.append(found || kind == quest);
                }
                seen = next;
                previous = quest;
            }
            assert_eq!(seen, array![true, true, true, true]);
        }
    }
}
