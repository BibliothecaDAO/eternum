use snforge_std::{EventSpyTrait, EventsFilterTrait, interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::building_commands::{research, research_level, set_research_level};
use world_test_support::tests::frontier_economy::{base_store, build, rate, settle, store_exactly, stored};
use world_test_support::tests::play_fixture::{FIXTURE_START, rejection};
use world_test_support::tests::registrar::day_start;
use world_test_support::tests::resource_commands::{assert_executes, execute_in_game, fund_troops, grant};
use crate::balance::structures::{HOMECOMING_STEP_BPS, RESEARCH_FIRST_ESSENCE};
use crate::commands::Command;
use crate::research::{BARRACKS, FIELDS_RESEARCH, HOMECOMING_RESEARCH};
use crate::resources::{ESSENCE, LABOR, RealmHomecoming, ResourceKey, TROOP_STORE_KINDS};
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlotKey, TroopType};
use super::ambush::swell;
use super::army_activity::{army, found, kill, muster, slot_army};
use super::deep_sites::{applied, descend, garrisoned, poison_under, seize, site};

const KINGDOM: u8 = 2;
const EMPIRE: u8 = 3;

#[derive(Copy, Drop)]
struct Scene {
    d: Deployment,
    home: ResourceKey,
    first: ExplorerKey,
    second: ExplorerKey,
}

fn whole(amount: u128) -> u128 {
    amount * RESOURCE_PRECISION
}

fn shared(survivors: u128, level: u128) -> u128 {
    whole(survivors * level * HOMECOMING_STEP_BPS.into() / 10000)
}

fn knights() -> u8 {
    let [kind, _, _] = TROOP_STORE_KINDS;
    kind
}

fn archers() -> u8 {
    let [_, kind, _] = TROOP_STORE_KINDS;
    kind
}

fn scene(castle: u8, level: u16) -> Scene {
    let (d, game_id) = super::aspects::setup_aspects(96);
    let home = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    interact_with_state(
        d.games,
        || {
            for _ in 0..castle {
                crate::logic::structures::StructureState::upgrade(
                    home,
                    crate::logic::structures::structure(home).unwrap().base,
                    crate::balance::rules::TROOP_LIMIT_CONFIG,
                );
            }
        },
    );
    set_research_level(d, home, HOMECOMING_RESEARCH, level);
    for kind in TROOP_STORE_KINDS.span() {
        store_exactly(d, home, *kind, 0);
    }
    let standing = |
        slot,
    | ExplorerKey { game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home.entity_id, slot }) };
    Scene { d, home, first: standing(0), second: standing(1) }
}

fn one_army(castle: u8, level: u16, survivors: u128) -> Scene {
    let scene = scene(castle, level);
    swell(scene.d, scene.first, TroopType::Knight, survivors);
    kill(scene.d, scene.home.game_id, scene.second);
    scene
}

fn night(scene: Scene) -> u64 {
    day_start(scene.d, scene.home.game_id, 1)
}

fn buy(scene: Scene, row: u8, at: u64) {
    grant(scene.d, scene.home, ESSENCE, whole(1_000_000));
    applied(scene.d, scene.home.game_id, research(scene.home, row), at);
}

fn act(scene: Scene, at: u64) {
    buy(scene, FIELDS_RESEARCH, at);
}

fn came_home(scene: Scene) -> (u128, u128, u128) {
    let row = interact_with_state(scene.d.games, || crate::logic::stores::homecoming(scene.home, 0));
    (row.knights, row.archers, row.scouts)
}

fn in_store(scene: Scene) -> (u128, u128) {
    (stored(scene.d, scene.home, knights()), stored(scene.d, scene.home, archers()))
}

fn gone(scene: Scene, key: ExplorerKey) -> bool {
    interact_with_state(scene.d.games, || crate::logic::troops::explorer(key)).is_none()
}

fn homecoming_rows(ref events: snforge_std::EventSpy, d: Deployment) -> Array<RealmHomecoming> {
    let mut rows = array![];
    for (_, event) in events.get_events().emitted_by(d.games).events {
        let keys = event.keys.span();
        if keys.len() > 2 && *keys.at(0) == selector!("StructureEvent") && *keys.at(1) == selector!("RowSet") {
            let mut fields = keys.slice(2, keys.len() - 2);
            let mut data = event.data.span();
            let row: crate::events::RowSet = starknet::Event::deserialize(ref fields, ref data).unwrap();
            if row.model == 'RealmHomecoming' {
                let mut values = row.values;
                rows.append(Serde::deserialize(ref values).unwrap());
            }
        }
    }
    rows
}

#[test]
fn a_share_of_an_army_comes_home_by_level_and_never_more_than_the_army() {
    assert_eq!(shared(6_000, 5), whole(900));
    for (level, expected) in array![(0_u16, 0), (5, shared(6_000, 5)), (10, shared(6_000, 10)), (40, whole(6_000))] {
        let scene = one_army(EMPIRE, level, 10_000);
        swell(scene.d, scene.first, TroopType::Knight, 6_000);
        act(scene, night(scene));
        assert!(gone(scene, scene.first));
        assert_eq!(in_store(scene), (expected, 0));
        assert_eq!(came_home(scene), (expected, 0, 0));
    }
}

#[test]
fn two_armies_return_each_its_kind_in_one_row_and_a_deploy_spends_them() {
    let scene = scene(EMPIRE, 10);
    swell(scene.d, scene.first, TroopType::Knight, 6_000);
    swell(scene.d, scene.second, TroopType::Archer, 5_000);
    fund_troops(scene.d, scene.home, knights(), whole(1_000));
    let mut events = spy_events();
    applied(scene.d, scene.home.game_id, muster(scene.home.entity_id, 0, 0, 1_000), night(scene));
    assert_eq!(in_store(scene), (shared(6_000, 10), shared(5_000, 10)));
    assert_eq!(
        homecoming_rows(ref events, scene.d),
        array![RealmHomecoming { day: 0, knights: shared(6_000, 10), archers: shared(5_000, 10), scouts: 0 }],
    );
}

#[test]
fn two_kinds_share_the_room_that_is_left() {
    let scene = scene(EMPIRE, 10);
    swell(scene.d, scene.first, TroopType::Knight, 6_000);
    swell(scene.d, scene.second, TroopType::Archer, 5_000);
    let held = base_store(EMPIRE) - whole(1_000);
    store_exactly(scene.d, scene.home, knights(), held);
    act(scene, night(scene));
    let (knights, archers, scouts) = came_home(scene);
    assert_eq!(knights + archers + scouts, whole(1_000));
    assert_eq!(in_store(scene), (held + knights, archers));
}

#[test]
fn a_full_store_takes_nothing_and_nothing_waits_on_the_cart() {
    let scene = one_army(EMPIRE, 10, 6_000);
    store_exactly(scene.d, scene.home, knights(), base_store(EMPIRE));
    let mut events = spy_events();
    act(scene, night(scene));
    assert!(gone(scene, scene.first));
    assert_eq!(in_store(scene), (base_store(EMPIRE), 0));
    assert!(homecoming_rows(ref events, scene.d).is_empty());
    let cart = interact_with_state(scene.d.games, || crate::logic::stores::cart(scene.home, night(scene)));
    assert_eq!((cart.wheat, cart.labor), (0, 0));
}

fn with_barracks(level: u16) -> Scene {
    let scene = one_army(EMPIRE, level, 6_000);
    grant(scene.d, scene.home, LABOR, base_store(EMPIRE));
    assert_executes(scene.d, scene.home.game_id, build(scene.home, BARRACKS, 0), FIXTURE_START);
    settle(scene.d, scene.home, knights(), FIXTURE_START);
    assert!(rate(scene.d, scene.home, knights()) != 0);
    scene
}

fn made_by_nightfall(scene: Scene) -> u128 {
    (night(scene) - FIXTURE_START).into() * rate(scene.d, scene.home, knights())
}

#[test]
fn a_realm_that_acts_two_days_later_gets_what_it_would_have_got_at_once() {
    let mut totals = array![];
    for late in array![false, true] {
        let scene = with_barracks(10);
        let two_days_on = day_start(scene.d, scene.home.game_id, 3);
        let at = if late {
            two_days_on
        } else {
            night(scene) + 60
        };
        act(scene, at);
        assert_eq!(came_home(scene), (shared(6_000, 10), 0, 0));
        act(scene, two_days_on);
        settle(scene.d, scene.home, knights(), two_days_on);
        totals.append(stored(scene.d, scene.home, knights()));
    }
    assert_eq!(*totals.at(0), *totals.at(1));
    assert!(*totals.at(0) > shared(6_000, 10));
}

#[test]
fn production_up_to_nightfall_takes_its_room_before_the_troops_do() {
    for later in array![60_u64, 40_000] {
        let scene = with_barracks(10);
        let limit = base_store(EMPIRE);
        store_exactly(scene.d, scene.home, knights(), limit - made_by_nightfall(scene) - whole(1_000));
        act(scene, night(scene) + later);
        assert_eq!(came_home(scene), (whole(1_000), 0, 0));
        assert_eq!(stored(scene.d, scene.home, knights()), limit);
    }
}

#[test]
fn a_store_settled_past_nightfall_takes_the_troops_it_has_room_for() {
    let scene = with_barracks(10);
    let at = night(scene) + 600;
    let name = crate::names::SetEntityName { entity_id: scene.home.entity_id, name: 'Dusk' };
    applied(scene.d, scene.home.game_id, Command::SetEntityName(name), at);
    settle(scene.d, scene.home, knights(), at);
    let before = stored(scene.d, scene.home, knights());
    act(scene, at);
    assert_eq!(stored(scene.d, scene.home, knights()), before + shared(6_000, 10));
}

#[test]
fn a_level_bought_after_nightfall_waits_for_the_next_one() {
    for level in array![0_u16, 5] {
        let scene = one_army(EMPIRE, level, 6_000);
        buy(scene, HOMECOMING_RESEARCH, night(scene) + 60);
        assert_eq!(research_level(scene.d, scene.home, HOMECOMING_RESEARCH), level + 1);
        assert!(gone(scene, scene.first));
        assert_eq!(came_home(scene), (shared(6_000, level.into()), 0, 0));
    }
}

#[test]
fn homecoming_opens_at_an_empire_for_its_first_price() {
    let refused = scene(KINGDOM, 0);
    grant(refused.d, refused.home, ESSENCE, whole(1_000_000));
    let mut events = spy_events();
    let buying = research(refused.home, HOMECOMING_RESEARCH);
    assert!(!execute_in_game(refused.d, refused.home.game_id, buying, FIXTURE_START));
    assert_eq!(rejection(ref events, refused.d.games).reason, "research needs a higher realm level");

    let empire = scene(EMPIRE, 0);
    grant(empire.d, empire.home, ESSENCE, whole(1_000_000));
    let held = stored(empire.d, empire.home, ESSENCE);
    applied(empire.d, empire.home.game_id, research(empire.home, HOMECOMING_RESEARCH), FIXTURE_START);
    let first = *RESEARCH_FIRST_ESSENCE.span().at(EMPIRE.into());
    assert_eq!(stored(empire.d, empire.home, ESSENCE), held - first);
    assert!(!gone(empire, empire.first));
}

#[test]
fn an_army_that_fell_or_was_deleted_returns_nothing() {
    let scene = scene(EMPIRE, 10);
    kill(scene.d, scene.home.game_id, scene.first);
    let delete = Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(scene.second.explorer_id));
    applied(scene.d, scene.home.game_id, delete, FIXTURE_START);
    let before = in_store(scene);
    act(scene, night(scene));
    assert_eq!(in_store(scene), before);
    assert_eq!(came_home(scene), (0, 0, 0));
}

#[test]
fn a_free_army_met_in_the_deep_returns_its_share_of_what_the_poison_left() {
    let scene = scene(0, 10);
    descend(scene.d, scene.first, FIXTURE_START);
    let interval = crate::tests::context(scene.d.games, scene.home.game_id)
        .rules
        .unbox()
        .tick_config
        .armies_tick_in_seconds;
    let ticks: u128 = (night(scene) / interval - FIXTURE_START / interval).into();
    let poison = ticks * poison_under(scene.d, scene.first) / RESOURCE_PRECISION;
    assert!(poison != 0);
    swell(scene.d, scene.first, TroopType::Knight, poison + 2_000);
    swell(scene.d, scene.second, TroopType::Archer, 1_000);
    store_exactly(scene.d, scene.home, knights(), 0);
    let met = army(scene.d, scene.first).coord;
    let at = night(scene) + 60;
    let context = crate::tests::context(scene.d.games, scene.home.game_id);
    interact_with_state(
        scene.d.games,
        || crate::logic::deep::clear_expired_occupant(
            scene.home.game_id, met, crate::commands::ExecutionContext { timestamp: at, ..context },
        ),
    );
    assert!(gone(scene, scene.first));
    assert!(!gone(scene, scene.second));
    assert_eq!(came_home(scene), (shared(2_000, 10), 0, 0));

    let mut events = spy_events();
    act(scene, at);
    assert!(gone(scene, scene.second));
    assert_eq!(came_home(scene), (shared(2_000, 10), shared(1_000, 10), 0));
    assert_eq!(in_store(scene), (shared(2_000, 10), shared(1_000, 10)));
    assert_eq!(
        homecoming_rows(ref events, scene.d),
        array![RealmHomecoming { day: 0, knights: shared(2_000, 10), archers: shared(1_000, 10), scouts: 0 }],
    );
}

#[test]
fn a_guard_in_a_deep_site_returns_nothing() {
    let scene = scene(0, 10);
    descend(scene.d, scene.first, FIXTURE_START);
    let target = site(scene.d, scene.home.game_id, 0);
    let guard = seize(scene.d, scene.first, target, 0);
    assert!(garrisoned(scene.d, guard) != 0);
    assert!(gone(scene, scene.first));
    kill(scene.d, scene.home.game_id, scene.second);
    let before = in_store(scene);
    act(scene, night(scene));
    assert_eq!(in_store(scene), before);
    assert_eq!(came_home(scene), (0, 0, 0));
}
