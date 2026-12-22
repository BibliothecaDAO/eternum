use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
pub use world_test_support::tests::troop_management::*;
use super::building_commands::balance;
use super::fixture::{GRASSLAND, REALM_COORD, blitz_realm};
use super::play_fixture::FIXTURE_START;
use super::resource_commands::{execute_in_game, fund_troops};

const KNIGHT_T1: u8 = 26;
const FISH: u8 = 36;
const NOW: u64 = FIXTURE_START + 40;
const DAYS_LATER: u64 = FIXTURE_START + 5 * 86400;
const EAST: u8 = 0;

fn troops(amount: u128) -> u128 {
    amount * RESOURCE_PRECISION
}

fn raise(home: ResourceKey, slot: u8, amount: u128) -> Command {
    Command::CreateExplorer(
        CreateExplorer {
            slot, structure_id: home.entity_id, category: 0, tier: 0, amount: troops(amount), direction: EAST,
        },
    )
}

fn stock(d: super::Deployment, home: ResourceKey) -> u128 {
    balance(d, home, KNIGHT_T1)
}

fn armies(d: super::Deployment, home: ResourceKey) -> Span<u64> {
    IStructureOperationsDispatcher { contract_address: d.games }.home_armies(home)
}

fn army(d: super::Deployment, home: ResourceKey, id: u64) -> Option<ExplorerTroops> {
    GameState { contract_address: d.games }.resolved_explorer(ExplorerKey { game_id: home.game_id, explorer_id: id })
}

fn garrison(d: super::Deployment, home: ResourceKey) -> crate::guards::Guard {
    IGuardsDispatcher { contract_address: d.games }
        .guard(GuardKey { game_id: home.game_id, structure_id: home.entity_id, slot: 0 })
}

fn army_world() -> (super::Deployment, ResourceKey, u64) {
    let (d, home) = blitz_realm();
    fund_troops(d, home, KNIGHT_T1, troops(500));
    assert!(execute_in_game(d, home.game_id, raise(home, 0, 100), NOW));
    (d, home, *armies(d, home).at(0))
}

fn initial_stamina() -> u64 {
    crate::balance::rules::TROOP_STAMINA_CONFIG.stamina_initial.into()
}

#[test]
fn an_army_is_raised_beside_its_realm_and_pays_its_fish() {
    let (d, home, id) = army_world();
    let raised = army(d, home, id).unwrap();
    assert_eq!(stock(d, home), troops(400));
    assert_eq!(balance(d, home, FISH), troops(80));
    assert_eq!(raised.owner, home.entity_id);
    assert_eq!(raised.troops.count, troops(100));
    assert_eq!(raised.coord, crate::geometry::neighbor(REALM_COORD, EAST));
    assert_eq!(raised.troops.stamina.inline().amount, initial_stamina());
    let tile = IMapLogicDispatcher { contract_address: d.games }
        .tile(crate::geometry::tile_key(home.game_id, raised.coord))
        .unwrap();
    assert_eq!(tile.data / crate::map::BIOME_SCALE % crate::map::BYTE_RANGE, GRASSLAND.into());
}

#[test]
fn a_troop_of_any_level_takes_one_place_in_an_army_and_joins_for_free_once_made() {
    let limits = crate::balance::rules::TROOP_LIMIT_CONFIG;
    let places = troops(crate::troops::deployment_cap(limits, 0).into());
    for tier in 0_u8..3 {
        let (d, home) = blitz_realm();
        fund_troops(d, home, KNIGHT_T1 + tier, places + troops(1));
        let raise_of = |
            amount: u128,
        | Command::CreateExplorer(
            CreateExplorer { slot: 0, structure_id: home.entity_id, category: 0, tier, amount, direction: EAST },
        );
        assert!(!execute_in_game(d, home.game_id, raise_of(places + troops(1)), NOW));
        let fish = balance(d, home, FISH);
        assert!(execute_in_game(d, home.game_id, raise_of(places), NOW));
        assert_eq!(army(d, home, *armies(d, home).at(0)).unwrap().troops.count, places);
        if tier != 0 {
            assert_eq!(balance(d, home, FISH), fish);
        }
    }
}

#[test]
fn an_army_is_raised_only_in_the_first_slot() {
    let (d, home) = blitz_realm();
    fund_troops(d, home, KNIGHT_T1, troops(500));
    assert!(!execute_in_game(d, home.game_id, raise(home, 1, 100), NOW));
    assert_eq!(armies(d, home).len(), 0);
    assert_eq!(stock(d, home), troops(500));
}

#[test]
fn a_realm_raises_no_more_armies_than_its_limit() {
    let (d, home, _) = army_world();
    let second = Command::CreateExplorer(
        CreateExplorer {
            slot: 0, structure_id: home.entity_id, category: 0, tier: 0, amount: troops(100), direction: 1,
        },
    );
    assert!(!execute_in_game(d, home.game_id, second, NOW));
    assert_eq!(armies(d, home).len(), 1);
    assert_eq!(stock(d, home), troops(400));
}

#[test]
fn an_army_is_still_commanded_days_after_it_was_raised() {
    let (d, home, id) = army_world();
    let reinforce = manage(
        ManageTroops::RecruitExplorer(RecruitExplorer { explorer_id: id, amount: troops(50), supply_post: None }),
    );
    assert!(execute_in_game(d, home.game_id, reinforce, DAYS_LATER));
    let reinforced = army(d, home, id).unwrap();
    assert_eq!(reinforced.troops.count, troops(150));
    assert_eq!(stock(d, home), troops(350));
}

#[test]
fn a_removed_army_frees_its_tile_and_its_place_at_the_realm() {
    let (d, home, id) = army_world();
    assert!(execute_in_game(d, home.game_id, manage(ManageTroops::RemoveExplorer(id)), DAYS_LATER));
    assert!(army(d, home, id).is_none());
    assert_eq!(armies(d, home).len(), 0);
    assert!(execute_in_game(d, home.game_id, raise(home, 0, 100), DAYS_LATER));
    assert_eq!(armies(d, home).len(), 1);
}

#[test]
fn a_guard_is_recruited_from_the_troop_stock() {
    let (d, home) = blitz_realm();
    fund_troops(d, home, KNIGHT_T1, troops(500));
    let recruit = manage(
        ManageTroops::RecruitGuard(
            RecruitGuard {
                guard: GuardSlot { structure_id: home.entity_id, slot: 0 },
                category: TroopType::Knight,
                tier: TroopTier::T1,
                amount: troops(200),
            },
        ),
    );
    assert!(execute_in_game(d, home.game_id, recruit, NOW));
    assert_eq!(garrison(d, home).troops.count, troops(200));
    assert_eq!(stock(d, home), troops(300));
}

#[test]
fn an_army_gives_troops_to_the_guard_of_its_realm() {
    let (d, home, id) = army_world();
    let give = manage(
        ManageTroops::Transfer(
            TransferTroopsCommand {
                source: Army::Explorer(id),
                target: Army::Guard(GuardSlot { structure_id: home.entity_id, slot: 0 }),
                amount: troops(40),
                expected_source_ends: false,
                expected_target_empty: true,
                expected_loadout: 0,
            },
        ),
    );
    assert!(execute_in_game(d, home.game_id, give, DAYS_LATER));
    assert_eq!(army(d, home, id).unwrap().troops.count, troops(60));
    assert_eq!(garrison(d, home).troops.count, troops(40));
}

#[test]
fn an_army_in_a_slot_the_old_code_wrote_moves_to_its_troop_slot_once_and_keeps_it() {
    let (d, home, id) = super::fixture::blitz_army();
    let key = ExplorerKey { game_id: home.game_id, explorer_id: id };
    let typed = crate::troops::TroopSlotKey {
        game_id: home.game_id, structure_id: home.entity_id, category: 0, slot: 0,
    };
    let (day, written) = snforge_std::interact_with_state(
        d.games,
        || {
            let state = crate::state::write();
            let day = (home.game_id, home.entity_id, crate::logic::army_days::require(key), 0_u8);
            let place = (typed.game_id, typed.structure_id, typed.category, typed.slot);
            let record = state.troops.troop_slots.read(place);
            state.troops.troop_slots.write(place, Default::default());
            state.troops.slots.write(day, record);
            (day, record.value)
        },
    );
    for _ in 0..2_u8 {
        snforge_std::interact_with_state(
            d.games,
            || {
                crate::logic::army_slots::resolve(key, crate::logic::troops::explorer(key).unwrap(), None);
                assert_eq!(crate::logic::slot_rows::read(typed), Some(written));
                assert!(!crate::state::read().troops.slots.read(day).initialized);
            },
        );
    }
}
