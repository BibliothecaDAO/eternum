use world_native::spires::{ExpeditionSpire, ExpeditionSpireKey};
use world_native::troops::Coord;

const HERE: Coord = Coord { alt: false, x: 50, y: 50 };

#[test]
fn locked_lore_does_not_advance_spire_odds() {
    let key = ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 0 };
    assert!(!world_native::logic::spires::discover_on_reveal(key, HERE, 0, seed_for(0)));
    assert!(world_native::logic::spires::read(key).is_none());
}
#[test]
fn each_reveal_adds_one_fortieth_and_the_fortieth_cannot_miss() {
    // Exercise every bucket of the draw, not a statistical sample.
    for draw in 0_u128..40 {
        let seed = seed_for(draw);
        for previous_reveals in 0_u8..40 {
            let result = world_native::spires::discover(
                ExpeditionSpire { reveals: previous_reveals, location: None }, HERE, seed,
            );
            assert_eq!(result.reveals, previous_reveals + 1);
            assert_eq!(result.location, if draw < (previous_reveals + 1).into() {
                Some(HERE)
            } else {
                None
            });
        }
    }
}

#[test]
fn a_found_spire_is_not_rerolled_or_counted_again() {
    let found = ExpeditionSpire { reveals: 4, location: Some(HERE) };
    assert_eq!(world_native::spires::discover(found, Coord { x: 51, ..HERE }, 0), found);
}

#[test]
fn reveals_share_one_spire_only_within_the_same_home_day_and_layer() {
    let key = ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 2, depth: 0 };
    let seed = seed_for(39);
    for reveal in 1_u8..41 {
        assert_eq!(world_native::logic::spires::discover(key, HERE, seed), reveal == 40);
        assert_eq!(world_native::logic::spires::read(key).unwrap().reveals, reveal);
    }
    assert!(!world_native::logic::spires::discover(key, Coord { x: 51, ..HERE }, 0));
    assert_eq!(world_native::logic::spires::read(key).unwrap().location, Some(HERE));
    for other in array![
        ExpeditionSpireKey { game_id: 2, ..key }, ExpeditionSpireKey { structure_id: 18, ..key },
        ExpeditionSpireKey { epoch: 3, ..key },
    ] {
        assert!(world_native::logic::spires::read(other).is_none());
        assert!(!world_native::logic::spires::discover(other, HERE, seed));
        assert_eq!(world_native::logic::spires::read(other).unwrap(), ExpeditionSpire { reveals: 1, location: None });
    }
}

#[test]
#[should_panic(expected: ('spire has not been found',))]
fn lore_without_a_discovered_spire_cannot_descend() {
    world_native::logic::spires::descent_origin(
        ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 0 }, HERE, 1,
    );
}

#[test]
#[should_panic(expected: "spire leads one layer down")]
fn a_spire_never_skips_a_layer() {
    world_native::logic::spires::descent_origin(
        ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 0 }, HERE, 2,
    );
}

#[test]
#[should_panic(expected: "army must be at its realm's spire")]
fn a_discovered_spire_cannot_be_used_from_far_away() {
    let key = ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 0 };
    assert!(world_native::logic::spires::discover(key, HERE, seed_for(0)));
    world_native::logic::spires::descent_origin(key, Coord { x: 52, ..HERE }, 1);
}

#[test]
#[should_panic(expected: "spires are found on the Surface")]
fn the_veil_has_no_spire_roll() {
    world_native::logic::spires::discover(
        ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 1 }, HERE, 0,
    );
}

#[test]
fn the_hollows_spire_is_its_centre_and_needs_no_finding() {
    let centre = world_native::expeditions::region_center(HERE, world_native::logic::settlement::spacing());
    let beside = world_native::geometry::neighbor(centre, 2);
    let key = ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 2 };
    assert_eq!(world_native::logic::spires::descent_origin(key, beside, 3), centre);
}

#[test]
#[should_panic(expected: "army must be at its realm's spire")]
fn the_hollows_spire_is_used_only_beside_its_centre() {
    let centre = world_native::expeditions::region_center(HERE, world_native::logic::settlement::spacing());
    world_native::logic::spires::descent_origin(
        ExpeditionSpireKey { game_id: 1, structure_id: 17, epoch: 0, depth: 2 },
        world_native::geometry::neighbor_at_distance(centre, 2, 2),
        3,
    );
}

fn seed_for(draw: u128) -> u256 {
    for value in 0_u32..1000 {
        let seed: u256 = value.into();
        if world_native::random::range(seed, 0x5350495245, 10000) / 250 == draw {
            return seed;
        }
    }
    panic!("missing spire draw bucket")
}
