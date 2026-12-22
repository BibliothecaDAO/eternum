use snforge_std::{EventSpyTrait, interact_with_state, spy_events};
use starknet::storage::StorageMapReadAccess;
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::{FIXTURE_SEASON_SECONDS, FIXTURE_START};
use crate::deep::DeepShare;
use crate::logic::race::DeepRaceTrait;
use crate::race::{AspectKey, IRaceDispatcherTrait, IRaceLibraryDispatcher, RaceMember};
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use super::army_activity::{found, player};

fn goal() -> u32 {
    crate::balance::race::RACE_GOAL.height
}

fn archivist_glory(contribution: u128) -> u128 {
    crate::logic::achievements::steps_glory(crate::achievements::ARCHIVIST, 0, contribution)
}

fn setup() -> (Deployment, u32) {
    super::aspects::setup_aspects(5)
}

fn race(game_id: u32) -> IRaceLibraryDispatcher {
    IRaceLibraryDispatcher { class_hash: crate::logic::release::class_of(game_id, crate::slots::ECONOMY) }
}

fn build(d: Deployment, game_id: u32, aspect: u8, shares: Span<DeepShare>, amount: u32, boundary: u64) {
    interact_with_state(
        d.games,
        || {
            let mut race = DeepRaceTrait::load(game_id);
            let contribution = race.build_archive(aspect, shares, amount);
            for index in 0..shares.len() {
                race.contribute(*shares.at(index).home, *contribution.at(index));
            }
            race.finish_tick(0, boundary);
            race.flush();
        },
    );
}

fn member(d: Deployment, key: ResourceKey) -> RaceMember {
    interact_with_state(d.games, || race(key.game_id).race_member(key))
}

fn height(d: Deployment, game_id: u32, aspect: u8) -> u32 {
    interact_with_state(d.games, || race(game_id).aspect_hyperstructure(AspectKey { game_id, aspect }).height)
}

#[test]
fn factory_initializes_four_height_counters_without_map_structures() {
    let (d, game_id) = setup();
    interact_with_state(
        d.games,
        || {
            let before = crate::state::read().games.next_entity.read(game_id);
            for aspect in 1_u8..5 {
                assert_eq!(race(game_id).aspect_hyperstructure(AspectKey { game_id, aspect }).height, 0);
            }
            for entity_id in 1_u64..before.into() {
                if let Some(structure) = crate::logic::structures::structure(ResourceKey { game_id, entity_id }) {
                    assert!(structure.base.category != crate::taxonomy::HYPERSTRUCTURE_CATEGORY);
                }
            }
            race(game_id).initialize_race(game_id);
            assert_eq!(crate::state::read().games.next_entity.read(game_id), before);
            for aspect in 1_u8..5 {
                assert_eq!(race(game_id).aspect_hyperstructure(AspectKey { game_id, aspect }).height, 0);
            }
        },
    );
}

#[test]
fn an_archive_splits_its_progress_by_troops_and_pays_no_glory_before_a_step() {
    let (d, game_id) = setup();
    let first = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    let mate = player(d, 11001);
    let second = ResourceKey { game_id, entity_id: found(mate, game_id, 1) };
    let shares = array![DeepShare { home: first.entity_id, troops: 1 }, DeepShare { home: second.entity_id, troops: 3 }]
        .span();
    let mut events = spy_events();
    build(d, game_id, 1, shares, 5, FIXTURE_START + 120);
    let quarter = 5 * RESOURCE_PRECISION / 4;
    let emitted = events.get_events();
    assert_eq!(emitted.events.len(), 3);
    let (_, credit) = emitted.events.at(1);
    assert_eq!(credit.keys.span(), array![selector!("RaceEvent"), selector!("RowSet"), 1, 'RaceMember'].span());
    assert_eq!(credit.data.span(), array![2, game_id.into(), first.entity_id.into(), 2, 0, quarter.into()].span());
    assert_eq!(member(d, first), RaceMember { glory: 0, contribution: quarter });
    assert_eq!(member(d, second), RaceMember { glory: 0, contribution: quarter * 3 });
    assert_eq!(height(d, game_id, 1), 5);
}

#[test]
fn the_first_archive_at_a_hundred_thousand_wins_at_that_tick_inside_the_next_day() {
    let (d, game_id) = setup();
    let home = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    let shares = array![DeepShare { home: home.entity_id, troops: 1 }].span();
    let step = goal() / 20;
    let paid: u128 = step.into() * RESOURCE_PRECISION;
    for tick in 1_u64..20 {
        build(d, game_id, 1, shares, step, FIXTURE_START + tick * 120);
    }
    assert_eq!(height(d, game_id, 1), 19 * step);
    assert_eq!(interact_with_state(d.games, || race(game_id).race_result(game_id)), None);
    let tomorrow = world_test_support::tests::registrar::day_start(d, game_id, 1);
    let finish = tomorrow + 120;
    build(d, game_id, 1, shares, step, finish);
    assert_eq!(height(d, game_id, 1), goal());
    let won = archivist_glory(20 * paid);
    assert_eq!(member(d, home), RaceMember { glory: won, contribution: 20 * paid });
    interact_with_state(
        d.games,
        || {
            let game = crate::logic::game::game(game_id);
            assert_eq!(game.end_at, finish);
            assert_eq!(game.scheduled_end_at, FIXTURE_START + FIXTURE_SEASON_SECONDS);
            assert_eq!(
                race(game_id).race_result(game_id),
                Some(
                    crate::race::RaceResult {
                        winner: Some(1), ended_at: finish, scheduled_end_at: game.scheduled_end_at,
                    },
                ),
            );
            let day = crate::days::day_of(game, crate::logic::game::rules(game_id).day_unit_seconds, finish - 1);
            assert_eq!((day.index, day.start, day.end), (1, tomorrow, finish));
            assert_eq!(
                crate::days::day_of(game, crate::logic::game::rules(game_id).day_unit_seconds, tomorrow - 1).index, 0,
            );
        },
    );
    assert_eq!(member(d, home).glory, won);
}
