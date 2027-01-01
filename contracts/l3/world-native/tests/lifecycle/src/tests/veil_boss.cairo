use snforge_std::{interact_with_state, spy_events, start_cheat_caller_address, stop_cheat_caller_address};
use starknet::storage::{StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::{FIXTURE_SEASON_SECONDS, FIXTURE_START, fixture_params};
use world_test_support::tests::registrar::{CreateGameParams, day_start, place_camp};
use world_test_support::tests::resource_commands::grant;
use crate::army_relics::RelicKind;
use crate::balance::expeditions::{
    VEIL_BOSS_FIRST_RING_PERCENT, VEIL_BOSS_POINTS_BASE, VEIL_BOSS_POINTS_LIMIT, VEIL_BOSS_TROOPS_PER_POINT,
};
use crate::balance::rules::TROOP_LIMIT_CONFIG;
use crate::commands::Command;
use crate::discovery::Discovery;
use crate::expeditions::{ExpeditionDiscoveryKey, ExpeditionSite};
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::structures::{IStructureOperationsDispatcher, IStructureOperationsDispatcherTrait};
use crate::troop_management::{ManageTroops, RecruitExplorer};
use crate::troops::{Coord, ExplorerKey, RealmSlotKey};
use crate::veil_boss::{VEIL_BOSS_KINDS, VeilBoss, VeilBossKind};
use super::ambush::{battles, swell};
use super::army_activity::{army, muster, slot_army};
use super::deep_sites::fill_stamina;
use super::deep_ticks::waiting_oath;
use super::expedition_spires::{Expedition, applied, enter, expedition, find_spire, occupier, refused, stand};
use super::the_dark::{explore, out};

const RING_ONE: u32 = 12;
pub const RING_TWO: u32 = 7;
const STRONG: u128 = 200_000;
pub const SMALL_ARMY: u128 = 10;
const LARGE_TWIN: u128 = 40;
const WOUNDED_BOSS: u128 = 20;

#[derive(Copy, Drop)]
pub struct Veil {
    pub expedition: Expedition,
    pub home: ResourceKey,
    pub center: Coord,
    pub now: u64,
}

fn landed(scale: u8) -> Veil {
    landed_before(scale, None)
}

pub fn landed_before(scale: u8, kind: Option<VeilBossKind>) -> Veil {
    landed_under(scale, kind, None)
}

fn landed_under(scale: u8, kind: Option<VeilBossKind>, boon: Option<crate::boons::BoonKind>) -> Veil {
    let (d, game_id) = super::aspects::setup_aspects_with(
        CreateGameParams {
            seed: 93,
            clock_scale: scale,
            dev_mode_on: scale != 1,
            duration_seconds: FIXTURE_SEASON_SECONDS / scale.into(),
            ..fixture_params('veil'),
        },
    );
    let expedition = expedition(d, game_id, 1);
    let now = FIXTURE_START + 600;
    if let Some(kind) = kind {
        draw_kind(d, ResourceKey { game_id, entity_id: expedition.home }, expedition.day, kind);
    }
    if let Some(boon) = boon {
        super::boons::give_boon(d, game_id, 1, expedition.day, boon);
    }
    find_spire(expedition, 1, now);
    applied(d, game_id, enter(expedition.key.explorer_id, 1), now);
    let spacing = crate::balance::settlement::SETTLEMENT_SPACING_STEPS;
    Veil {
        expedition,
        home: ResourceKey { game_id, entity_id: expedition.home },
        center: crate::expeditions::region_center(army(d, expedition.key).coord, spacing),
        now,
    }
}

pub fn draw_kind(d: Deployment, home: ResourceKey, day: u64, kind: VeilBossKind) {
    interact_with_state(
        d.games,
        || {
            let game = crate::state::write().games.games.entry(home.game_id);
            let region = crate::entity_ids::namespace(home.entity_id);
            game.seed.write(same_calendar_seed(game.seed.read(), region, day, kind));
        },
    );
}

fn same_calendar_seed(current: felt252, region: u32, day: u64, kind: VeilBossKind) -> felt252 {
    let bag = day / crate::days::DAYS_PER_BAG;
    let lengths = crate::days::bag_lengths(current, bag);
    let mut seed: felt252 = 1;
    while crate::veil_boss::kind_of_day(seed, region, day) != kind || crate::days::bag_lengths(seed, bag) != lengths {
        seed += 1;
    }
    seed
}

fn boss_on(veil: Veil, day: u64) -> Option<VeilBoss> {
    let key = ExpeditionDiscoveryKey { game_id: veil.home.game_id, structure_id: veil.home.entity_id, epoch: day };
    interact_with_state(veil.expedition.d.games, || crate::logic::veil_boss::read(key))
}

pub fn boss(veil: Veil) -> VeilBoss {
    boss_on(veil, veil.expedition.day).unwrap()
}

pub fn site(veil: Veil, id: u64) -> ExpeditionSite {
    let key = ResourceKey { entity_id: id, ..veil.home };
    interact_with_state(veil.expedition.d.games, || crate::logic::expeditions::expedition_site(key)).unwrap()
}

pub fn guard_troops(veil: Veil, id: u64) -> u128 {
    let key = GuardKey { game_id: veil.home.game_id, structure_id: id, slot: 0 };
    interact_with_state(veil.expedition.d.games, || crate::logic::guards::guard(key)).troops.count
}

pub fn beast(veil: Veil, direction: u8, distance: u32, troops: u128) -> u64 {
    place_beast(veil.expedition.d, veil.home, out(veil.center, direction, distance), troops, veil.now)
}

pub fn place_beast(d: Deployment, home: ResourceKey, coord: Coord, troops: u128, now: u64) -> u64 {
    let games = d.games;
    let context = crate::commands::ExecutionContext {
        timestamp: now, ..world_test_support::tests::context(games, home.game_id),
    };
    start_cheat_caller_address(games, games);
    let id = IStructureOperationsDispatcher { contract_address: games }
        .create_discovery(
            home.game_id, home.entity_id, coord, Discovery::Beasts, 7, now, crate::commands::action_context(context),
        );
    stop_cheat_caller_address(games);
    let count = troops * RESOURCE_PRECISION;
    interact_with_state(
        games,
        || {
            let found = crate::logic::expeditions::expedition_site(ResourceKey { entity_id: id, ..home }).unwrap();
            crate::state::write()
                .structures
                .expedition_sites
                .write((home.game_id, id), Some(ExpeditionSite { initial_guard_count: count, ..found }));
            let slot = GuardKey { game_id: home.game_id, structure_id: id, slot: 0 };
            let mut guard = crate::logic::guards::guard(slot);
            guard.troops.count = count;
            crate::logic::guards::GuardState::save(slot, guard);
        },
    );
    id
}

pub fn fight(veil: Veil, id: u64, from: Coord, troops: u128) {
    let d = veil.expedition.d;
    let key = veil.expedition.key;
    stand(d, key, from);
    rest(veil, troops);
    applied(
        d,
        key.game_id,
        Command::BattleGuard(crate::commands::Battle { attacker_id: key.explorer_id, defender_id: id }),
        veil.now,
    );
}

pub fn rest(veil: Veil, count: u128) {
    let key = veil.expedition.key;
    swell(veil.expedition.d, key, army(veil.expedition.d, key).troops.category, count);
    fill_stamina(veil.expedition.d, key, veil.now);
}

pub fn beat_beast(veil: Veil, direction: u8, distance: u32, troops: u128) {
    let id = beast(veil, direction, distance, troops);
    fight(veil, id, out(veil.center, direction, distance + 1), STRONG);
    assert!(site(veil, id).clear.is_some(), "the beast stands");
}

pub fn kill_boss(veil: Veil) {
    fight(veil, boss(veil).site_id, out(veil.center, 0, 1), STRONG);
}

pub fn wound_the_boss_beside_a_twin(d: Deployment, key: ExplorerKey, home: ResourceKey, center: Coord, now: u64) {
    let boss = occupier(d, key.game_id, center).unwrap().entity_id;
    let slot = GuardKey { game_id: key.game_id, structure_id: boss, slot: 0 };
    interact_with_state(
        d.games,
        || {
            let mut guard = crate::logic::guards::guard(slot);
            guard.troops.category = crate::troops::TroopType::Knight;
            crate::logic::boss_powers::remove_guard(slot);
            guard.troops.count = WOUNDED_BOSS * RESOURCE_PRECISION;
            crate::logic::guards::GuardState::save(slot, guard);
        },
    );
    let twin = second_army(d, home);
    stand(d, twin, out(center, 0, 2));
    swell(d, twin, crate::troops::TroopType::Knight, LARGE_TWIN);
    applied(d, key.game_id, Command::ChooseOath(waiting_oath(d, key, crate::oaths::TWINS)), now);
}

pub fn second_expedition(veil: Veil) -> Veil {
    let key = second_army(veil.expedition.d, veil.home);
    Veil { expedition: Expedition { key, ..veil.expedition }, ..veil }
}

fn second_army(d: Deployment, home: ResourceKey) -> ExplorerKey {
    let slot = RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot: 1 };
    ExplorerKey { game_id: home.game_id, explorer_id: slot_army(d, slot) }
}

pub fn recruit(key: ExplorerKey, post: u64, amount: u128) -> Command {
    Command::ManageTroops(
        ManageTroops::RecruitExplorer(
            RecruitExplorer { explorer_id: key.explorer_id, amount, supply_post: Some(post) },
        ),
    )
}

fn whole_day_at(scale: u8) {
    let veil = landed(scale);
    let d = veil.expedition.d;
    let game_id = veil.home.game_id;
    let key = veil.expedition.key;
    let point: u128 = VEIL_BOSS_TROOPS_PER_POINT.into();
    let first: u128 = VEIL_BOSS_POINTS_BASE.into() * point;

    let raised = boss(veil);
    assert_eq!((raised.points, raised.troops_counted, raised.beaten), (VEIL_BOSS_POINTS_BASE, 0, false));
    assert_eq!(guard_troops(veil, raised.site_id), first * RESOURCE_PRECISION);
    assert_eq!(occupier(d, game_id, veil.center).unwrap().category, crate::taxonomy::VEIL_BOSS_OCCUPIER);

    fight(second_expedition(veil), raised.site_id, out(veil.center, 0, 1), 4_000);
    let hurt = guard_troops(veil, raised.site_id);
    assert!(hurt != 0 && hurt < first * RESOURCE_PRECISION, "the boss loses some of its troops");

    beat_beast(veil, 0, RING_TWO, 3 * point);
    assert_eq!(boss(veil), VeilBoss { points: VEIL_BOSS_POINTS_BASE + 3, ..raised });
    assert_eq!(guard_troops(veil, raised.site_id), hurt + 3 * point * RESOURCE_PRECISION);

    let owner = d.actor;
    let games = d.games;
    let before = interact_with_state(games, || crate::logic::fragments::balance(game_id, owner));
    kill_boss(veil);
    assert_eq!(boss(veil), VeilBoss { points: VEIL_BOSS_POINTS_BASE + 3, beaten: true, ..raised });
    let paid = interact_with_state(games, || crate::logic::fragments::balance(game_id, owner)) - before;
    assert_eq!(paid, 13);
    let clear = site(veil, raised.site_id).clear.unwrap();
    assert_eq!((clear.home_id, clear.reward), (veil.home.entity_id, None));

    beat_beast(veil, 1, RING_TWO, 3 * point);
    assert_eq!(boss(veil).points, VEIL_BOSS_POINTS_BASE + 3);

    assert_eq!(occupier(d, game_id, veil.center).unwrap().category, crate::taxonomy::SUPPLY_POST_OCCUPIER);
    stand(d, key, out(veil.center, 0, 1));
    rest(veil, 100);
    let stock = army(d, key).troops;
    grant(d, veil.home, crate::troops::troop_resource(stock.category, 0), 10 * RESOURCE_PRECISION);
    applied(d, game_id, recruit(key, raised.site_id, RESOURCE_PRECISION), veil.now);
    assert_eq!(army(d, key).troops.count, 101 * RESOURCE_PRECISION);

    let camp = place_camp(d, veil.home, out(veil.center, 0, 2), 7, veil.now);
    fight(veil, camp.entity_id, out(veil.center, 0, 1), STRONG);
    assert!(site(veil, camp.entity_id).clear.is_some(), "the camp stands");
    assert!(occupier(d, game_id, out(veil.center, 0, 2)).is_none());
    assert_eq!(refused(d, game_id, recruit(key, camp.entity_id, RESOURCE_PRECISION), veil.now), "not today's Outpost");

    let tomorrow = day_start(d, game_id, veil.expedition.day + 1);
    applied(d, game_id, muster(veil.home.entity_id, 0, 0, 1), tomorrow);
    let fresh = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: veil.home.entity_id, slot: 0 }),
    };
    assert_eq!(
        refused(d, game_id, recruit(fresh, raised.site_id, RESOURCE_PRECISION), tomorrow), "not today's Outpost",
    );
    assert!(boss_on(veil, veil.expedition.day + 1).is_none());
}

#[test]
fn a_boss_keeps_its_damage_grows_pays_its_points_and_leaves_an_outpost_until_nightfall() {
    whole_day_at(1);
}

#[test]
fn the_warriors_boon_sends_the_boss_and_its_growth_with_fewer_troops_for_the_same_points() {
    let veil = landed_under(1, None, Some(crate::boons::BoonKind::Warrior));
    let point: u128 = VEIL_BOSS_TROOPS_PER_POINT.into();
    let first: u128 = VEIL_BOSS_POINTS_BASE.into() * point;
    let raised = boss(veil);
    assert_eq!(raised.points, VEIL_BOSS_POINTS_BASE);
    assert_eq!(guard_troops(veil, raised.site_id), first * 85 / 100 * RESOURCE_PRECISION);
    beat_beast(veil, 0, RING_TWO, 3 * point);
    assert_eq!(boss(veil), VeilBoss { points: VEIL_BOSS_POINTS_BASE + 3, ..raised });
    assert_eq!(guard_troops(veil, raised.site_id), (first + 3 * point) * 85 / 100 * RESOURCE_PRECISION);
}

#[test]
fn a_full_kingdom_army_with_its_strongest_blade_beats_a_boss_on_its_first_morning() {
    for kind in array![VeilBossKind::Hydra, VeilBossKind::Wyvern] {
        let veil = landed_before(1, Some(kind));
        super::deep_ticks::gift_relic(
            veil.expedition.d, veil.expedition.key, RelicKind::Blade, crate::rules::ATTRIBUTE_CAP, true,
        );
        assert_boss_falls_to_archers(veil, 10_000, TROOP_LIMIT_CONFIG.kingdom_deployment_cap.into());
    }
}

#[test]
fn archers_whose_first_strike_kills_a_boss_exactly_beat_it_through_its_shield_or_without() {
    for (kind, archers) in array![(VeilBossKind::Hydra, 33_334_u128), (VeilBossKind::Ammit, 36_667)] {
        assert_boss_falls_to_archers(landed_before(1, Some(kind)), 10_000, archers);
    }
}

#[test]
fn a_full_empire_army_beats_a_boss_grown_to_sixteen_points() {
    let veil = landed_before(1, Some(VeilBossKind::Hydra));
    beat_beast(veil, 0, RING_TWO, 6_000);
    assert_boss_falls_to_archers(veil, 16_000, TROOP_LIMIT_CONFIG.empire_deployment_cap.into());
}

#[test]
fn a_twin_that_alone_would_kill_every_foe_still_adds_its_share() {
    let veil = landed_before(1, Some(VeilBossKind::Hydra));
    let d = veil.expedition.d;
    wound_the_boss_beside_a_twin(d, veil.expedition.key, veil.home, veil.center, veil.now);
    swell(d, second_army(d, veil.home), crate::troops::TroopType::Knight, 4_000);
    let site_id = boss(veil).site_id;
    super::deep_sites::wound_beast(d, ResourceKey { entity_id: site_id, ..veil.home }, 1_000);
    fight(veil, site_id, out(veil.center, 0, 1), 2_100);
    assert!(site(veil, site_id).clear.is_some(), "the boss stands");
}

fn assert_boss_falls_to_archers(veil: Veil, troops: u128, archers: u128) {
    let (d, key) = (veil.expedition.d, veil.expedition.key);
    let raised = boss(veil);
    assert_eq!(guard_troops(veil, raised.site_id), troops * RESOURCE_PRECISION);
    swell(d, key, crate::troops::TroopType::Archer, archers);
    fight(veil, raised.site_id, out(veil.center, 0, 1), archers);
    assert_eq!(boss(veil), VeilBoss { beaten: true, ..raised });
    assert_eq!(army(d, key).troops.count, archers * RESOURCE_PRECISION);
}

#[test]
fn a_boss_lives_the_same_day_in_a_game_twelve_times_as_fast() {
    whole_day_at(12);
}

#[test]
fn first_ring_beasts_add_half_their_troops_and_the_rest_waits_for_the_next_point() {
    let veil = landed(1);
    let point: u128 = VEIL_BOSS_TROOPS_PER_POINT.into();
    let half = 3 * point * VEIL_BOSS_FIRST_RING_PERCENT.into() / 100;
    beat_beast(veil, 0, RING_ONE, 3 * point);
    assert_eq!((boss(veil).points, boss(veil).troops_counted), (11, 500 * RESOURCE_PRECISION));
    assert_eq!(half, 1_500);
    beat_beast(veil, 1, RING_ONE, point);
    assert_eq!((boss(veil).points, boss(veil).troops_counted), (12, 0));
    assert_eq!(guard_troops(veil, boss(veil).site_id), 12_000 * RESOURCE_PRECISION);
    assert_eq!(site(veil, boss(veil).site_id).initial_guard_count, 12_000 * RESOURCE_PRECISION);
}

#[test]
fn a_boss_stops_growing_at_its_last_point_and_pays_nothing_while_it_stands() {
    let veil = landed(1);
    let d = veil.expedition.d;
    let last: u128 = VEIL_BOSS_POINTS_LIMIT.into() * VEIL_BOSS_TROOPS_PER_POINT.into() * RESOURCE_PRECISION;
    let fragments = interact_with_state(d.games, || crate::logic::fragments::balance(veil.home.game_id, d.actor));
    for direction in array![0_u8, 1] {
        beat_beast(veil, direction, RING_TWO, 25_500);
        assert_eq!((boss(veil).points, boss(veil).troops_counted), (VEIL_BOSS_POINTS_LIMIT, 0));
        assert_eq!(guard_troops(veil, boss(veil).site_id), last);
    }
    assert_eq!(
        interact_with_state(d.games, || crate::logic::fragments::balance(veil.home.game_id, d.actor)), fragments,
    );
}

#[test]
fn an_army_may_pass_the_veil_unseen_and_the_boss_never_strikes_first() {
    let veil = landed(1);
    let d = veil.expedition.d;
    let game_id = veil.home.game_id;
    let key = veil.expedition.key;
    let raised = boss(veil);
    let follower = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: veil.home.entity_id, slot: 1 }),
    };
    let mut events = spy_events();
    let landing = army(d, key).coord;
    stand(d, key, out(veil.center, 0, 1));
    swell(d, key, army(d, key).troops.category, 100);
    explore(d, key, 1, Discovery::None, veil.now);
    stand(d, follower, landing);
    applied(d, game_id, enter(follower.explorer_id, 2), veil.now);
    assert_eq!(battles(ref events, d).len(), 0);
    assert_eq!(boss(veil), raised);
    assert_eq!(site(veil, raised.site_id).clear, None);
}

#[test]
fn a_second_army_landing_the_same_day_finds_the_same_boss() {
    let veil = landed(1);
    let d = veil.expedition.d;
    let raised = boss(veil);
    let again = world_test_support::tests::registrar::raise_guardian(d, veil.home, veil.center, veil.now);
    assert_eq!(again, raised.site_id);
    assert_eq!(boss(veil), raised);
}

#[test]
fn a_boss_that_falls_with_the_last_army_is_won_by_its_realm() {
    let veil = landed(1);
    let d = veil.expedition.d;
    let game_id = veil.home.game_id;
    let raised = boss(veil);
    let fragments = interact_with_state(d.games, || crate::logic::fragments::balance(game_id, d.actor));
    wound_the_boss_beside_a_twin(d, veil.expedition.key, veil.home, veil.center, veil.now);
    fight(veil, raised.site_id, out(veil.center, 0, 1), SMALL_ARMY);

    assert!(interact_with_state(d.games, || crate::logic::troops::explorer(veil.expedition.key)).is_none());
    assert_eq!(boss(veil), VeilBoss { beaten: true, ..raised });
    let paid = interact_with_state(d.games, || crate::logic::fragments::balance(game_id, d.actor)) - fragments;
    assert_eq!(paid, VEIL_BOSS_POINTS_BASE.into());
    assert_eq!(
        site(veil, raised.site_id).clear,
        Some(
            crate::expeditions::SiteClear {
                explorer_id: veil.expedition.key.explorer_id, home_id: veil.home.entity_id, reward: None,
            },
        ),
    );

    let next = second_army(d, veil.home);
    stand(d, next, out(veil.center, 0, 1));
    let before = army(d, next).troops;
    grant(d, veil.home, crate::troops::troop_resource(before.category, 0), 10 * RESOURCE_PRECISION);
    applied(d, game_id, recruit(next, raised.site_id, RESOURCE_PRECISION), veil.now);
    assert_eq!(army(d, next).troops.count, before.count + RESOURCE_PRECISION);
}

#[test]
fn the_six_kinds_come_once_each_and_the_client_reads_the_same_order() {
    let vectors = snforge_std::fs::read_txt(@snforge_std::fs::FileTrait::new("../fixtures/veil-boss-kinds.txt"));
    let mut row = vectors.span();
    let mut orders = array![];
    while !row.is_empty() {
        let seed = *row.pop_front().unwrap();
        let region: u32 = (*row.pop_front().unwrap()).try_into().unwrap();
        let mut order = array![];
        for day in 0_u64..12 {
            let kind = crate::veil_boss::kind_of_day(seed, region, day);
            let index: u32 = (*row.pop_front().unwrap()).try_into().unwrap();
            assert_eq!(kind, *VEIL_BOSS_KINDS.span().at(index));
            if day < 6 {
                for earlier in order.span() {
                    assert_ne!(*earlier, kind);
                }
                order.append(kind);
            } else {
                assert_eq!(kind, *order.at((day - 6).try_into().unwrap()));
            }
        }
        orders.append(order);
    }
    assert_eq!(orders.len(), 4);
    assert_ne!(orders.at(0), orders.at(1));
}

#[test]
fn every_order_of_the_six_kinds_can_be_drawn() {
    let first = crate::veil_boss::order_kinds(0);
    assert_eq!(*first.at(0), VeilBossKind::Hydra);
    let last = crate::veil_boss::order_kinds(719);
    assert_eq!(*last.at(0), VeilBossKind::Basilisk);
    assert_eq!(*last.at(5), VeilBossKind::Hydra);
}
