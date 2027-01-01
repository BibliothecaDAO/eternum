use snforge_std::{EventSpyTrait, EventsFilterTrait, interact_with_state, spy_events};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::resource_commands::{grant, set_explorer_fixture};
use crate::boss_powers::PowerEffectsKey;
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

fn fifth(strength: u128) -> u128 {
    (strength + 2) / 5
}

fn assert_spent_the_new_tile_only(scene: Scene) {
    let stamina = crate::balance::rules::TROOP_STAMINA_CONFIG;
    assert_eq!(bar(scene).stamina.amount, (stamina.stamina_knight_max - stamina.stamina_explore_stamina_cost).into());
}

fn ranged_ambush(distance: u32, low: u128, high: u128) {
    let scene = scene(TroopType::Knight, 25_000);
    let mut events = spy_events();
    let (origin, tile) = uncover(scene, distance, Discovery::Rift);

    let battles = battles(ref events, scene.d);
    assert_eq!(battles.len(), 1);
    let battle = battles.at(0);
    let site = ResourceKey { game_id: scene.key.game_id, entity_id: *battle.attacker_id };
    let foe = *battle.attacker.before / RESOURCE_PRECISION;
    let lost = fifth(foe);
    assert!(lost >= low && lost <= high);

    let left = army(scene.d, scene.key);
    assert_eq!(left.troops.count, (25_000 - lost) * RESOURCE_PRECISION);
    assert_eq!(left.coord, origin);
    assert_spent_the_new_tile_only(scene);
    assert_eq!(guard_left(scene, site.entity_id), *battle.attacker.before);
    assert_eq!(site_at(scene, tile), Some(site.entity_id));
    let row = interact_with_state(scene.d.games, || crate::logic::expeditions::expedition_site(site)).unwrap();
    assert!(row.clear.is_none());

    assert_eq!(*battle.attacker_owner, 0);
    assert_eq!(*battle.attacker.player, 0.try_into().unwrap());
    assert_eq!(*battle.attacker.after, *battle.attacker.before);
    assert_eq!((*battle.defender_id, *battle.defender_owner), (scene.key.explorer_id, scene.home.entity_id));
    assert_eq!(*battle.defender.player, scene.d.actor);
    assert_eq!(*battle.defender.before, 25_000 * RESOURCE_PRECISION);
    assert_eq!(*battle.defender.after, left.troops.count);
    assert_eq!(*battle.winner_id, 0);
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
fn only_archers_ambush_outside_the_dark() {
    assert_waits_at_full_size(2, Discovery::Camp);
    assert_waits_at_full_size(RING_TWO, Discovery::Camp);
    ranged_ambush(RING_TWO, 360, 440);
    ranged_ambush(RING_THREE, 720, 880);
}

#[test]
fn a_melee_ambush_in_the_dark_resolves_before_the_army_moves() {
    for category in array![TroopType::Knight, TroopType::Archer] {
        let scene = scene(category, 25_000);
        let mut events = spy_events();
        let (origin, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
        let fights = battles(ref events, scene.d);
        assert_eq!(fights.len(), 1);
        let foe = *fights.at(0).attacker.before / RESOURCE_PRECISION;
        assert!(foe >= 7_200 && foe <= 8_800);
        let left = army(scene.d, scene.key);
        assert_eq!(left.troops.count, (25_000 - fifth(foe)) * RESOURCE_PRECISION);
        assert_eq!(left.coord, origin);
        assert_spent_the_new_tile_only(scene);
        assert_eq!(site_at(scene, tile), Some(*fights.at(0).attacker_id));
        assert_eq!(*fights.at(0).attacker.after, *fights.at(0).attacker.before);
    }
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
fn small_scout_armies_cannot_answer_even_with_venom() {
    for count in array![100_u128, 200, 300] {
        let scene = scene(TroopType::Paladin, count);
        give_power(scene.d, scene.key, VeilBossKind::Hydra, 10, true);
        let (_, tile) = uncover(scene, RING_TWO, Discovery::Rift);
        let site = site_at(scene, tile).unwrap();
        assert_eq!(guard_left(scene, site), found_guard(scene.d, scene.key.game_id, tile));
        assert_eq!(
            carried(scene.d, PowerEffectsKey { game_id: scene.key.game_id, entity_id: site, slot: 0 }),
            Default::default(),
        );
        assert!(interact_with_state(scene.d.games, || crate::logic::troops::explorer(scene.key)).is_none());
    }
}

#[test]
fn a_shield_takes_an_ambush_without_a_reply() {
    let scene = scene(TroopType::Knight, 25_000);
    give_power(scene.d, scene.key, VeilBossKind::Ammit, 30, true);
    interact_with_state(
        scene.d.games,
        || crate::logic::boss_powers::fill_army_shield(scene.key, scene.home.entity_id, 25_000 * RESOURCE_PRECISION),
    );
    let mut events = spy_events();
    let (_, tile) = uncover(scene, LAST_LIT_TILE, Discovery::Camp);
    let fights = battles(ref events, scene.d);
    let foe = *fights.at(0).attacker.before / RESOURCE_PRECISION;
    assert_eq!(army(scene.d, scene.key).troops.count, 25_000 * RESOURCE_PRECISION);
    assert_eq!(effects(scene.d, scene.key).shield, (1_875 - fifth(foe)) * RESOURCE_PRECISION);
    assert_eq!(site_at(scene, tile), Some(*fights.at(0).attacker_id));
}

#[test]
fn ranged_guards_ambush_in_every_ring_except_the_boss_and_the_deep() {
    let scene = scene(TroopType::Knight, 1_000);
    interact_with_state(
        scene.d.games,
        || {
            let spacing = crate::logic::settlement::spacing();
            for depth in 0_u32..4 {
                let center = Coord { y: scene.center.y + spacing * depth, ..scene.center };
                for distance in array![1_u32, 6, 11, 16] {
                    let tile = out(center, 0, distance);
                    assert_eq!(crate::logic::expeditions::ambushes(tile, TroopType::Archer), depth != 3);
                    assert_eq!(
                        crate::logic::expeditions::ambushes(tile, TroopType::Knight), depth != 3 && distance == 16,
                    );
                }
                if depth == 1 {
                    assert!(!crate::logic::expeditions::ambushes(center, TroopType::Archer));
                }
            }
        },
    );
}
