use snforge_std::interact_with_state;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::entry::{
    EventSpyTrait, EventsFilterTrait, IHomeGrantsSafeDispatcherTrait, ISettlementEntrySafeDispatcherTrait,
};
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::resource_commands::execute_in_game;
use crate::commands::Command;
use crate::entry::{IResourceContextDispatcherTrait, IResourceContextLibraryDispatcher};
use crate::quests::{IQuestProgressDispatcherTrait, IQuestProgressLibraryDispatcher};
use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};

fn quest_game() -> (Deployment, u32) {
    super::aspects::setup_aspects(5)
}

fn observe(d: Deployment, home: ResourceKey, kind: u8, amount: u128) {
    interact_with_state(
        d.games,
        || {
            IQuestProgressLibraryDispatcher {
                class_hash: crate::logic::release::class_of(home.game_id, crate::slots::BRIDGE),
            }
                .record_quest_progress(home, kind, amount, FIXTURE_START);
        },
    );
}

#[test]
fn progress_observations_freeze_completion_and_the_player_collects_only_once() {
    let (d, game_id) = quest_game();
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::SettleSeason(
                crate::realms::SettleSeason {
                    selected_realm: None, order: Some(world_test_support::tests::registrar::aspect_order(1)),
                },
            ),
            FIXTURE_START,
        ),
    );
    let home = ResourceKey {
        game_id, entity_id: interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, d.actor)),
    };
    assert_eq!(crate::quests::daily_quest(5, 0), crate::quests::REVEALS);
    let claim = Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 });
    assert!(!execute_in_game(d, game_id, claim, FIXTURE_START));
    observe(d, home, crate::quests::HUNT, 99);
    observe(d, home, crate::quests::REVEALS, 14);
    interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::logic::quests::read(home, 0), crate::quests::QuestProgress { progress: 14, completed_level: 0 },
            );
        },
    );
    assert!(!execute_in_game(d, game_id, claim, FIXTURE_START));
    observe(d, home, crate::quests::REVEALS, 1);
    observe(d, home, crate::quests::REVEALS, 100);
    let (labor_before, essence_before) = interact_with_state(
        d.games,
        || (
            crate::logic::resources::balance(home, crate::resources::LABOR),
            crate::logic::resources::balance(home, crate::resources::ESSENCE),
        ),
    );
    assert!(execute_in_game(d, game_id, claim, FIXTURE_START));
    assert!(execute_in_game(d, game_id, claim, FIXTURE_START));
    interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::logic::quests::read(home, 0), crate::quests::QuestProgress { progress: 15, completed_level: 1 },
            );
            assert_eq!(
                crate::logic::resources::balance(home, crate::resources::LABOR),
                labor_before + 1000 * crate::rules::RESOURCE_PRECISION,
            );
            assert_eq!(
                crate::logic::resources::balance(home, crate::resources::ESSENCE),
                essence_before + 1000 * crate::rules::RESOURCE_PRECISION,
            );
            assert_eq!(
                crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 0)),
                Some((d.actor, 1000 * crate::rules::RESOURCE_PRECISION, 1000 * crate::rules::RESOURCE_PRECISION)),
            );
        },
    );
    let (actor, account_class) = world_test_support::tests::deploy_player(777, world_test_support::tests::GUARDIAN);
    let stranger = Deployment { actor, account_class, ..d };
    assert!(!execute_in_game(stranger, game_id, claim, FIXTURE_START));
    assert!(
        !execute_in_game(
            d,
            game_id,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 1 }),
            FIXTURE_START,
        ),
    );
}

fn held_realm() -> world_test_support::tests::entry::EntryEntitlement {
    world_test_support::tests::entry::EntryEntitlement {
        realm_id: 1, metadata_1: 0, metadata_2: 0, metadata_3: 0, pass_kind: crate::settlement::HELD_REALM_KIND,
    }
}

#[feature("safe_dispatcher")]
fn register(d: Deployment, game_id: u32, entitlement: world_test_support::tests::entry::EntryEntitlement) {
    snforge_std::start_cheat_caller_address(d.games, world_test_support::tests::authority());
    world_test_support::tests::entry::ledger(d)
        .register_entitlement(world_test_support::tests::entry::EntryKey { game_id, owner: d.actor }, entitlement)
        .unwrap();
    snforge_std::stop_cheat_caller_address(d.games);
}

fn deep_paid_to(d: Deployment, game_id: u32, now: u64) {
    interact_with_state(
        d.games,
        || {
            let tick = now / crate::clock::armies_tick_seconds(crate::logic::game::game(game_id));
            crate::state::write().deep.paid_tick.write(game_id, Some(tick));
        },
    );
}

#[feature("safe_dispatcher")]
fn grant_seal(d: Deployment, game_id: u32, account: starknet::ContractAddress) -> bool {
    snforge_std::start_cheat_caller_address(d.games, world_test_support::tests::authority());
    let granted = world_test_support::tests::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .grant_seal(game_id, account)
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    granted
}

fn quest_labor(
    d: Deployment, game_id: u32, entitlement: Option<world_test_support::tests::entry::EntryEntitlement>, seal: bool,
) -> u128 {
    if let Some(entitlement) = entitlement {
        register(d, game_id, entitlement);
    }
    if seal {
        assert!(grant_seal(d, game_id, d.actor));
    }
    let held = entitlement.map(|source| source.pass_kind == crate::settlement::HELD_REALM_KIND) == Some(true);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::SettleSeason(
                crate::realms::SettleSeason {
                    selected_realm: None,
                    order: if held {
                        None
                    } else {
                        Some(world_test_support::tests::registrar::aspect_order(1))
                    },
                },
            ),
            FIXTURE_START,
        ),
    );
    let home = ResourceKey {
        game_id, entity_id: interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, d.actor)),
    };
    observe(d, home, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    let (_, labor, essence) = interact_with_state(
        d.games, || crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 0)).unwrap(),
    );
    assert_eq!(essence, 1000 * crate::rules::RESOURCE_PRECISION);
    labor / crate::rules::RESOURCE_PRECISION
}

#[test]
fn a_seal_or_a_held_realm_pays_the_labor_bonus() {
    let (d, game_id) = quest_game();
    assert_eq!(quest_labor(d, game_id, None, true), 1500);
    let (d, game_id) = quest_game();
    assert_eq!(quest_labor(d, game_id, Some(held_realm()), false), 1500);
    let (d, game_id) = quest_game();
    assert_eq!(quest_labor(d, game_id, None, false), 1000);
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_ledger_operator_grants_one_seal_an_account_while_the_game_runs() {
    let (d, game_id) = quest_game();
    let grants = world_test_support::tests::entry::IHomeGrantsSafeDispatcher { contract_address: d.games };
    snforge_std::start_cheat_caller_address(d.games, d.actor);
    assert!(grants.grant_seal(game_id, d.actor).is_err());
    snforge_std::stop_cheat_caller_address(d.games);
    assert!(!grant_seal(d, game_id, 0.try_into().unwrap()));
    assert!(!grant_seal(d, game_id + 1, d.actor));
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 40);
    let mut spy = snforge_std::spy_events();
    assert!(grant_seal(d, game_id, d.actor));
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 100);
    assert!(grant_seal(d, game_id, d.actor));
    let mut rows = array![];
    for (_, event) in spy.get_events().emitted_by(d.games).events {
        if *event.keys.at(event.keys.len() - 1) == 'Seal' {
            rows.append(event.data.span());
        }
    }
    assert_eq!(
        rows.span(), array![array![2, game_id.into(), d.actor.into(), 1, (FIXTURE_START + 40).into()].span()].span(),
    );
    interact_with_state(
        d.games,
        || {
            assert_eq!(crate::state::read().entry.seals.read((game_id, d.actor)), Some(FIXTURE_START + 40));
        },
    );
    let game = crate::game::IGameDispatcherTrait::game(
        crate::game::IGameDispatcher { contract_address: d.games }, game_id,
    );
    snforge_std::start_cheat_block_timestamp(d.games, game.end_at);
    let (stranger, _) = world_test_support::tests::deploy_player(777, world_test_support::tests::GUARDIAN);
    assert!(!grant_seal(d, game_id, stranger));
}

fn fund(d: Deployment, home: ResourceKey, resource_type: u8, amount: u128) {
    interact_with_state(
        d.games,
        || {
            let context = IResourceContextLibraryDispatcher {
                class_hash: crate::logic::release::class_of(home.game_id, crate::slots::BRIDGE),
            }
                .resource_context(home.game_id);
            IResourceOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(home.game_id, crate::slots::RESOURCES),
            }
                .grant_resource(home, resource_type, amount, FIXTURE_START, context);
        },
    );
}

fn found(d: Deployment, game_id: u32) -> ResourceKey {
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::SettleSeason(
                crate::realms::SettleSeason {
                    selected_realm: None, order: Some(world_test_support::tests::registrar::aspect_order(1)),
                },
            ),
            FIXTURE_START,
        ),
    );
    ResourceKey {
        game_id, entity_id: interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, d.actor)),
    }
}

fn upgrade(d: Deployment, home: ResourceKey, level: u8) {
    let costs = interact_with_state(d.games, || crate::logic::upgrades::recipe(level).costs);
    for cost in costs {
        fund(d, home, *cost.resource_type, *cost.amount);
    }
    assert!(execute_in_game(d, home.game_id, Command::LevelUp(home.entity_id), FIXTURE_START));
    interact_with_state(d.games, || {
        assert_eq!(crate::logic::structures::record(home).base.level, level);
    });
}

#[test]
fn a_level_up_resizes_unfinished_progress_but_not_a_completed_reward() {
    let (d, game_id) = quest_game();
    let home = found(d, game_id);
    observe(d, home, crate::quests::REVEALS, 14);
    upgrade(d, home, 1);
    observe(d, home, crate::quests::REVEALS, 1);
    interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::logic::quests::read(home, 0), crate::quests::QuestProgress { progress: 15, completed_level: 0 },
            );
        },
    );
    observe(d, home, crate::quests::REVEALS, 15);
    upgrade(d, home, 2);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::logic::quests::read(home, 0), crate::quests::QuestProgress { progress: 30, completed_level: 2 },
            );
            assert_eq!(
                crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 0)),
                Some((d.actor, 2000 * crate::rules::RESOURCE_PRECISION, 2000 * crate::rules::RESOURCE_PRECISION)),
            );
        },
    );
}

#[test]
fn a_full_labor_store_still_collects_essence_and_records_the_actual_grant_once() {
    let (d, game_id) = quest_game();
    let home = found(d, game_id);
    fund(d, home, crate::resources::LABOR, 1000000 * crate::rules::RESOURCE_PRECISION);
    observe(d, home, crate::quests::REVEALS, 15);
    let claim = Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 });
    assert!(execute_in_game(d, game_id, claim, FIXTURE_START));
    assert!(execute_in_game(d, game_id, claim, FIXTURE_START));
    interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 0)),
                Some((d.actor, 0, 1000 * crate::rules::RESOURCE_PRECISION)),
            );
        },
    );
}

#[test]
#[feature("safe_dispatcher")]
fn a_late_seal_attaches_the_bonus_without_bypassing_any_quest() {
    let (d, game_id) = quest_game();
    let home = found(d, game_id);
    let tomorrow = interact_with_state(
        d.games,
        || crate::days::day_of(
            crate::logic::game::game(game_id), crate::balance::rules::SWITCHES.day_unit_seconds, FIXTURE_START,
        )
            .end,
    );
    snforge_std::start_cheat_block_timestamp(d.games, tomorrow);
    deep_paid_to(d, game_id, tomorrow);
    assert!(grant_seal(d, game_id, d.actor));
    assert!(grant_seal(d, game_id, d.actor));
    interact_with_state(
        d.games,
        || {
            assert!(crate::logic::quests::labor_bonus(home, d.actor, tomorrow));
            assert!(crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 0)).is_none());
            assert!(crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 1)).is_none());
        },
    );
    assert!(
        !execute_in_game(
            d,
            game_id,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 1 }),
            tomorrow,
        ),
    );
}

fn credit_welcome_pack(d: super::Deployment, game_id: u32, at: u64) {
    snforge_std::start_cheat_block_timestamp(d.games, at);
    interact_with_state(
        d.games,
        || {
            crate::logic::fragments::credit_pack(
                game_id,
                crate::fragments::PackCredit {
                    id: 'welcome', account: d.actor, pack_id: crate::fragments::ShopPackId::Welcome,
                },
            );
        },
    );
    snforge_std::stop_cheat_block_timestamp(d.games);
}

#[test]
fn welcome_quest_boost_grants_fifty_percent_bonus_without_stacking_and_expires() {
    let (d, game_id) = quest_game();
    let home = found(d, game_id);
    assert!(!interact_with_state(d.games, || crate::logic::quests::labor_bonus(home, d.actor, FIXTURE_START)));
    credit_welcome_pack(d, game_id, FIXTURE_START);
    interact_with_state(
        d.games,
        || {
            let expires_at = FIXTURE_START + crate::fragments::WELCOME_PACK_BOOST_SECONDS.into();
            assert_eq!(crate::logic::fragments::quest_boost_expires_at(game_id, d.actor), expires_at);
            assert!(crate::logic::quests::labor_bonus(home, d.actor, FIXTURE_START));
            assert!(crate::logic::quests::labor_bonus(home, d.actor, expires_at - 1));
            assert!(!crate::logic::quests::labor_bonus(home, d.actor, expires_at));
        },
    );
    observe(d, home, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    interact_with_state(
        d.games,
        || {
            assert_eq!(
                crate::state::read().entry.home_labor_grants.read((game_id, home.entity_id, 0)),
                Some((d.actor, 1500 * crate::rules::RESOURCE_PRECISION, 1000 * crate::rules::RESOURCE_PRECISION)),
            );
        },
    );
    let (d2, game_id2) = quest_game();
    let home2 = found(d2, game_id2);
    interact_with_state(d2.games, || crate::logic::entry::grant_seal(game_id2, d2.actor));
    credit_welcome_pack(d2, game_id2, FIXTURE_START);
    observe(d2, home2, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d2,
            game_id2,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home2.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    interact_with_state(
        d2.games,
        || {
            assert_eq!(
                crate::state::read().entry.home_labor_grants.read((game_id2, home2.entity_id, 0)),
                Some((d2.actor, 1500 * crate::rules::RESOURCE_PRECISION, 1000 * crate::rules::RESOURCE_PRECISION)),
            );
        },
    );
}

fn held_quest_fragments(wonder: u32) -> u128 {
    let (d, game_id) = quest_game();
    world_test_support::tests::resource_commands::set_fixture(
        d.games, selector!("realms"), selector!("traits"), array![1].span(), wonder * 0x4000000 + 1,
    );
    assert_eq!(quest_labor(d, game_id, Some(held_realm()), false), 1500);
    let home = interact_with_state(d.games, || crate::entity_ids::home_for_actor(game_id, d.actor));
    assert!(
        execute_in_game(
            d, game_id, Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home, day: 0 }), FIXTURE_START,
        ),
    );
    interact_with_state(d.games, || crate::state::read().entry.fragments.read((game_id, d.actor)))
}

#[test]
fn a_held_wonder_pays_no_quest_fragments_and_seal_and_welcome_drip_stack_once_per_day() {
    assert_eq!(held_quest_fragments(2), 0);
    assert_eq!(held_quest_fragments(1), 0);

    let (d_seal, game_seal) = quest_game();
    let home_seal = found(d_seal, game_seal);
    interact_with_state(d_seal.games, || crate::logic::entry::grant_seal(game_seal, d_seal.actor));
    observe(d_seal, home_seal, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d_seal,
            game_seal,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_seal.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    assert_eq!(
        interact_with_state(d_seal.games, || crate::logic::fragments::balance(game_seal, d_seal.actor)),
        crate::fragments::SEAL_DAILY_QUEST_FRAGMENTS.into(),
    );

    let (d_welcome, game_welcome) = quest_game();
    let home_welcome = found(d_welcome, game_welcome);
    credit_welcome_pack(d_welcome, game_welcome, FIXTURE_START);
    let before_welcome = interact_with_state(
        d_welcome.games, || crate::logic::fragments::balance(game_welcome, d_welcome.actor),
    );
    assert_eq!(before_welcome, crate::fragments::WELCOME_PACK_FRAGMENTS.into());
    observe(d_welcome, home_welcome, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d_welcome,
            game_welcome,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_welcome.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    assert_eq!(
        interact_with_state(d_welcome.games, || crate::logic::fragments::balance(game_welcome, d_welcome.actor)),
        before_welcome + crate::fragments::WELCOME_PACK_DAILY_QUEST_FRAGMENTS.into(),
    );

    let (d_both, game_both) = quest_game();
    let home_both = found(d_both, game_both);
    interact_with_state(d_both.games, || crate::logic::entry::grant_seal(game_both, d_both.actor));
    credit_welcome_pack(d_both, game_both, FIXTURE_START);
    let before_both = interact_with_state(d_both.games, || crate::logic::fragments::balance(game_both, d_both.actor));
    assert_eq!(before_both, crate::fragments::WELCOME_PACK_FRAGMENTS.into());
    observe(d_both, home_both, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d_both,
            game_both,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_both.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    let expected_stacked: u128 = crate::fragments::SEAL_DAILY_QUEST_FRAGMENTS.into()
        + crate::fragments::WELCOME_PACK_DAILY_QUEST_FRAGMENTS.into();
    assert_eq!(
        interact_with_state(d_both.games, || crate::logic::fragments::balance(game_both, d_both.actor)),
        before_both + expected_stacked,
    );
    interact_with_state(
        d_both.games,
        || {
            assert_eq!(crate::state::read().entry.quest_drip_grants.read((game_both, d_both.actor, 0)), 3);
            crate::state::write().entry.home_labor_grants.write((game_both, home_both.entity_id, 0), None);
        },
    );
    assert!(
        execute_in_game(
            d_both,
            game_both,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_both.entity_id, day: 0 }),
            FIXTURE_START,
        ),
    );
    assert_eq!(
        interact_with_state(d_both.games, || crate::logic::fragments::balance(game_both, d_both.actor)),
        before_both + expected_stacked,
    );
}

#[test]
fn welcome_pack_daily_drip_caps_at_five_claims_across_six_quest_days() {
    let (d_cap, game_cap) = quest_game();
    let home_cap = found(d_cap, game_cap);
    let buy_at = FIXTURE_START + 1;
    credit_welcome_pack(d_cap, game_cap, buy_at);
    let before_cap = interact_with_state(d_cap.games, || crate::logic::fragments::balance(game_cap, d_cap.actor));
    assert_eq!(before_cap, crate::fragments::WELCOME_PACK_FRAGMENTS.into());
    let mut claim_day: u64 = 0;
    while claim_day < 6 {
        let day = claim_day;
        let day_start = interact_with_state(
            d_cap.games,
            || {
                let game = crate::logic::game::game(game_cap);
                let unit = crate::clock::day_unit_seconds(game);
                let mut info = crate::days::day_of(game, unit, FIXTURE_START);
                while info.index < day {
                    info = crate::days::day_of(game, unit, info.end);
                }
                info.start
            },
        );
        let at = if day == 0 {
            buy_at
        } else {
            day_start
        };
        assert!(at < buy_at + crate::fragments::WELCOME_PACK_BOOST_SECONDS.into());
        interact_with_state(
            d_cap.games,
            || {
                crate::state::write().quests.progress.write((game_cap, home_cap.entity_id, day), (15, 1));
            },
        );
        assert!(
            execute_in_game(
                d_cap,
                game_cap,
                Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_cap.entity_id, day }),
                at,
            ),
        );
        claim_day += 1;
    }
    let expected_five: u128 = 5 * crate::fragments::WELCOME_PACK_DAILY_QUEST_FRAGMENTS.into();
    assert_eq!(
        interact_with_state(d_cap.games, || crate::logic::fragments::balance(game_cap, d_cap.actor)),
        before_cap + expected_five,
    );
    assert_eq!(
        interact_with_state(
            d_cap.games, || crate::state::read().entry.welcome_drip_claims.read((game_cap, d_cap.actor)),
        ),
        5,
    );
}

#[test]
fn seal_auto_equips_season_one_realm_skin_before_or_after_settlement_without_overriding_manual_skin() {
    let (d_after, game_after) = quest_game();
    let home_after = found(d_after, game_after);
    assert_eq!(
        interact_with_state(
            d_after.games, || crate::state::read().structure_rules.realm_skins.read((game_after, home_after.entity_id)),
        ),
        crate::names::DEFAULT_REALM_SKIN,
    );
    let mut spy_after = snforge_std::spy_events();
    assert!(grant_seal(d_after, game_after, d_after.actor));
    let mut after_rows = array![];
    for (_, event) in spy_after.get_events().emitted_by(d_after.games).events {
        if *event.keys.at(event.keys.len() - 1) == 'RealmSkin' {
            after_rows.append(event.data.span());
        }
    }
    assert_eq!(
        after_rows.span(),
        array![
            array![2, game_after.into(), home_after.entity_id.into(), 1, crate::names::SEASON_ONE_REALM_SKIN.into()]
                .span(),
        ]
            .span(),
    );
    assert_eq!(
        interact_with_state(
            d_after.games, || crate::state::read().structure_rules.realm_skins.read((game_after, home_after.entity_id)),
        ),
        crate::names::SEASON_ONE_REALM_SKIN,
    );

    let (d_before, game_before) = quest_game();
    snforge_std::start_cheat_block_timestamp(d_before.games, FIXTURE_START - 10);
    assert!(grant_seal(d_before, game_before, d_before.actor));
    snforge_std::stop_cheat_block_timestamp(d_before.games);
    let mut spy_before = snforge_std::spy_events();
    let home_before = found(d_before, game_before);
    let mut before_rows = array![];
    for (_, event) in spy_before.get_events().emitted_by(d_before.games).events {
        if *event.keys.at(event.keys.len() - 1) == 'RealmSkin' {
            before_rows.append(event.data.span());
        }
    }
    assert_eq!(
        before_rows.span(),
        array![
            array![2, game_before.into(), home_before.entity_id.into(), 1, crate::names::SEASON_ONE_REALM_SKIN.into()]
                .span(),
        ]
            .span(),
    );
    assert_eq!(
        interact_with_state(
            d_before.games,
            || crate::state::read().structure_rules.realm_skins.read((game_before, home_before.entity_id)),
        ),
        crate::names::SEASON_ONE_REALM_SKIN,
    );

    let (d_manual, game_manual) = quest_game();
    let home_manual = found(d_manual, game_manual);
    assert!(
        execute_in_game(
            d_manual,
            game_manual,
            Command::SetRealmSkin(
                crate::names::SetRealmSkin { entity_id: home_manual.entity_id, family: crate::names::BASE_REALM_SKIN },
            ),
            FIXTURE_START,
        ),
    );
    let mut spy_manual = snforge_std::spy_events();
    assert!(grant_seal(d_manual, game_manual, d_manual.actor));
    let mut manual_rows = array![];
    for (_, event) in spy_manual.get_events().emitted_by(d_manual.games).events {
        if *event.keys.at(event.keys.len() - 1) == 'RealmSkin' {
            manual_rows.append(event.data.span());
        }
    }
    assert_eq!(manual_rows.len(), 0);
    assert_eq!(
        interact_with_state(
            d_manual.games,
            || crate::state::read().structure_rules.realm_skins.read((game_manual, home_manual.entity_id)),
        ),
        crate::names::BASE_REALM_SKIN,
    );

    let (d_wonder, game_wonder) = quest_game();
    let home_wonder = found(d_wonder, game_wonder);
    interact_with_state(
        d_wonder.games,
        || {
            let mut record = crate::logic::structures::record(home_wonder);
            record.metadata.has_wonder = true;
            crate::state::write().structures.structures.write((game_wonder, home_wonder.entity_id), record);
        },
    );
    assert!(
        execute_in_game(
            d_wonder,
            game_wonder,
            Command::SetRealmSkin(
                crate::names::SetRealmSkin {
                    entity_id: home_wonder.entity_id, family: crate::names::WONDER_REALM_SKIN,
                },
            ),
            FIXTURE_START,
        ),
    );
    let mut spy_wonder = snforge_std::spy_events();
    assert!(grant_seal(d_wonder, game_wonder, d_wonder.actor));
    let mut wonder_rows = array![];
    for (_, event) in spy_wonder.get_events().emitted_by(d_wonder.games).events {
        if *event.keys.at(event.keys.len() - 1) == 'RealmSkin' {
            wonder_rows.append(event.data.span());
        }
    }
    assert_eq!(wonder_rows.len(), 0);
    assert_eq!(
        interact_with_state(
            d_wonder.games,
            || crate::state::read().structure_rules.realm_skins.read((game_wonder, home_wonder.entity_id)),
        ),
        crate::names::WONDER_REALM_SKIN,
    );
}

#[test]
fn seal_mid_day_catch_up_pays_todays_drip_once_and_pre_claim_seal_does_not_pay_early() {
    let (d_catchup, game_catchup) = quest_game();
    let home_catchup = found(d_catchup, game_catchup);
    observe(d_catchup, home_catchup, crate::quests::REVEALS, 15);
    let claim = Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_catchup.entity_id, day: 0 });
    assert!(execute_in_game(d_catchup, game_catchup, claim, FIXTURE_START));
    assert_eq!(
        interact_with_state(d_catchup.games, || crate::logic::fragments::balance(game_catchup, d_catchup.actor)), 0,
    );
    let (labor_before, essence_before) = interact_with_state(
        d_catchup.games,
        || (
            crate::logic::resources::balance(home_catchup, crate::resources::LABOR),
            crate::logic::resources::balance(home_catchup, crate::resources::ESSENCE),
        ),
    );
    snforge_std::start_cheat_block_timestamp(d_catchup.games, FIXTURE_START + 60);
    assert!(grant_seal(d_catchup, game_catchup, d_catchup.actor));
    assert_eq!(
        interact_with_state(d_catchup.games, || crate::logic::fragments::balance(game_catchup, d_catchup.actor)),
        crate::fragments::SEAL_DAILY_QUEST_FRAGMENTS.into(),
    );
    assert_eq!(
        interact_with_state(
            d_catchup.games, || crate::state::read().entry.quest_drip_grants.read((game_catchup, d_catchup.actor, 0)),
        ),
        1,
    );
    let (labor_after, essence_after) = interact_with_state(
        d_catchup.games,
        || (
            crate::logic::resources::balance(home_catchup, crate::resources::LABOR),
            crate::logic::resources::balance(home_catchup, crate::resources::ESSENCE),
        ),
    );
    assert_eq!((labor_after, essence_after), (labor_before, essence_before));
    assert!(grant_seal(d_catchup, game_catchup, d_catchup.actor));
    assert!(execute_in_game(d_catchup, game_catchup, claim, FIXTURE_START + 120));
    interact_with_state(
        d_catchup.games,
        || crate::logic::quests::grant_daily_fragment_drip(game_catchup, d_catchup.actor, 0, FIXTURE_START + 120),
    );
    assert_eq!(
        interact_with_state(d_catchup.games, || crate::logic::fragments::balance(game_catchup, d_catchup.actor)),
        crate::fragments::SEAL_DAILY_QUEST_FRAGMENTS.into(),
    );
    snforge_std::stop_cheat_block_timestamp(d_catchup.games);

    let (d_early, game_early) = quest_game();
    let home_early = found(d_early, game_early);
    snforge_std::start_cheat_block_timestamp(d_early.games, FIXTURE_START + 60);
    assert!(grant_seal(d_early, game_early, d_early.actor));
    snforge_std::stop_cheat_block_timestamp(d_early.games);
    assert_eq!(interact_with_state(d_early.games, || crate::logic::fragments::balance(game_early, d_early.actor)), 0);
    assert_eq!(
        interact_with_state(
            d_early.games, || crate::state::read().entry.quest_drip_grants.read((game_early, d_early.actor, 0)),
        ),
        0,
    );
    observe(d_early, home_early, crate::quests::REVEALS, 15);
    assert!(
        execute_in_game(
            d_early,
            game_early,
            Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: home_early.entity_id, day: 0 }),
            FIXTURE_START + 120,
        ),
    );
    assert_eq!(
        interact_with_state(d_early.games, || crate::logic::fragments::balance(game_early, d_early.actor)),
        crate::fragments::SEAL_DAILY_QUEST_FRAGMENTS.into(),
    );
}
