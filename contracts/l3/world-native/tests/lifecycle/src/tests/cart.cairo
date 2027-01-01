use snforge_std::{EventSpyTrait, EventsFilterTrait, interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::building_commands::{level_up, store_limit};
use world_test_support::tests::frontier_economy::{
    base_store, build, demolish, rate, settle, spend, store_exactly, stored,
};
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::registrar::{day_start, ring_rules_at, stand_in_ring};
use world_test_support::tests::resource_commands::{assert_executes, execute_in_game, grant, set_fixture};
use crate::commands::Command;
use crate::discovery::Discovery;
use crate::research::{DONKEY_STABLE, FARM, WORKSHOP};
use crate::resources::{
    ESSENCE, IResourceOperationsSafeDispatcher, IResourceOperationsSafeDispatcherTrait, LABOR, RealmCart, ResourceKey,
    WHEAT,
};
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{ExplorerKey, RealmSlotKey, TroopType};
use super::ambush::swell;
use super::army_activity::{army, found, slot_army};
use super::the_dark::explore;

const NOW: u64 = FIXTURE_START + 600;
const SETTLEMENT: u8 = 0;
const CITY: u8 = 1;
const KINGDOM: u8 = 2;
const ARMY: u128 = 25_000;

#[derive(Copy, Drop)]
struct Scene {
    d: Deployment,
    key: ExplorerKey,
    home: ResourceKey,
}

fn whole(amount: u128) -> u128 {
    amount * RESOURCE_PRECISION
}

fn scene(castle: u8) -> Scene {
    setup(super::aspects::setup_aspects(95), castle)
}

fn setup(game: (Deployment, u32), castle: u8) -> Scene {
    let (d, game_id) = game;
    let home = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    let key = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home.entity_id, slot: 0 }),
    };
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
    Scene { d, key, home }
}

fn on_cart(scene: Scene, at: u64) -> (u128, u128) {
    let cart = interact_with_state(scene.d.games, || crate::logic::stores::cart(scene.home, at));
    (cart.wheat, cart.labor)
}

fn stop_making(scene: Scene, resource_type: u8) {
    set_fixture(
        scene.d.games,
        selector!("resources"),
        selector!("productions"),
        array![scene.home.game_id.into(), scene.home.entity_id.into(), resource_type.into()].span(),
        Default::<crate::resources::Production>::default(),
    );
}

fn hold(scene: Scene, resource_type: u8, amount: u128, at: u64) {
    settle(scene.d, scene.home, resource_type, at);
    store_exactly(scene.d, scene.home, resource_type, amount);
}

fn uncover(scene: Scene, find: Discovery, pay: u128) -> ResourceKey {
    swell(scene.d, scene.key, TroopType::Knight, ARMY);
    explore(scene.d, scene.key, 0, find, NOW);
    let tile = crate::geometry::neighbor(army(scene.d, scene.key).coord, 0);
    let pay_percent = ring_rules_at(scene.d, tile).pay_percent;
    interact_with_state(
        scene.d.games,
        || {
            let occupant = crate::logic::map::occupancy(crate::geometry::tile_key(scene.key.game_id, tile)).unwrap();
            let site = crate::logic::expeditions::expedition_site(
                ResourceKey { game_id: scene.key.game_id, entity_id: occupant.entity_id },
            )
                .unwrap();
            let sized = crate::expeditions::ExpeditionSite {
                initial_guard_count: pay * 100 / pay_percent.into(), ..site,
            };
            starknet::storage::StorageMapWriteAccess::write(
                crate::state::write().structures.expedition_sites, (scene.key.game_id, occupant.entity_id), Some(sized),
            );
            ResourceKey { game_id: scene.key.game_id, entity_id: occupant.entity_id }
        },
    )
}

fn clear(scene: Scene, site: ResourceKey) {
    assert_executes(
        scene.d,
        scene.key.game_id,
        Command::BattleGuard(
            crate::commands::Battle { attacker_id: scene.key.explorer_id, defender_id: site.entity_id },
        ),
        NOW,
    );
}

fn hunt(scene: Scene, find: Discovery, resource_type: u8, held: u128, pay: u128) -> ResourceKey {
    let site = uncover(scene, find, pay);
    hold(scene, resource_type, held, NOW);
    clear(scene, site);
    site
}

fn cart_rows(ref events: snforge_std::EventSpy, d: Deployment) -> Array<Option<RealmCart>> {
    let mut rows = array![];
    for (_, event) in events.get_events().emitted_by(d.games).events {
        let keys = event.keys.span();
        if keys.len() > 2 && *keys.at(0) == selector!("StructureEvent") {
            let mut fields = keys.slice(2, keys.len() - 2);
            let mut data = event.data.span();
            if *keys.at(1) == selector!("RowSet") {
                let row: crate::events::RowSet = starknet::Event::deserialize(ref fields, ref data).unwrap();
                if row.model == 'RealmCart' {
                    let mut values = row.values;
                    rows.append(Some(Serde::deserialize(ref values).unwrap()));
                }
            } else if *keys.at(1) == selector!("RowDeleted") {
                let row: crate::events::RowDeleted = starknet::Event::deserialize(ref fields, ref data).unwrap();
                if row.model == 'RealmCart' {
                    rows.append(None);
                }
            }
        }
    }
    rows
}

fn payout(ref events: snforge_std::EventSpy, d: Deployment) -> crate::resources::ResourceAmount {
    for (_, event) in events.get_events().emitted_by(d.games).events {
        if *event.keys.at(0) == selector!("StoryEvent") {
            let mut keys = event.keys.span().slice(1, event.keys.len() - 1);
            let mut data = event.data.span();
            let story: crate::ownership::StoryEvent = starknet::Event::deserialize(ref keys, ref data).unwrap();
            if let crate::ownership::Story::SitePayout(paid) = story.story {
                return paid.reward.unwrap();
            }
        }
    }
    panic!("no site payout")
}

#[test]
fn wheat_past_the_store_waits_on_the_cart_and_each_spend_lets_it_in() {
    let scene = scene(KINGDOM);
    let limit = base_store(KINGDOM);
    let mut events = spy_events();
    let site = hunt(scene, Discovery::Beasts, WHEAT, limit - whole(1_000), whole(4_000));
    assert_eq!(stored(scene.d, scene.home, WHEAT), limit);
    assert_eq!(on_cart(scene, NOW), (whole(3_000), 0));
    let brought = crate::resources::ResourceAmount { resource_type: WHEAT, amount: whole(4_000) };
    assert_eq!(payout(ref events, scene.d), brought);
    let receipt = interact_with_state(scene.d.games, || crate::logic::expeditions::expedition_site(site)).unwrap();
    assert_eq!(receipt.clear.unwrap().reward, Some(brought));

    spend(scene.d, scene.home, WHEAT, whole(2_000), NOW);
    assert_eq!(stored(scene.d, scene.home, WHEAT), limit);
    assert_eq!(on_cart(scene, NOW), (whole(1_000), 0));
    spend(scene.d, scene.home, WHEAT, whole(2_000), NOW);
    assert_eq!(stored(scene.d, scene.home, WHEAT), limit - whole(1_000));
    assert_eq!(on_cart(scene, NOW), (0, 0));
    assert_eq!(
        cart_rows(ref events, scene.d),
        array![
            Some(RealmCart { day: 0, wheat: whole(3_000), labor: 0 }),
            Some(RealmCart { day: 0, wheat: whole(1_000), labor: 0 }), None,
        ],
    );
}

#[test]
fn labor_past_the_store_waits_on_the_cart_and_a_building_paid_from_the_store_lets_it_in() {
    let scene = scene(KINGDOM);
    let limit = store_limit(scene.d, scene.home, LABOR);
    hunt(scene, Discovery::Camp, LABOR, limit - whole(1_000), whole(4_000));
    assert_eq!((stored(scene.d, scene.home, LABOR), on_cart(scene, NOW)), (limit, (0, whole(3_000))));
    let farms = interact_with_state(
        scene.d.games, || crate::buildings::building_count(crate::logic::buildings::counts(scene.home), FARM),
    );
    assert_eq!(farms, 0);
    let building = *crate::balance::structures::BUILDINGS.span().at(FARM.into() - 1);
    let price = (*crate::balance::structures::BUILDING_COSTS.span().at(building.first_cost)).amount;
    assert!(price < whole(3_000));
    assert_executes(scene.d, scene.home.game_id, build(scene.home, FARM, 0), NOW);
    assert_eq!((stored(scene.d, scene.home, LABOR), on_cart(scene, NOW)), (limit, (0, whole(3_000) - price)));
    spend(scene.d, scene.home, LABOR, whole(4_000), NOW);
    assert_eq!(stored(scene.d, scene.home, LABOR), limit - price - whole(1_000));
    assert_eq!(on_cart(scene, NOW), (0, 0));
}

#[test]
fn the_quest_reveal_camp_and_demolition_share_one_cart() {
    let scene = setup(super::quests::quest_game(), SETTLEMENT);
    let home = scene.home;
    let limit = base_store(SETTLEMENT);
    grant(scene.d, home, LABOR, limit);
    let before = stored(scene.d, home, LABOR);
    assert_executes(scene.d, home.game_id, build(home, FARM, 0), FIXTURE_START);
    let refund = (before - stored(scene.d, home, LABOR)) / 2;
    assert!(refund > 0);
    hold(scene, LABOR, limit, NOW);
    swell(scene.d, scene.key, TroopType::Knight, ARMY);
    explore(scene.d, scene.key, 0, Discovery::None, NOW);
    let reveal = whole(ARMY) * ring_rules_at(scene.d, army(scene.d, scene.key).coord).reveal_percent.into() / 100;
    assert_eq!(on_cart(scene, NOW), (0, reveal));
    let claim = Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 });
    assert_executes(scene.d, home.game_id, claim, NOW);
    let claimed = reveal + whole(crate::balance::quests::LABOR_AMOUNT);
    assert_eq!(on_cart(scene, NOW), (0, claimed));
    let site = uncover(scene, Discovery::Camp, whole(4_000));
    clear(scene, site);
    let camp = claimed + whole(4_000);
    assert_eq!(on_cart(scene, NOW), (0, camp));
    assert_executes(scene.d, home.game_id, demolish(home, 0), NOW);
    assert_eq!((stored(scene.d, home, LABOR), on_cart(scene, NOW)), (limit, (0, camp + refund)));
    spend(scene.d, home, LABOR, whole(500), NOW);
    assert_eq!((stored(scene.d, home, LABOR), on_cart(scene, NOW)), (limit, (0, camp + refund - whole(500))));
}

#[test]
fn demolishing_a_store_uses_the_smaller_limit_for_its_refund() {
    let scene = scene(KINGDOM);
    let limit = base_store(KINGDOM);
    grant(scene.d, scene.home, LABOR, limit);
    assert_executes(scene.d, scene.home.game_id, build(scene.home, DONKEY_STABLE, 0), NOW);
    let refund = (limit - stored(scene.d, scene.home, LABOR)) / 2;
    assert!(refund > 0);
    assert!(store_limit(scene.d, scene.home, LABOR) > limit);
    hold(scene, LABOR, limit, NOW);
    assert_executes(scene.d, scene.home.game_id, demolish(scene.home, 0), NOW);
    assert_eq!(store_limit(scene.d, scene.home, LABOR), limit);
    assert_eq!((stored(scene.d, scene.home, LABOR), on_cart(scene, NOW)), (limit, (0, refund)));
}

#[test]
fn workshop_labor_stops_at_the_store_limit() {
    let scene = scene(KINGDOM);
    let limit = base_store(KINGDOM);
    grant(scene.d, scene.home, LABOR, limit);
    assert_executes(scene.d, scene.home.game_id, build(scene.home, WORKSHOP, 0), FIXTURE_START);
    assert!(rate(scene.d, scene.home, LABOR) > 0);
    hold(scene, LABOR, limit, FIXTURE_START);
    settle(scene.d, scene.home, LABOR, NOW);
    assert_eq!((stored(scene.d, scene.home, LABOR), on_cart(scene, NOW)), (limit, (0, 0)));
}

#[test]
fn essence_is_stored_whole_and_never_waits_on_the_cart() {
    let scene = scene(SETTLEMENT);
    let held = 2 * base_store(3);
    stand_in_ring(scene.d, scene.key, 0, 2);
    let tile = crate::geometry::neighbor(army(scene.d, scene.key).coord, 0);
    let haul = whole(40) * ring_rules_at(scene.d, tile).pay_percent.into();
    assert!(haul != 0);
    hunt(scene, Discovery::Rift, ESSENCE, held, haul);
    assert_eq!(stored(scene.d, scene.home, ESSENCE), held + haul);
    assert_eq!(on_cart(scene, NOW), (0, 0));
}

#[test]
fn the_labor_of_an_empty_tile_waits_on_the_cart_of_a_full_store() {
    let scene = scene(KINGDOM);
    let limit = store_limit(scene.d, scene.home, LABOR);
    swell(scene.d, scene.key, TroopType::Knight, ARMY);
    hold(scene, LABOR, limit, NOW);
    explore(scene.d, scene.key, 0, Discovery::None, NOW);
    let reveal_percent = ring_rules_at(scene.d, army(scene.d, scene.key).coord).reveal_percent;
    assert!(reveal_percent != 0);
    assert_eq!(stored(scene.d, scene.home, LABOR), limit);
    assert_eq!(on_cart(scene, NOW), (0, whole(ARMY) * reveal_percent.into() / 100));
}

#[test]
fn a_stable_takes_the_cart_in_the_command_that_builds_it() {
    let scene = scene(KINGDOM);
    let limit = base_store(KINGDOM);
    hunt(scene, Discovery::Beasts, WHEAT, limit - whole(1_000), whole(4_000));
    grant(scene.d, scene.home, LABOR, limit);
    assert_executes(scene.d, scene.home.game_id, build(scene.home, DONKEY_STABLE, 0), NOW);
    assert!(store_limit(scene.d, scene.home, WHEAT) >= limit + whole(3_000));
    assert_eq!(stored(scene.d, scene.home, WHEAT), limit + whole(3_000));
    assert_eq!(on_cart(scene, NOW), (0, 0));
}

#[test]
fn a_castle_level_takes_the_cart_in_the_command_that_raises_it() {
    let scene = scene(SETTLEMENT);
    let limit = base_store(SETTLEMENT);
    hunt(scene, Discovery::Beasts, WHEAT, limit - whole(1_000), whole(4_000));
    assert_eq!((stored(scene.d, scene.home, WHEAT), on_cart(scene, NOW)), (limit, (whole(3_000), 0)));
    level_up(scene.d, scene.home, NOW);
    assert_eq!(stored(scene.d, scene.home, WHEAT), limit + whole(3_000));
    assert_eq!(on_cart(scene, NOW), (0, 0));
}

#[test]
fn what_a_farm_makes_past_a_full_store_never_reaches_the_cart() {
    let scene = scene(KINGDOM);
    let limit = base_store(KINGDOM);
    grant(scene.d, scene.home, LABOR, limit);
    assert_executes(scene.d, scene.home.game_id, build(scene.home, FARM, 0), FIXTURE_START);
    assert!(rate(scene.d, scene.home, WHEAT) != 0);
    hold(scene, WHEAT, limit, FIXTURE_START);
    settle(scene.d, scene.home, WHEAT, NOW);
    assert_eq!((stored(scene.d, scene.home, WHEAT), on_cart(scene, NOW)), (limit, (0, 0)));

    hunt(scene, Discovery::Beasts, WHEAT, limit, whole(4_000));
    let later = NOW + 600;
    settle(scene.d, scene.home, WHEAT, later);
    assert_eq!((stored(scene.d, scene.home, WHEAT), on_cart(scene, later)), (limit, (whole(4_000), 0)));
}

#[test]
#[feature("safe_dispatcher")]
fn a_price_past_the_store_is_refused_whatever_waits_on_the_cart() {
    let scene = scene(KINGDOM);
    let limit = store_limit(scene.d, scene.home, LABOR);
    hunt(scene, Discovery::Camp, LABOR, limit, whole(5_000));
    snforge_std::start_cheat_caller_address(scene.d.games, scene.d.games);
    let paid = IResourceOperationsSafeDispatcher { contract_address: scene.d.games }
        .spend_resource(
            scene.home,
            LABOR,
            limit + whole(1_000),
            NOW,
            crate::commands::resource_context(world_test_support::tests::context(scene.d.games, scene.home.game_id)),
        );
    snforge_std::stop_cheat_caller_address(scene.d.games);
    assert!(paid.is_err());
    assert_eq!((stored(scene.d, scene.home, LABOR), on_cart(scene, NOW)), (limit, (0, whole(5_000))));
}

#[test]
fn a_sixth_farm_costing_more_than_a_city_holds_is_refused_with_its_price_split_over_store_and_cart() {
    let scene = scene(CITY);
    let limit = store_limit(scene.d, scene.home, LABOR);
    for direction in 0_u8..5 {
        hold(scene, LABOR, limit, FIXTURE_START);
        assert_executes(scene.d, scene.home.game_id, build(scene.home, FARM, direction), FIXTURE_START);
    }
    let building = *crate::balance::structures::BUILDINGS.span().at(FARM.into() - 1);
    let sixth = (*crate::balance::structures::BUILDING_COSTS.span().at(building.first_cost)).amount * 26;
    assert!(sixth > limit);
    hunt(scene, Discovery::Camp, LABOR, limit, sixth - limit);
    assert_eq!(on_cart(scene, NOW), (0, sixth - limit));
    assert!(!execute_in_game(scene.d, scene.home.game_id, build(scene.home, FARM, 5), NOW));
    assert_eq!((stored(scene.d, scene.home, LABOR), on_cart(scene, NOW)), (limit, (0, sixth - limit)));
}

#[test]
fn nightfall_empties_the_cart_and_nothing_of_it_enters_the_store() {
    let scene = scene(KINGDOM);
    let limit = base_store(KINGDOM);
    hunt(scene, Discovery::Beasts, WHEAT, limit, whole(4_000));
    let tomorrow = day_start(scene.d, scene.key.game_id, 1);
    assert_eq!(on_cart(scene, tomorrow - 1), (whole(4_000), 0));
    assert_eq!(on_cart(scene, tomorrow), (0, 0));
    spend(scene.d, scene.home, WHEAT, whole(2_000), tomorrow);
    assert_eq!(stored(scene.d, scene.home, WHEAT), limit - whole(2_000));
    assert_eq!(on_cart(scene, tomorrow), (0, 0));
}

#[test]
fn what_is_earned_is_stored_waiting_spent_or_lost_over_two_hundred_random_steps() {
    for seed in 1_u256..3 {
        let scene = scene(CITY);
        for resource_type in array![WHEAT, LABOR] {
            hold(scene, resource_type, 0, NOW);
            stop_making(scene, resource_type);
        }
        walk(scene, seed);
    }
}

fn walk(scene: Scene, seed: u256) {
    let resource_context = crate::commands::resource_context(
        world_test_support::tests::context(scene.d.games, scene.home.game_id),
    );
    let mut earned = [0_u128, 0].span();
    let mut gone = [0_u128, 0].span();
    let mut day = 0_u64;
    let mut at = NOW;
    let mut waited = false;
    let mut dropped = false;
    for step in 0_u128..200 {
        let limit = base_store(CITY);
        let draw = crate::random::range(seed, 1000 + step, 100);
        let amount = crate::random::range(seed, 2000 + step, limit / 2);
        let wheat = crate::random::range(seed, 3000 + step, 2) == 0;
        let resource_type = if wheat {
            WHEAT
        } else {
            LABOR
        };
        if draw < 4 {
            let (wheat_waiting, labor_waiting) = on_cart(scene, at);
            dropped = dropped || wheat_waiting + labor_waiting != 0;
            gone = [*gone[0] + wheat_waiting, *gone[1] + labor_waiting].span();
            day += 1;
            at = day_start(scene.d, scene.home.game_id, day);
        } else if draw < 50 {
            snforge_std::start_cheat_caller_address(scene.d.games, scene.d.games);
            crate::exploration_rewards::IExplorationGrantDispatcherTrait::grant_exploration_reward(
                crate::exploration_rewards::IExplorationGrantDispatcher { contract_address: scene.d.games },
                scene.home,
                resource_type,
                amount,
                at,
                resource_context,
            );
            snforge_std::stop_cheat_caller_address(scene.d.games);
            earned = add_to(earned, wheat, amount);
        } else {
            let paid = core::cmp::min(amount, stored(scene.d, scene.home, resource_type));
            spend(scene.d, scene.home, resource_type, paid, at);
            gone = add_to(gone, wheat, paid);
        }
        let (wheat_waiting, labor_waiting) = on_cart(scene, at);
        let (wheat_stored, labor_stored) = (stored(scene.d, scene.home, WHEAT), stored(scene.d, scene.home, LABOR));
        waited = waited || wheat_waiting + labor_waiting != 0;
        assert_eq!(wheat_stored + wheat_waiting + *gone[0], *earned[0]);
        assert_eq!(labor_stored + labor_waiting + *gone[1], *earned[1]);
        assert!(wheat_stored == limit || (wheat_stored < limit && wheat_waiting == 0));
        assert!(labor_stored == limit || (labor_stored < limit && labor_waiting == 0));
    }
    assert!(waited && dropped);
}

fn add_to(totals: Span<u128>, wheat: bool, amount: u128) -> Span<u128> {
    if wheat {
        [*totals[0] + amount, *totals[1]].span()
    } else {
        [*totals[0], *totals[1] + amount].span()
    }
}
