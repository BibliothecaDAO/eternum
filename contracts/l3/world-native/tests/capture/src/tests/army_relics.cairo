use crate::army_relics::{ArmyRelic, ArmyRelicEffect, RelicCollectOutcome, RelicKind};
use crate::ownership::Story;
use super::registrar::*;
const START: u64 = super::play_fixture::FIXTURE_START;

fn relic_game() -> (
    super::Deployment, u32, u64, u64, ExplorerKey, crate::expeditions::FrontierDiscoveryRules, ChestTiers,
) {
    let (d, game_id) = setup_open_frontier();
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::SettleSeason(crate::realms::SettleSeason { selected_realm: None, order: Some(aspect_order(1)) }),
            START + 240,
        ),
    );
    let home = world_test_support::tests::play_fixture::deploy_home_troops(d, game_id, START + 240);
    let home_id = home.entity_id;
    let explorer_id = *IStructureOperationsDispatcher { contract_address: d.games }.home_armies(home).at(0);
    let key = ExplorerKey { game_id, explorer_id };
    let mut army = strong_frontier_army(d, game_id, key);
    army.troops.count = 5000 * RESOURCE_PRECISION;
    super::resource_commands::set_explorer_fixture(d.games, key, army);
    let discovery = snforge_std::interact_with_state(
        d.games,
        || crate::logic::discovery::lore_rules(0, crate::logic::research::level(home, crate::research::LORE_RESEARCH)),
    );
    (d, game_id, home_id, explorer_id, key, discovery, crate::logic::expedition_rules::depth_rules(0).chest)
}

#[test]
fn ruins_fill_merge_and_activate_per_kind_relics_through_commands() {
    let (d, game_id, home_id, explorer_id, key, discovery, chest) = relic_game();
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    let lords = ResourceSlot { game_id, entity_id: home_id, resource_type: crate::resources::LORDS };
    for index in 0_u8..5 {
        let timestamp = START + 280 + Into::<u8, u64>::into(index) * 30;
        let kind = match index {
            0 => RelicKind::Blade,
            1 => RelicKind::Blade,
            2 => RelicKind::Ward,
            3 => RelicKind::Plunder,
            _ => RelicKind::Antidote,
        };
        let reward = ArmyRelic { kind, rank: 1 };
        let site = discover_relic(d, key, discovery, chest, reward, false, timestamp);
        assert_eq!(read_ruin(d, site), Some(reward));
        let count = snforge_std::interact_with_state(
            d.games,
            || crate::logic::guards::guard(crate::guards::GuardKey { game_id, structure_id: site.entity_id, slot: 0 })
                .troops
                .count,
        );
        assert!(count >= 900 * RESOURCE_PRECISION && count <= 1100 * RESOURCE_PRECISION);
        let clear = Command::BattleGuard(
            crate::commands::Battle { attacker_id: explorer_id, defender_id: site.entity_id },
        );
        assert!(execute_in_game(d, game_id, clear, timestamp + 1));
        assert_eq!(read_ruin(d, site), None);
        assert_eq!(resources.resource_balance(lords), 0);
        assert!(
            execute_in_game(
                d,
                game_id,
                Command::Move(crate::commands::Move { explorer_id, directions: array![0].span() }),
                timestamp + 2,
            ),
        );
    }
    let inventory = read_loadout(d, key);
    assert_eq!(
        inventory, crate::army_relics::ArmyRelics { blade: 2, ward: 1, plunder: 1, stamina_regen: 0, antidote: 1 },
    );
    let essence = ResourceSlot { game_id, entity_id: home_id, resource_type: crate::resources::ESSENCE };
    let essence_before = resources.resource_balance(essence);
    let activate = Command::ApplyRelic(
        crate::relics::ApplyRelic { entity_id: explorer_id, kind: RelicKind::Blade, expected_rank: 2 },
    );
    assert!(execute_in_game(d, game_id, activate, START + 450));
    assert!(!execute_in_game(d, game_id, activate, START + 450));
    assert_eq!(resources.resource_balance(essence), essence_before);
    assert_eq!(read_loadout(d, key).blade, 0);
    assert_eq!(
        snforge_std::interact_with_state(
            d.games,
            || crate::logic::army_relics::effect(
                crate::army_relics::ArmyRelicEffectKey { game_id, explorer_id, kind: RelicKind::Blade },
            ),
        ),
        Some(
            crate::army_relics::ArmyRelicEffect {
                rank: 2,
                expires_at: START + 450 + Into::<u32, u64>::into(crate::balance::rules::RELIC_SECONDS_PER_RANK) * 2,
            },
        ),
    );
}

#[test]
fn a_ruin_cache_pays_its_glory_to_the_army_home_and_leaves_the_relics() {
    let (d, game_id, home_id, explorer_id, key, discovery, chest) = relic_game();
    let cache = ArmyRelic { kind: RelicKind::Blade, rank: 1 };
    let effect_key = crate::army_relics::ArmyRelicEffectKey { game_id, explorer_id, kind: cache.kind };
    let active = snforge_std::interact_with_state(
        d.games,
        || {
            let mut loadout = crate::logic::army_relics::read(key);
            crate::army_relics::set_rank(ref loadout, cache.kind, cache.rank);
            crate::logic::army_relics::write(key, loadout);
            crate::logic::army_relics::activate(
                key, cache.kind, cache.rank, START + 439, crate::balance::rules::RELIC_SECONDS_PER_RANK,
            );
            crate::logic::army_relics::effect(effect_key).unwrap()
        },
    );
    let site = discover_relic(d, key, discovery, chest, cache, true, START + 440);
    assert_eq!(read_cache(d, site), 10);
    let loadout = read_loadout(d, key);
    assert!(
        execute_in_game(
            d,
            game_id,
            Command::BattleGuard(crate::commands::Battle { attacker_id: explorer_id, defender_id: site.entity_id }),
            START + 441,
        ),
    );
    assert_eq!(read_loadout(d, key), loadout);
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::army_relics::effect(effect_key)), Some(active),
    );
    assert_eq!(read_ruin(d, site), None);
    assert_eq!(read_cache(d, site), 0);
    assert_eq!(snforge_std::interact_with_state(d.games, || crate::logic::fragments::balance(game_id, d.actor)), 0);
    assert_eq!(
        snforge_std::interact_with_state(
            d.games, || crate::logic::race::member(ResourceKey { game_id, entity_id: home_id }).glory,
        ),
        10 * crate::rules::RESOURCE_PRECISION,
    );
}

#[test]
fn a_archer_two_tiles_from_a_ruin_cannot_attack_it() {
    let (d, game_id, _, explorer_id, key, discovery, chest) = relic_game();
    let reward = ArmyRelic { kind: RelicKind::Blade, rank: 1 };
    let site = discover_relic(d, key, discovery, chest, reward, false, START + 280);
    let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let ruin = crate::geometry::neighbor(army.coord, 0);
    army.troops.category = crate::troops::TroopType::Archer;
    army.coord = crate::geometry::neighbor(army.coord, 3);
    super::resource_commands::set_explorer_fixture(d.games, key, army);
    assert_eq!(crate::geometry::distance(army.coord, ruin), 2);
    let before = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let guard = IGuardsDispatcher { contract_address: d.games }
        .guard(GuardKey { game_id, structure_id: site.entity_id, slot: 0 });
    assert!(!execute_in_game(d, game_id, attack(explorer_id, site), START + 281));
    assert_eq!(GameState { contract_address: d.games }.resolved_explorer(key).unwrap(), before);
    assert_eq!(
        IGuardsDispatcher { contract_address: d.games }
            .guard(GuardKey { game_id, structure_id: site.entity_id, slot: 0 }),
        guard,
    );
    assert_eq!(read_ruin(d, site), Some(reward));
}

#[test]
fn the_army_that_lands_the_last_hit_takes_the_ruin_and_an_army_stepping_in_after_gets_nothing() {
    let (d, game_id, home_id, explorer_id, key, discovery, chest) = relic_game();
    let reward = ArmyRelic { kind: RelicKind::Blade, rank: 1 };
    let site = discover_relic(d, key, discovery, chest, reward, false, START + 280);
    let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let ruin = crate::geometry::neighbor(army.coord, 0);
    army.troops.category = crate::troops::TroopType::Archer;
    super::resource_commands::set_explorer_fixture(d.games, key, army);
    let home = ResourceKey { game_id, entity_id: home_id };
    let second = ExplorerKey {
        game_id, explorer_id: *IStructureOperationsDispatcher { contract_address: d.games }.home_armies(home).at(1),
    };
    let follower = GameState { contract_address: d.games }.resolved_explorer(second).unwrap();
    super::resource_commands::set_explorer_fixture(
        d.games, second, crate::troops::ExplorerTroops { coord: crate::geometry::neighbor(ruin, 1), ..follower },
    );
    let loadout = read_loadout(d, second);
    assert!(execute_in_game(d, game_id, attack(explorer_id, site), START + 281));
    assert_eq!(read_loadout(d, key).blade, reward.rank);
    assert_eq!(read_ruin(d, site), None);
    let before = GameState { contract_address: d.games }.resolved_explorer(second).unwrap();
    assert!(!execute_in_game(d, game_id, attack(second.explorer_id, site), START + 282));
    assert_eq!(read_loadout(d, second), loadout);
    assert_eq!(GameState { contract_address: d.games }.resolved_explorer(second).unwrap(), before);
}

fn attack(explorer_id: u64, site: ResourceKey) -> Command {
    Command::BattleGuard(crate::commands::Battle { attacker_id: explorer_id, defender_id: site.entity_id })
}

fn discover_relic(
    d: super::Deployment,
    key: ExplorerKey,
    rules: crate::expeditions::FrontierDiscoveryRules,
    odds: ChestTiers,
    expected: ArmyRelic,
    cache: bool,
    timestamp: u64,
) -> ResourceKey {
    super::progression::set_bar(
        d, key, crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_knight_max.into(), timestamp,
    );
    let army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let destination = crate::geometry::neighbor(army.coord, 0);
    let root = relic_root(key.game_id, rules, odds, expected, cache);
    assert!(explore_with_root(d, key.game_id, key.explorer_id, root, timestamp));
    let site = IMapLogicDispatcher { contract_address: d.games }
        .occupancy(crate::geometry::tile_key(key.game_id, destination))
        .unwrap();
    assert_eq!(site.category, crate::taxonomy::RUIN_OCCUPIER);
    ResourceKey { game_id: key.game_id, entity_id: site.entity_id }
}

fn relic_root(
    game_id: u32, rules: crate::expeditions::FrontierDiscoveryRules, odds: ChestTiers, expected: ArmyRelic, cache: bool,
) -> u256 {
    for candidate in 0_u32..10_000 {
        let mut root: u256 = candidate.into();
        let seed = crate::random::game_root(ref root, game_id);
        let reward = crate::army_relics::draw(odds, seed);
        if reward == expected
            && crate::fragments::holds_cache(seed, 0) == cache
            && crate::logic::discovery::frontier(
                rules, 100, 0, Some(reward), seed,
            ) == crate::discovery::Discovery::Ruin(reward) {
            return candidate.into();
        }
    }
    panic!("no matching relic root")
}

fn read_loadout(d: super::Deployment, key: ExplorerKey) -> crate::army_relics::ArmyRelics {
    snforge_std::interact_with_state(d.games, || crate::logic::army_relics::read(key))
}
fn read_ruin(d: super::Deployment, key: ResourceKey) -> Option<ArmyRelic> {
    snforge_std::interact_with_state(d.games, || crate::logic::army_relics::ruin(key))
}
fn read_cache(d: super::Deployment, key: ResourceKey) -> u128 {
    snforge_std::interact_with_state(
        d.games,
        || starknet::storage::StorageMapReadAccess::read(
            crate::state::read().relics.ruin_caches, (key.game_id, key.entity_id),
        ),
    )
}

fn regen_tick() -> u64 {
    crate::balance::rules::TICK_CONFIG.armies_tick_in_seconds
}

fn regen_start() -> u64 {
    START + 420
}

fn stamina_regen_army(oaths: u16) -> (super::Deployment, ExplorerKey) {
    let (d, game_id, _, explorer_id, key, _, _) = relic_game();
    let relic = ArmyRelic { kind: RelicKind::StaminaRegen, rank: 3 };
    snforge_std::interact_with_state(
        d.games,
        || {
            let progress = crate::logic::progression::require(key);
            crate::state::write()
                .troops
                .progress
                .write(
                    (game_id, explorer_id),
                    Some(crate::progression::ArmyProgress { oaths: progress.oaths | oaths, ..progress }),
                );
            let ruin = ResourceKey { game_id, entity_id: 990001 };
            crate::logic::army_relics::store_ruin(ruin, relic);
            crate::logic::army_relics::award(key, ruin, regen_start(), crate::balance::rules::RELIC_SECONDS_PER_RANK);
        },
    );
    let activate = Command::ApplyRelic(
        crate::relics::ApplyRelic { entity_id: explorer_id, kind: RelicKind::StaminaRegen, expected_rank: 3 },
    );
    assert!(execute_in_game(d, game_id, activate, regen_start()));
    snforge_std::interact_with_state(
        d.games,
        || {
            let army = crate::logic::army_slots::resolve(key, crate::logic::troops::explorer(key).unwrap(), None);
            let empty = crate::troops::Stamina {
                amount: 0, settled_at: regen_start().try_into().unwrap(), remainder: 0,
            };
            let drained = crate::troops::ExplorerTroops {
                troops: crate::troops::Troops { stamina: crate::troops::StaminaSource::Inline(empty), ..army.troops },
                ..army,
            };
            crate::logic::troops::TroopState::save(key, crate::troops::ExplorerRecordTrait::into_record(drained));
        },
    );
    (d, key)
}

fn stamina_at(d: super::Deployment, key: ExplorerKey, timestamp: u64) -> u64 {
    let army = GameState { contract_address: d.games }.authorized_explorer(key, d.actor, timestamp);
    let crate::troops::StaminaSource::Inline(stamina) = army.troops.stamina else {
        panic!("a resolved army holds its stamina inline")
    };
    stamina.amount
}

fn level_three_regen_percent() -> u64 {
    100 + 3 * crate::rules::STAMINA_REGEN_RELIC_STEP_PERCENT.into()
}

#[test]
fn a_level_three_stamina_relic_regenerates_its_step_times_three_faster_for_its_duration_then_normally() {
    let (d, key) = stamina_regen_army(0);
    let duration: u64 = (crate::balance::rules::RELIC_SECONDS_PER_RANK * 3).into();
    let ticks = duration / regen_tick();
    let during = stamina_at(d, key, regen_start() + duration);
    assert_eq!(during, ticks * level_three_regen_percent() / 100);
    assert_eq!(stamina_at(d, key, regen_start() + duration + regen_tick()) - during, 1);
    assert_eq!(stamina_at(d, key, regen_start() + 2 * duration) - during, ticks);
}

#[test]
fn a_stamina_relic_multiplies_the_enlightened_regen_rate() {
    let (d, key) = stamina_regen_army(crate::oaths::bit(crate::oaths::ENLIGHTENMENT));
    let duration: u64 = (crate::balance::rules::RELIC_SECONDS_PER_RANK * 3).into();
    let per_hour: u64 = 3600 / regen_tick() + crate::oaths::ENLIGHTENMENT_REGEN_STAMINA.into();
    let during = stamina_at(d, key, regen_start() + duration);
    assert_eq!(during, duration * per_hour * level_three_regen_percent() / (3600 * 100));
}

#[test]
fn a_switched_on_stamina_relic_leaves_its_effect_for_its_duration() {
    let (d, key) = stamina_regen_army(0);
    let effect = snforge_std::interact_with_state(
        d.games,
        || crate::logic::army_relics::effect(
            crate::army_relics::ArmyRelicEffectKey {
                game_id: key.game_id, explorer_id: key.explorer_id, kind: RelicKind::StaminaRegen,
            },
        ),
    );
    let duration: u64 = (crate::balance::rules::RELIC_SECONDS_PER_RANK * 3).into();
    assert_eq!(effect, Some(crate::army_relics::ArmyRelicEffect { rank: 3, expires_at: regen_start() + duration }));
    assert_eq!(read_loadout(d, key).stamina_regen, 0);
}

fn stamina_effect_key(key: ExplorerKey) -> crate::army_relics::ArmyRelicEffectKey {
    crate::army_relics::ArmyRelicEffectKey {
        game_id: key.game_id, explorer_id: key.explorer_id, kind: RelicKind::StaminaRegen,
    }
}

fn stamina_ruin(d: super::Deployment, key: ExplorerKey, timestamp: u64) -> ResourceKey {
    let army = strong_frontier_army(d, key.game_id, key);
    let coord = crate::geometry::neighbor(army.coord, 0);
    let context = crate::commands::ExecutionContext { timestamp, ..crate::tests::context(d.games, key.game_id) };
    start_cheat_caller_address(d.games, d.games);
    let id = IStructureOperationsDispatcher { contract_address: d.games }
        .create_discovery(
            key.game_id,
            army.owner,
            coord,
            crate::discovery::Discovery::Ruin(ArmyRelic { kind: RelicKind::StaminaRegen, rank: 3 }),
            0,
            timestamp,
            crate::commands::action_context(context),
        );
    stop_cheat_caller_address(d.games);
    ResourceKey { game_id: key.game_id, entity_id: id }
}

fn ready_stamina(d: super::Deployment, key: ExplorerKey, rank: u8, expires_at: u64) {
    snforge_std::interact_with_state(
        d.games,
        || {
            let kind = crate::army_relics::kind_id(RelicKind::StaminaRegen);
            crate::state::write()
                .relics
                .army_relic_effects
                .write((key.game_id, key.explorer_id, kind), Some((rank, expires_at)));
        },
    );
    let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    army.troops.stamina.set_amount(80);
    army.troops.stamina.set_settled_at(regen_start());
    super::resource_commands::set_explorer_fixture(d.games, key, army);
}

#[test_case(3_u8, false)]
#[test_case(2_u8, false)]
#[test_case(3_u8, true)]
fn a_real_ruin_settles_stamina_and_emits_the_pickup_outcome(rank: u8, exact_expiry: bool) {
    let (d, key) = stamina_regen_army(0);
    let now = regen_start() + regen_tick() * 10;
    let end = if exact_expiry {
        now
    } else {
        now + 60
    };
    ready_stamina(d, key, rank, end);
    let site = stamina_ruin(d, key, now);
    // This fixture isolates relics from the independent cache payout.
    snforge_std::interact_with_state(
        d.games, || crate::state::write().relics.ruin_caches.write((site.game_id, site.entity_id), 0),
    );
    let mut spy = snforge_std::spy_events();
    assert!(execute_in_game(d, key.game_id, attack(key.explorer_id, site), now));
    let effect = snforge_std::interact_with_state(
        d.games, || crate::logic::army_relics::effect(stamina_effect_key(key)),
    );
    let (expected, gain) = if exact_expiry {
        assert_eq!(effect, Some(ArmyRelicEffect { rank, expires_at: end }));
        assert_eq!(read_loadout(d, key).stamina_regen, 3);
        (RelicCollectOutcome::Collected, 10)
    } else if rank == 2 {
        assert_eq!(effect, None);
        assert_eq!(read_loadout(d, key).stamina_regen, 3);
        (RelicCollectOutcome::ReplacedActive, 10)
    } else {
        assert_eq!(
            effect,
            Some(
                ArmyRelicEffect {
                    rank, expires_at: end + Into::<u32, u64>::into(crate::balance::rules::RELIC_SECONDS_PER_RANK) * 3,
                },
            ),
        );
        assert_eq!(read_loadout(d, key).stamina_regen, 0);
        (RelicCollectOutcome::ExtendedActive, 16)
    };
    let regen_percent: u64 = 100 + Into::<u8, u64>::into(rank) * crate::rules::STAMINA_REGEN_RELIC_STEP_PERCENT.into();
    let attack_cost: u64 = crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_attack_req.into();
    let at_pickup = stamina_at(d, key, now);
    assert_eq!(at_pickup, 80 + 10 * regen_percent / 100 - attack_cost);
    assert_eq!(stamina_at(d, key, now + 10 * regen_tick()) - at_pickup, gain);

    let mut found = None;
    for (_, event) in spy.get_events().emitted_by(d.games).events {
        if *event.keys.span().at(0) != selector!("StoryEvent") {
            continue;
        }
        let mut data = event.data.span();
        let story: Option<Story> = Serde::deserialize(ref data);
        if let Some(Story::RelicCollected(receipt)) = story {
            assert_eq!(receipt.site_id, site.entity_id);
            found = Some(receipt.outcome);
        }
    }
    assert_eq!(found, Some(expected));
}

#[test_case(65535_u64)]
#[test_case(65536_u64)]
fn a_command_succeeds_with_a_long_stamina_effect(seconds_left: u64) {
    let (d, key) = stamina_regen_army(0);
    let now = regen_start();
    ready_stamina(d, key, 3, now + seconds_left);
    snforge_std::interact_with_state(
        d.games,
        || {
            let mut loadout = crate::logic::army_relics::read(key);
            crate::army_relics::set_rank(ref loadout, RelicKind::Blade, 1);
            crate::logic::army_relics::write(key, loadout);
        },
    );
    let command = Command::ApplyRelic(
        crate::relics::ApplyRelic { entity_id: key.explorer_id, kind: RelicKind::Blade, expected_rank: 1 },
    );
    assert!(execute_in_game(d, key.game_id, command, now + 1));
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::army_relics::effect(stamina_effect_key(key))),
        Some(crate::army_relics::ArmyRelicEffect { rank: 3, expires_at: now + seconds_left }),
    );
}
