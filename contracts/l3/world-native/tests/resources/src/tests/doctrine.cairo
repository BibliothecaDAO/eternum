use world_test_support::tests::building_commands::*;
use crate::balance::structures::{DOCTRINE_STEP_BPS, RESEARCH_FIRST_ESSENCE};
use crate::research::{
    BARRACKS, CONSCRIPTION_RESEARCH, DOCTRINE_ARCHERS, DOCTRINE_KIND, DOCTRINE_KNIGHTS, DOCTRINE_RESEARCH,
    DOCTRINE_SCOUTS, FIELDS_RESEARCH, GARDEN, MEADOW, PASTURE, POND, RANGE, SCOUTS_LODGE,
};
use crate::resources::ESSENCE;
use super::nature_places::{an_hour, base_of, build, coord_of, demolish};
use super::play_fixture::FIXTURE_START;

const NOW: u64 = FIXTURE_START + 40;
const DAY: u64 = 86400;

fn buy(d: super::Deployment, home: ResourceKey, troop: u8, at: u64) {
    super::resource_commands::stock(d, home, ESSENCE, 100000000 * crate::rules::RESOURCE_PRECISION);
    super::resource_commands::assert_executes(d, home.game_id, doctrine(home, troop), at);
}

fn made_by(category: u8) -> u8 {
    crate::buildings::produced_resource(category)
}

fn raised(sum: u64, levels: u64) -> u64 {
    sum + sum * levels * DOCTRINE_STEP_BPS.into() / 10000
}

fn assert_refused(d: super::Deployment, home: ResourceKey, command: Command, reason: ByteArray) {
    let mut refused = snforge_std::spy_events();
    assert!(!execute(d, command, NOW));
    assert_eq!(super::play_fixture::rejection(ref refused, d.games).reason, reason);
}

fn assert_rates(d: super::Deployment, home: ResourceKey, knights: u64, archers: u64) {
    assert_eq!(rate(d, home, made_by(BARRACKS)), knights);
    assert_eq!(rate(d, home, made_by(RANGE)), archers);
}

#[test]
fn the_whole_doctrine_goes_to_the_kind_picked_last() {
    let (d, home) = research_world();
    build(d, home, BARRACKS, array![0_u8].span(), NOW);
    build(d, home, RANGE, array![3_u8].span(), NOW);
    build(d, home, PASTURE, array![0_u8, 0].span(), NOW);
    build(d, home, POND, array![0_u8, 1].span(), NOW);
    build(d, home, GARDEN, array![0_u8, 5].span(), NOW);
    build(d, home, MEADOW, array![1_u8].span(), NOW);
    for _ in 0_u8..7 {
        super::resource_commands::stock(d, home, ESSENCE, 100000000 * crate::rules::RESOURCE_PRECISION);
        super::resource_commands::assert_executes(d, home.game_id, research(home, CONSCRIPTION_RESEARCH), NOW);
    }
    let knights = rate(d, home, made_by(BARRACKS));
    let archers = rate(d, home, made_by(RANGE));
    assert_eq!(an_hour(knights), 294);
    assert_eq!(an_hour(archers), 204);
    for level in 1_u64..4 {
        buy(d, home, DOCTRINE_KNIGHTS, NOW);
        assert_rates(d, home, raised(knights, level), archers);
    }
    assert_eq!(an_hour(10 * raised(knights, 3)), 3822);
    buy(d, home, DOCTRINE_ARCHERS, NOW);
    assert_rates(d, home, knights, raised(archers, 4));
    buy(d, home, DOCTRINE_KNIGHTS, NOW);
    assert_rates(d, home, raised(knights, 5), archers);
    assert_eq!(an_hour(raised(knights, 5)), 441);
    assert_eq!(research_level(d, home, DOCTRINE_RESEARCH), 5);
    assert_eq!(research_level(d, home, DOCTRINE_KIND), DOCTRINE_KNIGHTS.into());
    demolish(d, home, coord_of(array![0_u8].span()), NOW);
    assert_rates(d, home, 0, archers);
}

#[test]
fn a_doctrine_bought_before_the_first_building_raises_it_when_it_stands() {
    let (d, home) = research_world();
    buy(d, home, DOCTRINE_SCOUTS, NOW);
    assert_eq!(rate(d, home, made_by(SCOUTS_LODGE)), 0);
    build(d, home, SCOUTS_LODGE, array![0_u8].span(), NOW);
    build(d, home, BARRACKS, array![3_u8].span(), NOW);
    assert_eq!(rate(d, home, made_by(SCOUTS_LODGE)), raised(base_of(SCOUTS_LODGE), 1));
    assert_eq!(rate(d, home, made_by(BARRACKS)), base_of(BARRACKS));
}

#[test]
fn troops_made_before_a_switch_count_at_the_old_rate() {
    let (d, home) = research_world();
    build(d, home, BARRACKS, array![0_u8].span(), NOW);
    build(d, home, RANGE, array![3_u8].span(), NOW);
    buy(d, home, DOCTRINE_KNIGHTS, NOW);
    let knights = balance(d, home, made_by(BARRACKS));
    let archers = balance(d, home, made_by(RANGE));
    buy(d, home, DOCTRINE_ARCHERS, NOW + DAY);
    let first_knights: u128 = raised(base_of(BARRACKS), 1).into() * DAY.into();
    let first_archers: u128 = base_of(RANGE).into() * DAY.into();
    assert_eq!(balance(d, home, made_by(BARRACKS)), knights + first_knights);
    assert_eq!(balance(d, home, made_by(RANGE)), archers + first_archers);
    super::unlimited_production::settle(d, home, made_by(BARRACKS), NOW + DAY + 100);
    super::unlimited_production::settle(d, home, made_by(RANGE), NOW + DAY + 100);
    assert_eq!(balance(d, home, made_by(BARRACKS)), knights + first_knights + 100 * base_of(BARRACKS).into());
    assert_eq!(balance(d, home, made_by(RANGE)), archers + first_archers + 100 * raised(base_of(RANGE), 2).into());
}

#[test]
fn a_doctrine_opens_at_a_kingdom_and_costs_essence_on_the_ladder() {
    let (d, home) = building_world();
    super::resource_commands::grant(d, home, ESSENCE, 10000000 * crate::rules::RESOURCE_PRECISION);
    assert_refused(d, home, doctrine(home, DOCTRINE_KNIGHTS), "research needs a higher realm level");
    level_up(d, home, NOW);
    assert_refused(d, home, doctrine(home, DOCTRINE_KNIGHTS), "research needs a higher realm level");
    level_up(d, home, NOW);
    let first = *RESEARCH_FIRST_ESSENCE.span().at(realm_level(d, home).into());
    assert_eq!(first, 4000 * crate::rules::RESOURCE_PRECISION);
    for (kind, multiple) in array![(DOCTRINE_KNIGHTS, 1_u128), (DOCTRINE_KNIGHTS, 2), (DOCTRINE_SCOUTS, 5)] {
        let essence = balance(d, home, ESSENCE);
        let labor = balance(d, home, crate::resources::LABOR);
        super::resource_commands::assert_executes(d, home.game_id, doctrine(home, kind), NOW);
        assert_eq!(essence - balance(d, home, ESSENCE), first * multiple);
        assert_eq!(balance(d, home, crate::resources::LABOR), labor);
    }
}

#[test]
fn a_troop_kind_is_asked_for_by_the_doctrine_alone() {
    let (d, home) = research_world();
    assert_refused(d, home, doctrine(home, 0), "doctrine needs a troop kind");
    assert_refused(d, home, doctrine(home, 4), "doctrine needs a troop kind");
    let fields = crate::research::Research {
        structure_id: home.entity_id, row: FIELDS_RESEARCH, troop: DOCTRINE_KNIGHTS,
    };
    assert_refused(d, home, Command::Research(fields), "only the doctrine takes a troop kind");
    assert_refused(d, home, research(home, DOCTRINE_KIND), "invalid research row");
    assert_eq!(research_level(d, home, DOCTRINE_KIND), 0);
    assert_eq!(research_level(d, home, FIELDS_RESEARCH), 0);
}
