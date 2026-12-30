use realms_player_account::realms_account::{
    ADD_DEVICE, IRealmsAccountDispatcher, IRealmsAccountDispatcherTrait, IRealmsAccountSafeDispatcher,
    IRealmsAccountSafeDispatcherTrait, MAX_DEVICES, REVOKE_DEVICE, device_change_hash,
};
use snforge_std::signature::KeyPairTrait;
use snforge_std::signature::stark_curve::{StarkCurveKeyPair, StarkCurveKeyPairImpl, StarkCurveSignerImpl};
use snforge_std::{CheatSpan, cheat_caller_address};
use starknet::syscalls::get_class_hash_at_syscall;
use crate::games::{
    IGamesAccountsDispatcher, IGamesAccountsDispatcherTrait, IGamesAccountsSafeDispatcher,
    IGamesAccountsSafeDispatcherTrait,
};
use super::*;

const NEWCOMER: felt252 = 0x7e41;
const LAPTOP: felt252 = 0xde71ce;
const PHONE: felt252 = 0xde71cf;

fn new_guardian() -> StarkCurveKeyPair {
    KeyPairTrait::from_secret_key(0x6a4e)
}

fn approval(
    signer: StarkCurveKeyPair, account: ContractAddress, action: felt252, device_key: felt252, counter: u64,
) -> (felt252, felt252) {
    let chain_id = starknet::get_tx_info().unbox().chain_id;
    signer.sign(device_change_hash(chain_id, account, action, device_key, counter)).unwrap()
}

#[feature("safe_dispatcher")]
fn join_signed_by(
    d: Deployment, signer: StarkCurveKeyPair, realms_id: felt252, device_key: felt252, counter: u64,
) -> Result<(), Array<felt252>> {
    let (r, s) = approval(signer, player_address(d.games, realms_id), ADD_DEVICE, device_key, counter);
    IGamesAccountsSafeDispatcher { contract_address: d.games }.join(realms_id, device_key, r, s)
}

fn join(d: Deployment, realms_id: felt252, device_key: felt252, counter: u64) -> IRealmsAccountDispatcher {
    join_signed_by(d, guardian(), realms_id, device_key, counter).unwrap();
    IRealmsAccountDispatcher { contract_address: player_address(d.games, realms_id) }
}

fn revoke(account: IRealmsAccountDispatcher, device_key: felt252, counter: u64) {
    let (r, s) = approval(guardian(), account.contract_address, REVOKE_DEVICE, device_key, counter);
    account.revoke_device(device_key, r, s);
}

fn class_at(address: ContractAddress) -> ClassHash {
    get_class_hash_at_syscall(address).unwrap()
}

fn accounts_as_owner(d: Deployment) -> IGamesAccountsDispatcher {
    cheat_caller_address(d.games, authority(), CheatSpan::TargetCalls(1));
    IGamesAccountsDispatcher { contract_address: d.games }
}

#[feature("safe_dispatcher")]
fn upgrade_itself(account: IRealmsAccountDispatcher) -> Result<(), Array<felt252>> {
    let contract_address = account.contract_address;
    cheat_caller_address(contract_address, contract_address, CheatSpan::TargetCalls(1));
    IRealmsAccountSafeDispatcher { contract_address }.upgrade()
}

#[test]
fn a_join_creates_the_account_with_its_first_device_and_the_player_plays() {
    let d = setup(true);
    assert_eq!(class_at(player_address(d.games, NEWCOMER)), 0.try_into().unwrap());

    let account = join(d, NEWCOMER, LAPTOP, 1);

    assert!(account.is_device(LAPTOP));
    assert_eq!(account.realms_id(), NEWCOMER);
    assert_eq!(account.device_change_counter(), 1);
    let newcomer = Deployment { actor: account.contract_address, ..d };
    let army = acting_army(newcomer, 1);
    execute(newcomer, action(newcomer, 1));
    assert!(GameState { contract_address: d.games }.explorer(army).is_some());
}

#[test]
fn a_join_sent_twice_ends_in_the_same_state() {
    let d = setup(true);
    let account = join(d, NEWCOMER, LAPTOP, 1);

    join(d, NEWCOMER, LAPTOP, 1);

    assert!(account.is_device(LAPTOP));
    assert_eq!(account.device_change_counter(), 1);
}

#[test]
fn a_join_kept_from_before_a_revocation_is_refused() {
    let d = setup(true);
    let account = join(d, NEWCOMER, LAPTOP, 1);
    join(d, NEWCOMER, PHONE, 2);
    revoke(account, LAPTOP, 3);

    let refused = join_signed_by(d, guardian(), NEWCOMER, LAPTOP, 1).unwrap_err();

    assert_refused(refused, "invalid guardian signature");
    assert!(!account.is_device(LAPTOP));
    assert!(account.is_device(PHONE));
    assert_eq!(account.device_change_counter(), 3);
}

#[test]
fn a_join_past_the_device_limit_names_the_limit() {
    let d = setup(true);
    for index in 0..MAX_DEVICES {
        join(d, NEWCOMER, LAPTOP + index.into(), index.into() + 1);
    }

    let refused = join_signed_by(d, guardian(), NEWCOMER, 0xdead, MAX_DEVICES.into() + 1).unwrap_err();

    assert_refused(refused, "device limit");
}

#[test]
#[feature("safe_dispatcher")]
fn a_stolen_guardian_key_gets_nothing_once_it_is_replaced() {
    let d = setup(true);
    let account = join(d, NEWCOMER, LAPTOP, 1);
    let origin = class_at(account.contract_address);
    let thief = guardian();

    accounts_as_owner(d).set_guardian(new_guardian().public_key);

    assert_refused(join_signed_by(d, thief, NEWCOMER, PHONE, 2).unwrap_err(), "invalid guardian signature");
    assert!(!account.is_device(PHONE));
    assert_refused(join_signed_by(d, thief, 0xf4ee, PHONE, 1).unwrap_err(), "invalid guardian signature");
    assert_eq!(class_at(player_address(d.games, 0xf4ee)), 0.try_into().unwrap());
    let (r, s) = approval(thief, account.contract_address, REVOKE_DEVICE, LAPTOP, 2);
    let safe = IRealmsAccountSafeDispatcher { contract_address: account.contract_address };
    assert_refused(safe.revoke_device(LAPTOP, r, s).unwrap_err(), "invalid guardian signature");
    assert!(account.is_device(LAPTOP));
    assert_refused(safe.upgrade().unwrap_err(), "only the account upgrades");
    assert_eq!(class_at(account.contract_address), origin);

    join_signed_by(d, new_guardian(), NEWCOMER, PHONE, 2).unwrap();
    assert!(account.is_device(PHONE));
}

#[test]
fn an_account_moves_to_the_approved_class_keeps_its_devices_and_address_and_can_move_again() {
    let d = setup(true);
    let account = join(d, NEWCOMER, LAPTOP, 1);
    let origin = class_at(account.contract_address);
    let successor = declare_logic("SuccessorAccountFixture");
    accounts_as_owner(d).approve_account_class(successor);

    upgrade_itself(account).unwrap();

    assert_eq!(class_at(account.contract_address), successor);
    assert!(account.is_device(LAPTOP));
    assert_eq!(account.realms_id(), NEWCOMER);
    let upgraded = Deployment { actor: account.contract_address, ..d };
    let army = acting_army(upgraded, 1);
    execute(upgraded, action(upgraded, 1));
    assert!(GameState { contract_address: d.games }.explorer(army).is_some());
    let newest = join(d, 0xf4ee, PHONE, 1);
    assert_eq!(class_at(newest.contract_address), origin);

    accounts_as_owner(d).approve_account_class(origin);
    upgrade_itself(account).unwrap();
    assert_eq!(class_at(account.contract_address), origin);
    assert!(account.is_device(LAPTOP));
}

#[test]
fn an_account_already_on_the_approved_class_stays_as_it_is() {
    let d = setup(true);
    let account = join(d, NEWCOMER, LAPTOP, 1);
    let origin = class_at(account.contract_address);

    upgrade_itself(account).unwrap();

    assert_eq!(class_at(account.contract_address), origin);
    assert!(account.is_device(LAPTOP));
}

#[test]
fn an_account_refuses_an_approved_class_that_could_not_upgrade_again() {
    let d = setup(true);
    let account = join(d, NEWCOMER, LAPTOP, 1);
    let origin = class_at(account.contract_address);
    accounts_as_owner(d).approve_account_class(declare_logic("StuckAccountFixture"));

    assert!(upgrade_itself(account).is_err());

    assert_eq!(class_at(account.contract_address), origin);
    assert!(account.is_device(LAPTOP));
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_owner_sets_the_guardian_and_the_account_class() {
    let d = setup(true);
    let safe = IGamesAccountsSafeDispatcher { contract_address: d.games };
    let views = IGamesAuthenticationDispatcher { contract_address: d.games };
    let before = views.authentication();
    let successor = declare_logic("SuccessorAccountFixture");
    start_cheat_caller_address(d.games, d.actor);
    assert_refused(safe.set_guardian(new_guardian().public_key).unwrap_err(), "only domain authority");
    assert_refused(safe.approve_account_class(successor).unwrap_err(), "only domain authority");
    start_cheat_caller_address(d.games, authority());
    assert_refused(safe.set_guardian(0).unwrap_err(), "zero guardian");
    assert_refused(
        safe.approve_account_class(declare_logic("ImpostorFixture")).unwrap_err(), "class is not a player account",
    );
    assert_eq!(views.authentication(), before);

    safe.set_guardian(new_guardian().public_key).unwrap();
    safe.approve_account_class(successor).unwrap();

    let after = views.authentication();
    assert_eq!(after.guardian_public_key, new_guardian().public_key);
    assert_eq!(after.account_class, successor);
    assert_eq!(after.origin_class, before.origin_class);
}
