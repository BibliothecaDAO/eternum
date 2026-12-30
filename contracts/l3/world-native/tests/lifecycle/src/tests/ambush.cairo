use snforge_std::{EventSpyTrait, EventsFilterTrait, interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::resource_commands::{execute_in_game, grant, set_explorer_fixture};
use crate::boss_powers::{PowerEffects, PowerEffectsKey};
use crate::discovery::Discovery;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::{BattleEvent, Coord, ExplorerKey, RealmSlotKey, TroopType};
use crate::veil_boss::VeilBossKind;
use super::army_activity::{army, found, slot_army};
use super::boss_powers::{carried, effects, give_power};
use super::the_dark::{explore, found_guard, out, stand};

const NOW: u64 = FIXTURE_START + 600;
const RING_THREE: u32 = 13;
const RING_TWO: u32 = 8;
const LAST_LIT_TILE: u32 = 15;

#[derive(Copy, Drop)]
struct Scene {
    d: Deployment,
    key: ExplorerKey,
    home: ResourceKey,
    center: Coord,
}

fn scene(category: TroopType, count: u128) -> Scene {
    let (d, game_id) = super::aspects::setup_aspects(95);
    let home = ResourceKey { game_id, entity_id: found(d, game_id, 1) };
    let key = ExplorerKey {
        game_id, explorer_id: slot_army(d, RealmSlotKey { game_id, structure_id: home.entity_id, slot: 0 }),
    };
    let center = crate::expeditions::region_center(
        army(d, key).coord, interact_with_state(d.games, || crate::logic::settlement::spacing()),
    );
    swell(d, key, category, count);
    Scene { d, key, home, center }
}

pub fn swell(d: Deployment, key: ExplorerKey, category: TroopType, count: u128) {
    let mut troops = army(d, key);
    troops.troops.count = count * RESOURCE_PRECISION;
    troops.troops.category = category;
    set_explorer_fixture(d.games, key, troops);
    snforge_std::start_cheat_caller_address(d.games, d.games);
    crate::resources::IResourceOperationsDispatcherTrait::change_explorer_capacity(
        crate::resources::IResourceOperationsDispatcher { contract_address: d.games },
        ResourceKey { game_id: key.game_id, entity_id: key.explorer_id },
        count * RESOURCE_PRECISION,
        true,
        crate::commands::resource_context(world_test_support::tests::context(d.games, key.game_id)),
    );
    snforge_std::stop_cheat_caller_address(d.games);
    grant(
        d,
        ResourceKey { game_id: key.game_id, entity_id: troops.owner },
        crate::resources::WHEAT,
        count * crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_explore_wheat_cost.into(),
    );
}

fn uncover(scene: Scene, distance: u32, find: Discovery) -> (Coord, Coord) {
    let origin = out(scene.center, 0, distance);
    stand(scene.d, scene.key, origin);
    explore(scene.d, scene.key, 0, find, NOW);
    (origin, out(scene.center, 0, distance + 1))
}

fn site_at(scene: Scene, coord: Coord) -> Option<u64> {
    interact_with_state(
        scene.d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(scene.key.game_id, coord)),
    )
        .map(|occupant| occupant.entity_id)
}

fn guard_left(scene: Scene, site: u64) -> u128 {
    interact_with_state(
        scene.d.games,
        || crate::logic::guards::guard(
            crate::guards::GuardKey { game_id: scene.key.game_id, structure_id: site, slot: 0 },
        ),
    )
        .troops
        .count
        / RESOURCE_PRECISION
}

fn bar(scene: Scene) -> crate::troops::RealmSlot {
    let key = RealmSlotKey { game_id: scene.key.game_id, structure_id: scene.home.entity_id, slot: 0 };
    interact_with_state(scene.d.games, || crate::logic::slot_rows::read(key).unwrap())
}

pub fn battles(ref events: snforge_std::EventSpy, d: Deployment) -> Array<BattleEvent> {
    let mut battles = array![];
    for (_, event) in events.get_events().emitted_by(d.games).events {
        let keys = event.keys.span();
        for prefix in 0..keys.len() {
            if *keys.at(prefix) == selector!("BattleEvent") {
                let mut fields = keys.slice(prefix + 1, keys.len() - prefix - 1);
                let mut data = event.data.span();
                battles.append(starknet::Event::deserialize(ref fields, ref data).unwrap());
                break;
            }
        }
    }
    battles
}

fn third(strength: u128) -> u128 {
    (2 * strength + 3) / 6
}

fn assert_spent_the_new_tile_only(scene: Scene) {
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    assert_eq!(bar(scene).stamina.amount, (stamina.stamina_knight_max - stamina.stamina_explore_stamina_cost).into());
}

#[test]
fn a_ranged_foe_of_the_third_ring_strikes_first_dies_and_leaves_its_site_taken_and_paid() {
    let scene = scene(TroopType::Knight, 25_000);
    let mut events = spy_events();
    let essence = interact_with_state(
        scene.d.games, || crate::logic::resources::balance(scene.home, crate::resources::ESSENCE),
    );
    let (origin, tile) = uncover(scene, RING_THREE, Discovery::Rift);

    let battles = battles(ref events, scene.d);
    assert_eq!(battles.len(), 1);
    let battle = battles.at(0);
    let site = ResourceKey { game_id: scene.key.game_id, entity_id: *battle.attacker_id };
    let foe = *battle.attacker.before / RESOURCE_PRECISION;
    assert!(foe >= 3_600 && foe <= 4_400, "a third ring foe is 4,000, 10% more or less");
    let lost = (2 * foe * 80 + 300) / 600;
    assert!(lost >= 960 && lost <= 1_174);

    let left = army(scene.d, scene.key);
    assert_eq!(left.troops.count, (25_000 - lost) * RESOURCE_PRECISION);
    assert_eq!(left.coord, origin);
    assert_spent_the_new_tile_only(scene);
    assert_eq!(guard_left(scene, site.entity_id), 0);
    assert_eq!(site_at(scene, tile), None);

    let clear = interact_with_state(scene.d.games, || crate::logic::expeditions::expedition_site(site))
        .unwrap()
        .clear
        .unwrap();
    assert_eq!((clear.explorer_id, clear.home_id), (scene.key.explorer_id, scene.home.entity_id));
    let paid = clear.reward.unwrap();
    assert_eq!(paid.resource_type, crate::resources::ESSENCE);
    assert!(paid.amount != 0);
    let after = interact_with_state(
        scene.d.games, || crate::logic::resources::balance(scene.home, crate::resources::ESSENCE),
    );
    assert!(after >= essence + paid.amount, "the site's pay reaches the home");

    assert_eq!(*battle.attacker_owner, 0);
    assert_eq!(*battle.attacker.player, 0.try_into().unwrap());
    assert_eq!(*battle.attacker.after, 0);
    assert_eq!((*battle.defender_id, *battle.defender_owner), (scene.key.explorer_id, scene.home.entity_id));
    assert_eq!(*battle.defender.player, scene.d.actor);
    assert_eq!(*battle.defender.before, 25_000 * RESOURCE_PRECISION);
    assert_eq!(*battle.defender.after, left.troops.count);
    assert_eq!(*battle.winner_id, scene.home.entity_id);
    assert_eq!(*battle.coord, tile);
    assert_eq!(
        interact_with_state(scene.d.games, || crate::logic::army_combat::read(scene.key).unwrap()).last_target, 0,
    );
}

fn assert_waits_at_full_size(distance: u32, find: Discovery) {
    let scene = scene(TroopType::Knight, 25_000);
    let mut events = spy_events();
    let (origin, tile) = uncover(scene, distance, find);
    assert_eq!(battles(ref events, scene.d).len(), 0);
    let left = army(scene.d, scene.key);
    assert_eq!((left.troops.count, left.coord), (25_000 * RESOURCE_PRECISION, origin));
    assert_spent_the_new_tile_only(scene);
    assert_eq!(guard_left(scene, site_at(scene, tile).unwrap()), found_guard(scene.d, scene.key.game_id, tile));
}

#[test]
fn a_ranged_foe_of_the_second_ring_waits_at_full_size() {
    assert_waits_at_full_size(RING_TWO, Discovery::Rift);
}

#[test]
fn a_melee_foe_of_the_third_ring_waits_at_full_size() {
    assert_waits_at_full_size(RING_THREE, Discovery::Camp);
}

#[test]
fn a_melee_foe_of_the_dark_strikes_first_and_lives_on_its_tile_until_the_army_attacks_it() {
    let scene = scene(TroopType::Knight, 25_000);
    let (origin, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
    let foe = found_guard(scene.d, scene.key.game_id, tile);
    assert!(foe >= 7_200 && foe <= 8_800, "the first Dark foe is 8,000, 10% more or less");
    let left = army(scene.d, scene.key);
    assert_eq!(left.troops.count, (25_000 - third(foe)) * RESOURCE_PRECISION);
    assert_eq!(left.coord, origin);
    assert_spent_the_new_tile_only(scene);
    let site = site_at(scene, tile).unwrap();
    let killed = (2 * (75_000 - foe) + 9) / 18;
    assert!(killed < foe);
    assert_eq!(guard_left(scene, site), foe - killed);

    let strike = crate::commands::Battle { attacker_id: scene.key.explorer_id, defender_id: site };
    assert!(execute_in_game(scene.d, scene.key.game_id, crate::commands::Command::BattleGuard(strike), NOW));
    assert_eq!(guard_left(scene, site), 0);
}

#[test]
fn ambushed_archers_lose_their_first_strike() {
    let scene = scene(TroopType::Archer, 25_000);
    let (_, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
    let foe = found_guard(scene.d, scene.key.game_id, tile);
    assert_eq!(army(scene.d, scene.key).troops.count, (25_000 - third(foe)) * RESOURCE_PRECISION);
    let killed = (2 * (75_000 - foe) * 80 + 900) / 1_800;
    assert!(killed < foe);
    assert_eq!(guard_left(scene, site_at(scene, tile).unwrap()), foe - killed);
}

#[test]
fn an_army_too_small_to_live_through_the_ambush_falls_and_the_foe_stays() {
    let scene = scene(TroopType::Knight, 1_000);
    let mut events = spy_events();
    let (origin, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
    assert_eq!(interact_with_state(scene.d.games, || crate::logic::troops::explorer(scene.key)).is_none(), true);
    assert_eq!(site_at(scene, origin), None);
    let site = site_at(scene, tile).unwrap();
    assert_eq!(guard_left(scene, site), found_guard(scene.d, scene.key.game_id, tile));
    let slot = bar(scene);
    assert_eq!((slot.explorer_id, slot.stamina.amount), (0, 0));
    let battles = battles(ref events, scene.d);
    assert_eq!(battles.len(), 1);
    assert_eq!((*battles.at(0).winner_id, *battles.at(0).defender.after), (site, 0));
}

#[test]
fn a_shrine_a_well_and_an_empty_tile_start_no_fight() {
    for find in array![Discovery::None, Discovery::Shrine, Discovery::Well] {
        let scene = scene(TroopType::Knight, 25_000);
        interact_with_state(
            scene.d.games,
            || crate::logic::research::write(
                scene.home, crate::research::LORE_RESEARCH, crate::research::LORE_SHRINES.into(),
            ),
        );
        let mut events = spy_events();
        uncover(scene, RING_THREE, find);
        assert_eq!(battles(ref events, scene.d).len(), 0);
        assert_eq!(army(scene.d, scene.key).troops.count, 25_000 * RESOURCE_PRECISION);
    }
}

#[test]
fn a_spire_starts_no_fight() {
    let scene = scene(TroopType::Knight, 25_000);
    interact_with_state(
        scene.d.games,
        || crate::logic::research::write(
            scene.home, crate::research::LORE_RESEARCH, crate::research::LORE_SPIRES.into(),
        ),
    );
    stand(scene.d, scene.key, out(scene.center, 0, RING_THREE));
    let mut events = spy_events();
    assert!(
        world_test_support::tests::registrar::explore_with_root(
            scene.d,
            scene.key.game_id,
            scene.key.explorer_id,
            super::expedition_spires::root_for_spire(scene.key.game_id),
            NOW,
        ),
    );
    let tile = out(scene.center, 0, RING_THREE + 1);
    let occupant = interact_with_state(
        scene.d.games, || crate::logic::map::occupancy(crate::geometry::tile_key(scene.key.game_id, tile)),
    )
        .unwrap();
    assert_eq!(occupant.category, crate::taxonomy::SPIRE_OCCUPIER);
    assert_eq!(battles(ref events, scene.d).len(), 0);
    assert_eq!(army(scene.d, scene.key).troops.count, 25_000 * RESOURCE_PRECISION);
}

#[test]
fn an_ambushed_army_that_lives_leaves_its_venom_on_the_foe() {
    let scene = scene(TroopType::Knight, 20_000);
    give_power(scene.d, scene.key, VeilBossKind::Hydra, 10, true);
    let (_, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
    let foe = found_guard(scene.d, scene.key.game_id, tile);
    let site = site_at(scene, tile).unwrap();
    assert_eq!(army(scene.d, scene.key).troops.count, (20_000 - third(foe)) * RESOURCE_PRECISION);
    assert_eq!(guard_left(scene, site), foe - (2 * (60_000 - foe) + 9) / 18);
    let interval = crate::tests::context(scene.d.games, scene.key.game_id)
        .rules
        .unbox()
        .tick_config
        .armies_tick_in_seconds;
    assert_eq!(
        carried(scene.d, PowerEffectsKey { game_id: scene.key.game_id, entity_id: site, slot: 0 }),
        PowerEffects { venom: 10, venom_tick: NOW / interval, ..Default::default() },
    );
    assert_eq!(effects(scene.d, scene.key), Default::default());
}

#[test]
fn a_shield_takes_an_ambush_and_the_army_answers_with_all_its_troops() {
    let scene = scene(TroopType::Knight, 20_000);
    give_power(scene.d, scene.key, VeilBossKind::Ammit, 30, true);
    interact_with_state(
        scene.d.games,
        || crate::logic::boss_powers::fill_army_shield(scene.key, scene.home.entity_id, 20_000 * RESOURCE_PRECISION),
    );
    let (_, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
    let foe = found_guard(scene.d, scene.key.game_id, tile);
    assert_eq!(army(scene.d, scene.key).troops.count, 20_000 * RESOURCE_PRECISION);
    assert_eq!(effects(scene.d, scene.key).shield, (6_000 - third(foe)) * RESOURCE_PRECISION);
    assert_eq!(guard_left(scene, site_at(scene, tile).unwrap()), foe - 6_667);
}
