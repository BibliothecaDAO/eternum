use snforge_std::interact_with_state;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::play_fixture::{FIXTURE_START, create_game, fixture_params};
use world_test_support::tests::registrar::CreateGameParams;
use world_test_support::tests::resource_commands::{execute_in_game, set_explorer_fixture};
use world_test_support::tests::{Deployment, deploy_player};
use crate::commands::{Command, CreateExplorer};
use crate::troops::{ExplorerKey, ExplorerTroops, TroopSlotKey};

pub fn found(d: Deployment, game_id: u32, aspect: u8) -> u64 {
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::SettleSeason(
                crate::realms::SettleSeason {
                    selected_realm: None, order: Some(world_test_support::tests::registrar::aspect_order(aspect)),
                },
            ),
            FIXTURE_START,
        ),
    );
    world_test_support::tests::play_fixture::deploy_home_troops(d, game_id, FIXTURE_START).entity_id
}

pub fn player(d: Deployment, salt: felt252) -> Deployment {
    let actor = deploy_player(d.games, salt);
    Deployment { actor, ..d }
}

pub fn muster(home: u64, slot: u8, direction: u8, count: u128) -> Command {
    Command::CreateExplorer(
        CreateExplorer {
            structure_id: home, slot, direction, category: 0, tier: 0, amount: count * crate::rules::RESOURCE_PRECISION,
        },
    )
}

fn active(d: Deployment, game_id: u32, aspect: u8, day: u64) -> u32 {
    interact_with_state(d.games, || crate::state::read().troops.aspect_activity.read((game_id, aspect, day)))
}

pub fn slot_army(d: Deployment, key: TroopSlotKey) -> u64 {
    interact_with_state(d.games, || crate::logic::army_slot_storage::read(key).unwrap().explorer_id)
}

#[test]
fn activity_counts_a_home_once_across_slot_choice_refusal_removal_and_reuse() {
    let (d, game_id) = super::aspects::setup_aspects(71);
    let home = found(d, game_id, 1);
    assert_eq!(active(d, game_id, 1, 0), 1);
    assert!(
        execute_in_game(
            d,
            game_id,
            world_test_support::tests::building_commands::create(
                crate::resources::ResourceKey { game_id, entity_id: home }, crate::research::BARRACKS,
            ),
            FIXTURE_START,
        ),
    );
    world_test_support::tests::play_fixture::grant_army_slots(
        d, crate::resources::ResourceKey { game_id, entity_id: home }, 0, 3,
    );
    assert!(execute_in_game(d, game_id, muster(home, 2, 2, 1), FIXTURE_START + 120));
    let key = TroopSlotKey { game_id, structure_id: home, category: 0, slot: 2 };
    let first = slot_army(d, key);
    assert_eq!(active(d, game_id, 1, 0), 1);
    assert!(!execute_in_game(d, game_id, muster(home, 2, 3, 1), FIXTURE_START + 121));
    assert_eq!(slot_army(d, key), first);
    assert_eq!(active(d, game_id, 1, 0), 1);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(first)),
            FIXTURE_START + 122,
        ),
    );
    assert!(execute_in_game(d, game_id, muster(home, 2, 2, 1), FIXTURE_START + 123));
    let replacement = slot_army(d, key);
    assert_ne!(replacement, first);
    let starting = slot_army(d, TroopSlotKey { slot: 0, ..key });
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(starting)),
            FIXTURE_START + 124,
        ),
    );
    assert!(execute_in_game(d, game_id, muster(home, 0, 0, 1), FIXTURE_START + 124));
    assert_eq!(active(d, game_id, 1, 0), 1);

    let tomorrow = interact_with_state(
        d.games,
        || {
            let context = crate::tests::context(d.games, game_id);
            crate::days::day_of(context.game.unbox(), context.rules.unbox().day_unit_seconds, FIXTURE_START).end
        },
    );
    assert!(execute_in_game(d, game_id, muster(home, 0, 0, 1), tomorrow));
    assert_eq!(active(d, game_id, 1, 0), 1);
    assert_eq!(active(d, game_id, 1, 1), 1);
    assert!(
        interact_with_state(
            d.games, || {
                crate::logic::troops::explorer(ExplorerKey { game_id, explorer_id: replacement })
            },
        )
            .is_none(),
    );
}

#[test]
fn activity_separates_homes_aspects_and_games() {
    let (d, game_id) = super::aspects::setup_aspects(72);
    for (salt, aspect, expected) in array![(7201, 1_u8, 1_u32), (7202, 1, 2), (7203, 2, 1)] {
        let member = player(d, salt);
        found(member, game_id, aspect);
        assert_eq!(active(d, game_id, aspect, 0), expected);
    }
    assert_eq!(active(d, game_id, 1, 0), 2);
    assert_eq!(active(d, game_id, 2, 0), 1);
    assert_eq!(active(d, game_id, 3, 0), 0);
    let other_game = create_game(d.games, CreateGameParams { seed: 73, ..fixture_params('activity other') });
    found(d, other_game, 1);
    assert_eq!(active(d, other_game, 1, 0), 1);
    assert_eq!(active(d, game_id, 1, 0), 2);
}

#[test]
fn an_army_in_a_slot_the_old_code_wrote_moves_to_its_troop_slot_once_and_keeps_it() {
    let (d, game_id) = super::aspects::setup_aspects(77);
    let home = found(d, game_id, 1);
    let structure = crate::resources::ResourceKey { game_id, entity_id: home };
    let barracks = world_test_support::tests::building_commands::create(structure, crate::research::BARRACKS);
    assert!(execute_in_game(d, game_id, barracks, FIXTURE_START));
    world_test_support::tests::play_fixture::grant_army_slots(d, structure, 0, 3);
    assert!(execute_in_game(d, game_id, muster(home, 2, 2, 1), FIXTURE_START + 120));
    let typed = TroopSlotKey { game_id, structure_id: home, category: 0, slot: 2 };
    let key = ExplorerKey { game_id, explorer_id: slot_army(d, typed) };
    let day = (game_id, home, interact_with_state(d.games, || crate::logic::army_days::require(key)), 2_u8);
    let written = interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            let record = state.troops.troop_slots.read((game_id, home, 0, 2));
            state.troops.troop_slots.write((game_id, home, 0, 2), Default::default());
            state.troops.slots.write(day, record);
            record.value
        },
    );

    assert!(!execute_in_game(d, game_id, muster(home, 2, 3, 1), FIXTURE_START + 121));
    for _ in 0..2_u8 {
        interact_with_state(
            d.games, || crate::logic::army_slots::resolve(key, crate::logic::troops::explorer(key).unwrap(), None),
        );
        assert_eq!(interact_with_state(d.games, || crate::logic::army_slot_storage::read(typed)), Some(written));
        assert!(!interact_with_state(d.games, || crate::state::read().troops.slots.read(day).initialized));
    }
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(key.explorer_id)),
            FIXTURE_START + 122,
        ),
    );
    assert_eq!(slot_army(d, typed), 0);
    assert!(execute_in_game(d, game_id, muster(home, 2, 2, 1), FIXTURE_START + 123));
}

pub fn army(d: Deployment, key: ExplorerKey) -> ExplorerTroops {
    interact_with_state(d.games, || crate::logic::troops::explorer(key).unwrap())
}

fn combat_at(d: Deployment, key: ExplorerKey) -> crate::combat::ArmyCombat {
    interact_with_state(d.games, || crate::logic::army_combat::read(key).unwrap())
}


#[test]
fn successful_attacks_record_their_target_and_refusals_preserve_it() {
    let (d, game_id) = super::aspects::setup_aspects(82);
    let rival = player(d, 8201);
    let attacker = super::deep_sites::deployed(d, game_id, 1, 1000);
    let guard = super::deep_sites::deployed(rival, game_id, 2, 1000);
    let target = super::deep_sites::site(d, game_id, crate::rules::DEEP_MINE);
    super::deep_sites::seize(rival, guard, target, 0);
    super::deep_sites::beside(d, attacker, target, 1);
    super::deep_sites::applied(d, game_id, super::deep_sites::fight(attacker, target), FIXTURE_START);
    assert_eq!(combat_at(d, attacker), crate::combat::ArmyCombat { last_target: target.entity_id });
    let before = army(d, attacker);
    set_explorer_fixture(
        d.games,
        attacker,
        ExplorerTroops {
            troops: crate::troops::Troops {
                stamina: crate::troops::Stamina {
                    amount: 0, settled_at: FIXTURE_START.try_into().unwrap(), remainder: 0,
                }
                    .into(),
                ..before.troops,
            },
            ..before,
        },
    );
    let tired = army(d, attacker);
    assert!(!execute_in_game(d, game_id, super::deep_sites::fight(attacker, target), FIXTURE_START));
    assert_eq!(combat_at(d, attacker).last_target, target.entity_id);
    assert_eq!(army(d, attacker), tired);
}

#[test]
fn a_dying_army_leaves_its_home_producing_and_its_other_armies_in_order() {
    let (d, game_id) = super::aspects::setup_aspects(76);
    let home = found(d, game_id, 1);
    let structure = crate::resources::ResourceKey { game_id, entity_id: home };
    let barracks = world_test_support::tests::building_commands::create(structure, crate::research::BARRACKS);
    assert!(execute_in_game(d, game_id, barracks, FIXTURE_START));
    let farm = crate::buildings::CreateBuilding {
        structure_id: home, directions: array![1_u8].span(), category: crate::research::FARM, use_simple: true,
    };
    assert!(execute_in_game(d, game_id, Command::CreateBuilding(farm), FIXTURE_START));
    world_test_support::tests::play_fixture::grant_army_slots(d, structure, 0, 3);
    assert!(execute_in_game(d, game_id, muster(home, 2, 2, 1), FIXTURE_START + 120));
    let armies = interact_with_state(d.games, || crate::logic::troops::home_armies(structure));
    assert_eq!(armies.len(), 3);
    let producing = productions(d, structure);
    let mut buildings: u8 = 0;
    for production in producing {
        buildings += *production.building_count;
    }
    assert!(buildings != 0, "the farm produces");
    let dying = ExplorerKey { game_id, explorer_id: *armies.at(1) };
    kill(d, game_id, dying);
    let survivors = interact_with_state(d.games, || crate::logic::troops::home_armies(structure));
    assert_eq!(survivors, array![*armies.at(0), *armies.at(2)].span());
    assert_eq!(productions(d, structure), producing);
    let left = interact_with_state(
        d.games,
        || {
            let state = crate::state::read();
            let mut left = array![];
            for resource_type in 1_u8..59 {
                left.append(state.resources.productions.read((game_id, dying.explorer_id, resource_type)));
            }
            left
        },
    );
    for production in left.span() {
        assert_eq!(*production, Default::default());
    }
}

fn kill(d: Deployment, game_id: u32, key: ExplorerKey) {
    let context = world_test_support::tests::context(d.games, game_id);
    interact_with_state(
        d.games,
        || {
            let army = crate::logic::army_slots::resolve(key, crate::logic::troops::explorer(key).unwrap(), None);
            let dead = ExplorerTroops { troops: crate::troops::Troops { count: 0, ..army.troops }, ..army };
            crate::troops::IBattleResolutionDispatcherTrait::finish_battle(
                crate::logic::combat::combat_troops(game_id),
                key,
                dead,
                army.troops.count,
                crate::commands::action_context(context),
            );
        },
    );
}

fn productions(d: Deployment, key: crate::resources::ResourceKey) -> Span<crate::resources::Production> {
    interact_with_state(
        d.games,
        || {
            let mut rows = array![];
            for resource_type in 1_u8..59 {
                if crate::resources::has_production(resource_type) {
                    rows.append(crate::logic::resources::production(key, resource_type));
                }
            }
            rows.span()
        },
    )
}
