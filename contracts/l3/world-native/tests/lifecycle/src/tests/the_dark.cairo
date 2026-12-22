use snforge_std::{interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use crate::discovery::Discovery;
use crate::resources::ResourceKey;
use crate::troops::{Coord, ExplorerKey, TroopSlotKey};
use super::army_activity::{army, found, slot_army};

pub fn explore(d: Deployment, key: ExplorerKey, direction: u8, expected: Discovery, now: u64) {
    let home = ResourceKey { game_id: key.game_id, entity_id: army(d, key).owner };
    let tile = crate::geometry::neighbor(army(d, key).coord, direction);
    let (rules, find_percent, empty) = interact_with_state(
        d.games,
        || {
            let mut rules = crate::logic::discovery::lore_rules(
                crate::logic::expeditions::depth_at(key.game_id, tile),
                crate::logic::research::level(home, crate::research::LORE_RESEARCH),
            );
            if crate::logic::expedition_rules::is_dark(tile) {
                rules.shrine_bps = 0;
                rules.well_bps = 0;
            }
            (
                rules,
                crate::logic::triumphs::effects(home, now).find_percent,
                crate::logic::army_discovery::read(key).unwrap(),
            )
        },
    );
    let relic = crate::army_relics::ArmyRelic { kind: crate::army_relics::RelicKind::Blade, rank: 1 };
    let root = world_test_support::tests::registrar::discovery_root(
        key.game_id, rules, find_percent, empty, Some(relic), expected,
    );
    let mut events = spy_events();
    if !world_test_support::tests::play_fixture::play(
        d.games,
        world_test_support::tests::play_fixture::TestAction {
            game_id: key.game_id,
            actor: d.actor,
            command: crate::commands::Command::Explore(
                crate::commands::Explore { explorer_id: key.explorer_id, direction },
            ),
        },
        root,
        now,
    ) {
        panic!("{}", world_test_support::tests::play_fixture::rejection(ref events, d.games).reason);
    }
}

pub fn stand(d: Deployment, key: ExplorerKey, coord: Coord) {
    let mut troops = army(d, key);
    troops.coord = coord;
    world_test_support::tests::resource_commands::set_explorer_fixture(d.games, key, troops);
    interact_with_state(d.games, || crate::logic::army_discovery::write(key, 0));
}

fn opened(d: Deployment, game_id: u32, coord: Coord) -> u32 {
    interact_with_state(
        d.games, || crate::logic::expeditions::dark(crate::logic::expeditions::dark_key(game_id, coord)).opened,
    )
}

fn is_open(d: Deployment, game_id: u32, coord: Coord) -> bool {
    interact_with_state(d.games, || crate::logic::map::tile(crate::geometry::tile_key(game_id, coord)).is_some())
}

pub fn found_guard(d: Deployment, game_id: u32, coord: Coord) -> u128 {
    interact_with_state(
        d.games,
        || {
            let site = crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)).unwrap();
            assert!(site.is_structure);
            crate::logic::expeditions::expedition_site(ResourceKey { game_id, entity_id: site.entity_id })
                .unwrap()
                .initial_guard_count
                / crate::rules::RESOURCE_PRECISION
        },
    )
}

pub fn out(center: Coord, direction: u8, distance: u32) -> Coord {
    crate::geometry::neighbor_at_distance(center, direction, distance)
}

#[test]
fn an_army_walks_on_into_the_dark_and_each_tile_it_leaves_closes_to_open_again_with_a_new_find() {
    let (d, game_id) = super::aspects::setup_aspects(95);
    let home = found(d, game_id, 1);
    let key = ExplorerKey {
        game_id, explorer_id: slot_army(d, TroopSlotKey { game_id, structure_id: home, category: 0, slot: 0 }),
    };
    let spacing = interact_with_state(d.games, || crate::logic::settlement::spacing());
    let center = crate::expeditions::region_center(army(d, key).coord, spacing);
    let mut now = world_test_support::tests::play_fixture::FIXTURE_START + 600;
    stand(d, key, out(center, 0, 15));
    for distance in 16_u32..19 {
        explore(d, key, 0, Discovery::None, now);
        assert_eq!(army(d, key).coord, out(center, 0, distance));
        assert!(interact_with_state(d.games, || crate::logic::expedition_rules::is_dark(out(center, 0, distance))));
        assert_eq!(opened(d, game_id, center), distance - 15);
        assert!(is_open(d, game_id, out(center, 0, distance)));
        if distance > 16 {
            assert!(!is_open(d, game_id, out(center, 0, distance - 1)));
        }
        now += 60;
    }

    super::ambush::swell(d, key, crate::troops::TroopType::Knight, 25_000);
    explore(d, key, 3, Discovery::Camp, now);
    assert_eq!(army(d, key).coord, out(center, 0, 18));
    assert_eq!(opened(d, game_id, center), 4);
    let count = found_guard(d, game_id, out(center, 0, 17));
    assert!(count >= 9_200 - 920 && count <= 9_200 + 920, "the Dark guard after three tiles is 8,000 and 15%");

    let second = ExplorerKey {
        game_id, explorer_id: slot_army(d, TroopSlotKey { game_id, structure_id: home, category: 0, slot: 1 }),
    };
    stand(d, second, out(center, 3, 15));
    now += 60;
    explore(d, second, 3, Discovery::None, now);
    assert_eq!(opened(d, game_id, out(center, 3, 16)), 5);
    assert!(is_open(d, game_id, out(center, 0, 17)));
}

#[test]
fn a_camp_found_on_the_veils_centre_holds_a_third_ring_guard() {
    let (d, game_id) = super::aspects::setup_aspects(95);
    let home = found(d, game_id, 1);
    let key = ExplorerKey {
        game_id, explorer_id: slot_army(d, TroopSlotKey { game_id, structure_id: home, category: 0, slot: 0 }),
    };
    let spacing = interact_with_state(d.games, || crate::logic::settlement::spacing());
    let surface = crate::expeditions::region_center(army(d, key).coord, spacing);
    let center = Coord { y: surface.y + spacing, ..surface };
    stand(d, key, out(center, 0, 1));
    explore(d, key, 3, Discovery::Camp, world_test_support::tests::play_fixture::FIXTURE_START + 600);
    let count = found_guard(d, game_id, center);
    assert!(count >= 7_200 && count <= 8_800, "the Veil's third ring holds 8,000, 10% more or less");
}
