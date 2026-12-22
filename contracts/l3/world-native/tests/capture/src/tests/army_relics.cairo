use crate::army_relics::RelicKind;
use super::registrar::*;
const START: u64 = super::play_fixture::FIXTURE_START;

fn relic_game() -> (super::Deployment, u32, u64, u64, ExplorerKey) {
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
    (d, game_id, home_id, explorer_id, key)
}

#[test]
fn a_relic_is_switched_on_free_and_once() {
    let (d, game_id, home_id, explorer_id, key) = relic_game();
    let resources = IResourceOperationsDispatcher { contract_address: d.games };
    carry_relic(d, key, RelicKind::Blade, 2);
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
fn switching_on_plunder_is_refused_even_with_a_rank_stored() {
    let (d, game_id, _, explorer_id, key) = relic_game();
    let activate = Command::ApplyRelic(
        crate::relics::ApplyRelic { entity_id: explorer_id, kind: RelicKind::Plunder, expected_rank: 1 },
    );
    assert!(!execute_in_game(d, game_id, activate, START + 450));
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::army_relics::write(
            key, crate::army_relics::ArmyRelics { plunder: 1, ..Default::default() },
        ),
    );
    assert!(!execute_in_game(d, game_id, activate, START + 450));
    assert_eq!(read_loadout(d, key).plunder, 1);
}

#[test]
fn a_archer_two_tiles_from_a_camp_cannot_attack_it() {
    let (d, game_id, _, explorer_id, key) = relic_game();
    let site = discover_camp(d, key, START + 280);
    let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let camp = crate::geometry::neighbor(army.coord, 0);
    army.troops.category = crate::troops::TroopType::Archer;
    army.coord = crate::geometry::neighbor(army.coord, 3);
    super::resource_commands::set_explorer_fixture(d.games, key, army);
    assert_eq!(crate::geometry::distance(army.coord, camp), 2);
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
}

#[test]
fn the_army_that_lands_the_last_hit_clears_the_camp_and_an_army_stepping_in_after_is_refused() {
    let (d, game_id, home_id, explorer_id, key) = relic_game();
    let site = discover_camp(d, key, START + 280);
    let mut army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let camp = crate::geometry::neighbor(army.coord, 0);
    army.troops.category = crate::troops::TroopType::Archer;
    super::resource_commands::set_explorer_fixture(d.games, key, army);
    let home = ResourceKey { game_id, entity_id: home_id };
    let second = ExplorerKey {
        game_id, explorer_id: *IStructureOperationsDispatcher { contract_address: d.games }.home_armies(home).at(1),
    };
    let follower = GameState { contract_address: d.games }.resolved_explorer(second).unwrap();
    super::resource_commands::set_explorer_fixture(
        d.games, second, crate::troops::ExplorerTroops { coord: crate::geometry::neighbor(camp, 1), ..follower },
    );
    assert!(execute_in_game(d, game_id, attack(explorer_id, site), START + 281));
    assert_eq!(cleared_by(d, site), explorer_id);
    let before = GameState { contract_address: d.games }.resolved_explorer(second).unwrap();
    assert!(!execute_in_game(d, game_id, attack(second.explorer_id, site), START + 282));
    assert_eq!(cleared_by(d, site), explorer_id);
    assert_eq!(GameState { contract_address: d.games }.resolved_explorer(second).unwrap(), before);
}

fn attack(explorer_id: u64, site: ResourceKey) -> Command {
    Command::BattleGuard(crate::commands::Battle { attacker_id: explorer_id, defender_id: site.entity_id })
}

fn cleared_by(d: super::Deployment, site: ResourceKey) -> u64 {
    snforge_std::interact_with_state(
        d.games, || crate::logic::expeditions::expedition_site(site).unwrap().clear.unwrap().explorer_id,
    )
}

fn discover_camp(d: super::Deployment, key: ExplorerKey, timestamp: u64) -> ResourceKey {
    super::progression::set_bar(
        d, key, crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_knight_max.into(), timestamp,
    );
    let army = GameState { contract_address: d.games }.resolved_explorer(key).unwrap();
    let destination = crate::geometry::neighbor(army.coord, 0);
    snforge_std::interact_with_state(
        d.games,
        || {
            let tile = crate::geometry::tile_key(key.game_id, destination);
            if crate::logic::map::tile(tile).is_none() {
                crate::logic::map::MapState::reveal(tile, 5);
            }
        },
    );
    let home = ResourceKey { game_id: key.game_id, entity_id: army.owner };
    place_camp(d, home, destination, 1, timestamp)
}


fn read_loadout(d: super::Deployment, key: ExplorerKey) -> crate::army_relics::ArmyRelics {
    snforge_std::interact_with_state(d.games, || crate::logic::army_relics::read(key))
}

fn regen_tick() -> u64 {
    crate::balance::rules::TICK_CONFIG.armies_tick_in_seconds
}

fn regen_start() -> u64 {
    START + 420
}

fn stamina_regen_army(oaths: u16) -> (super::Deployment, ExplorerKey) {
    let (d, game_id, _, explorer_id, key) = relic_game();
    carry_relic(d, key, RelicKind::StaminaRegen, 3);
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
