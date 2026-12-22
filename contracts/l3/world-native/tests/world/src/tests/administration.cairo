use realms_vrf_verifier::vendor::ecvrf::{Point, Proof};
use snforge_std::fs::{FileTrait, read_txt};
use snforge_std::{
    start_cheat_resource_bounds_global, start_cheat_signature_global, start_cheat_transaction_hash_global,
    start_cheat_transaction_version_global, stop_cheat_caller_address,
};
use starknet::syscalls::get_class_hash_at_syscall;
use crate::fragments::{PackCredit, SealCredit, ShopItemKind, ShopPackId, offer, pack_id_index};
use crate::games::{
    IGamesPlaySafeDispatcher, IGamesRandomnessDispatcher, IGamesRandomnessSafeDispatcher,
    IGamesRandomnessSafeDispatcherTrait, IGamesRolesSafeDispatcher,
};
use super::*;
use super::entry::{IHomeGrantsSafeDispatcher, IHomeGrantsSafeDispatcherTrait, set_operator};

const VECTOR_WIDTH: usize = 9;

#[derive(Drop, Serde)]
struct Stamp {
    key: Point,
    transaction_hash: felt252,
    proof: Proof,
    root: felt252,
}

fn stamp(index: usize) -> Stamp {
    let values = read_txt(@FileTrait::new("../../../vrf-verifier/tests/vectors.txt")).span();
    let mut vector = values.slice(1 + index * VECTOR_WIDTH, VECTOR_WIDTH);
    Serde::deserialize(ref vector).unwrap()
}

fn set_key(d: Deployment, key: Point) {
    start_cheat_caller_address(d.games, authority());
    IGamesRandomnessDispatcher { contract_address: d.games }.set_randomness(key, TEST_L2_GAS_BOUND);
}

#[feature("safe_dispatcher")]
fn play_stamped(d: Deployment, action: TestAction, stamp: Stamp) -> Result<(), Array<felt252>> {
    declare_logic("Verifier");
    start_cheat_transaction_version_global(3);
    start_cheat_resource_bounds_global(
        array![
            starknet::ResourcesBounds { resource: 'L1_GAS', max_amount: 0, max_price_per_unit: 0 },
            starknet::ResourcesBounds { resource: 'L2_GAS', max_amount: TEST_L2_GAS_BOUND, max_price_per_unit: 0 },
            starknet::ResourcesBounds { resource: 'L1_DATA', max_amount: 0, max_price_per_unit: 0 },
        ]
            .span(),
    );
    start_cheat_transaction_hash_global(stamp.transaction_hash);
    let mut signature = array![0, 0, 0, realms_vrf_verifier::STAMP_TAG];
    stamp.proof.serialize(ref signature);
    start_cheat_signature_global(signature.span());
    let release = play_fixture::pins(d.games, action.game_id);
    play_fixture::caller(d.games, action.actor, play_fixture::FIXTURE_START);
    IGamesPlaySafeDispatcher { contract_address: d.games }
        .play(action.game_id, release, play_fixture::encode(action.command))
}

fn army_stands(d: Deployment, army: ExplorerKey) -> bool {
    GameState { contract_address: d.games }.explorer(army).is_some()
}

fn administration(d: Deployment) -> Array<felt252> {
    let mut facts = play_fixture::gameplay_snapshot(d.games);
    let roles = IGamesRolesDispatcher { contract_address: d.games };
    let randomness = IGamesRandomnessDispatcher { contract_address: d.games };
    let releases = IReleasesDispatcher { contract_address: d.games };
    let authentication = IGamesAuthenticationDispatcher { contract_address: d.games }.authentication();
    (roles.owner(), roles.launcher(), authentication.account_class, authentication.guardian_public_key)
        .serialize(ref facts);
    randomness.vrf_public_key().serialize(ref facts);
    randomness.l2_gas_bound().serialize(ref facts);
    releases.release(1).serialize(ref facts);
    releases.release_classes(1).serialize(ref facts);
    for game_id in 1_u32..3 {
        releases.game_release(game_id).serialize(ref facts);
    }
    facts
}

#[test]
fn an_upgrade_keeps_every_game_release_and_role_and_the_games_play_on() {
    let d = setup(true);
    set_key(d, stamp(0).key);
    set_launcher(d, d.actor);
    let first = acting_army(d, 1);
    execute(d, action(d, 1));
    let before = administration(d);
    let target = declare_logic("Games");
    assert!(get_class_hash_at_syscall(d.games).unwrap() != target, "already the target class");

    start_cheat_caller_address(d.games, authority());
    IGamesRolesDispatcher { contract_address: d.games }.upgrade(target);

    assert_eq!(get_class_hash_at_syscall(d.games).unwrap(), target);
    assert_eq!(administration(d), before);
    assert!(army_stands(d, first));
    let second = acting_army(d, 2);
    assert!(!army_stands(d, second));
    play_stamped(d, action(d, 2), stamp(0)).unwrap();
    assert!(army_stands(d, second));
}

const GAMES_0X2DDEE140: felt252 = 0x2ddee1403a5e2130a1de3a2992e8a78cb045424aae3a9cd063f137ae6b6ca36;

fn games_0x2ddee140() -> ClassHash {
    let class = *snforge_std::declare_from_file("../fixtures/games-0x2ddee140.sierra")
        .unwrap()
        .contract_class()
        .class_hash;
    assert_eq!(class.into(), GAMES_0X2DDEE140);
    class
}

fn upgrade_in_place(d: Deployment, class: ClassHash) {
    start_cheat_caller_address(d.games, authority());
    IGamesRolesDispatcher { contract_address: d.games }.upgrade(class);
    stop_cheat_caller_address(d.games);
    assert_eq!(get_class_hash_at_syscall(d.games).unwrap(), class);
}

fn answer_of(result: Result<(), Array<felt252>>) -> Array<felt252> {
    match result {
        Ok(()) => array!['credited'],
        Err(refusal) => refusal,
    }
}

fn pack(d: Deployment, id: felt252, pack: ShopPackId) -> PackCredit {
    PackCredit { id, account: d.actor, pack_id: pack_id_index(pack) }
}

#[feature("safe_dispatcher")]
fn credit_answers(d: Deployment, game_id: u32) -> Array<Array<felt252>> {
    let grants = IHomeGrantsSafeDispatcher { contract_address: d.games };
    start_cheat_caller_address(d.games, authority());
    let answers = array![
        answer_of(grants.credit_pack(game_id, pack(d, 'welcome', ShopPackId::Welcome))),
        answer_of(grants.credit_pack(game_id, pack(d, 'welcome', ShopPackId::Refills10))),
        answer_of(grants.credit_pack(game_id, pack(d, 'second welcome', ShopPackId::Welcome))),
        answer_of(grants.credit_seal(game_id, SealCredit { id: 'seal', account: d.actor })),
        answer_of(grants.credit_seal(game_id, SealCredit { id: 'seal', account: authority() })),
        answer_of(grants.credit_seal(game_id, SealCredit { id: 'second seal', account: d.actor })),
    ];
    stop_cheat_caller_address(d.games);
    answers
}

#[feature("safe_dispatcher")]
fn pay_every_credit(d: Deployment, game_id: u32) -> Array<felt252> {
    let grants = IHomeGrantsSafeDispatcher { contract_address: d.games };
    start_cheat_caller_address(d.games, authority());
    for (id, sold) in array![
        ('welcome', ShopPackId::Welcome), ('expedition', ShopPackId::Expedition),
        ('ten refills', ShopPackId::Refills10), ('ten rerolls', ShopPackId::Rerolls10),
        ('ten fills', ShopPackId::FillRelics10),
    ] {
        grants.credit_pack(game_id, pack(d, id, sold)).unwrap();
    }
    grants.credit_seal(game_id, SealCredit { id: 'seal', account: d.actor }).unwrap();
    stop_cheat_caller_address(d.games);
    holdings(d, game_id)
}

fn holdings(d: Deployment, game_id: u32) -> Array<felt252> {
    snforge_std::interact_with_state(
        d.games,
        || {
            let mut held = array![];
            crate::logic::fragments::balance(game_id, d.actor).serialize(ref held);
            crate::logic::fragments::quest_boost_expires_at(game_id, d.actor).serialize(ref held);
            crate::state::read().entry.seals.read((game_id, d.actor)).serialize(ref held);
            for kind in array![ShopItemKind::StaminaRefill, ShopItemKind::OathReroll, ShopItemKind::FillRelics] {
                crate::logic::fragments::item_count(game_id, d.actor, kind).serialize(ref held);
            }
            held
        },
    )
}

fn refills(d: Deployment) -> u16 {
    snforge_std::interact_with_state(
        d.games, || crate::logic::fragments::item_count(1, d.actor, ShopItemKind::StaminaRefill),
    )
}

#[test]
#[feature("safe_dispatcher")]
fn a_games_0x2ddee140_upgraded_in_place_answers_its_game_and_pays_its_credits_as_before() {
    let d = setup(true);
    set_operator(d, authority());
    set_key(d, stamp(0).key);
    set_launcher(d, d.actor);
    let first = acting_army(d, 1);
    execute(d, action(d, 1));
    upgrade_in_place(d, games_0x2ddee140());
    let paid = pay_every_credit(d, 1);
    let answers = credit_answers(d, 1);
    assert_eq!(answers.at(0), @array!['credited']);
    assert_eq!(answers.at(3), @array!['credited']);
    for refused in array![1_usize, 2, 4, 5] {
        assert!(answers.at(refused) != @array!['credited']);
    }
    assert_eq!(holdings(d, 1), paid);
    let facts = administration(d);

    upgrade_in_place(d, declare_logic("Games"));

    assert_eq!(administration(d), facts);
    assert_eq!(holdings(d, 1), paid);
    assert_eq!(credit_answers(d, 1), answers);
    assert_eq!(holdings(d, 1), paid);
    assert_eq!(pay_every_credit(d, 2), paid);
    assert!(army_stands(d, first));

    let before = refills(d);
    let grants = IHomeGrantsSafeDispatcher { contract_address: d.games };
    start_cheat_caller_address(d.games, authority());
    grants.credit_boon_pack(1, pack(d, 'boon', ShopPackId::Boon), 3).unwrap();
    stop_cheat_caller_address(d.games);
    assert_eq!(refills(d), before + (*offer(ShopPackId::Boon).item_counts.span().at(0)).into());

    let second = acting_army(d, 2);
    play_stamped(d, action(d, 2), stamp(0)).unwrap();
    assert!(army_stands(d, second));
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_owner_upgrades_and_only_to_a_games_class() {
    let d = setup(true);
    let safe = IGamesRolesSafeDispatcher { contract_address: d.games };
    let current = get_class_hash_at_syscall(d.games).unwrap();
    let target = declare_logic("Games");
    set_launcher(d, d.actor);
    start_cheat_caller_address(d.games, d.actor);
    assert_refused(safe.upgrade(target).unwrap_err(), "only domain authority");
    start_cheat_caller_address(d.games, authority());
    assert!(safe.upgrade(declare_logic("MapLogic")).is_err());
    assert_eq!(get_class_hash_at_syscall(d.games).unwrap(), current);
}

#[test]
fn a_replaced_key_serves_running_games_and_refuses_the_old_keys_stamps() {
    let d = setup_with_host(true, "MapLogic", "TroopFixture", "Games");
    let (first, second) = (acting_army(d, 1), acting_army(d, 2));
    assert_eq!(*play_stamped(d, action(d, 1), stamp(0)).unwrap_err().at(0), 'invalid VRF proof');
    assert!(!army_stands(d, first));

    set_key(d, stamp(0).key);
    play_stamped(d, action(d, 1), stamp(0)).unwrap();
    assert!(army_stands(d, first));

    set_key(d, vrf_key());
    assert_eq!(*play_stamped(d, action(d, 2), stamp(1)).unwrap_err().at(0), 'invalid VRF proof');
    assert!(!army_stands(d, second));
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_owner_sets_the_randomness_and_a_bad_key_or_bound_changes_nothing() {
    let d = setup(true);
    let safe = IGamesRandomnessSafeDispatcher { contract_address: d.games };
    let randomness = IGamesRandomnessDispatcher { contract_address: d.games };
    set_launcher(d, d.actor);
    start_cheat_caller_address(d.games, d.actor);
    assert_refused(safe.set_randomness(stamp(0).key, 5).unwrap_err(), "only domain authority");
    start_cheat_caller_address(d.games, authority());
    assert_refused(safe.set_randomness(Point { x: 0, y: 0 }, 5).unwrap_err(), "invalid VRF key");
    assert_refused(safe.set_randomness(stamp(0).key, 0).unwrap_err(), "zero L2 gas bound");
    assert_eq!(randomness.vrf_public_key().x, vrf_key().x);
    assert_eq!(randomness.l2_gas_bound(), TEST_L2_GAS_BOUND);
    randomness.set_randomness(stamp(0).key, 5);
    assert_eq!(randomness.vrf_public_key().x, stamp(0).key.x);
    assert_eq!(randomness.l2_gas_bound(), 5);
}
