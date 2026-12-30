use realms_player_account::games::Authentication;
use realms_player_account::realms_account::{
    ADD_DEVICE, IRealmsAccountDispatcher, IRealmsAccountDispatcherTrait, MAX_DEVICES, REVOKE_DEVICE, device_change_hash,
};
use snforge_std::signature::KeyPairTrait;
use snforge_std::signature::stark_curve::{StarkCurveKeyPair, StarkCurveKeyPairImpl, StarkCurveSignerImpl};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, start_cheat_chain_id, start_cheat_signature, start_cheat_transaction_hash,
    start_mock_call,
};
use starknet::{ContractAddress, VALIDATED};

const CHAIN: felt252 = 'REALMS_SHARD_A';
const OTHER_CHAIN: felt252 = 'REALMS_SHARD_B';
const REALMS_ID: felt252 = 0x7e41;
const TX_HASH: felt252 = 0x7a11;

fn guardian() -> StarkCurveKeyPair {
    KeyPairTrait::from_secret_key(0x6a4d)
}

fn device(index: u8) -> StarkCurveKeyPair {
    KeyPairTrait::from_secret_key(0xde71ce + index.into())
}

fn account_class() -> snforge_std::ContractClass {
    *snforge_std::declare("RealmsAccount").unwrap().contract_class()
}

fn deploy_account() -> IRealmsAccountDispatcher {
    let games: ContractAddress = 'games'.try_into().unwrap();
    let class_hash = account_class().class_hash;
    start_mock_call(
        games,
        selector!("authentication"),
        Authentication {
            origin_class: class_hash, account_class: class_hash, guardian_public_key: guardian().public_key,
        },
    );
    let (address, _) = account_class().deploy(@array![REALMS_ID, games.into()]).unwrap();
    start_cheat_chain_id(address, CHAIN);
    IRealmsAccountDispatcher { contract_address: address }
}

fn guardian_approval(
    chain_id: felt252, account: ContractAddress, action: felt252, device_key: felt252, counter: u64,
) -> (felt252, felt252) {
    guardian().sign(device_change_hash(chain_id, account, action, device_key, counter)).unwrap()
}

fn join(account: IRealmsAccountDispatcher, joining: StarkCurveKeyPair, counter: u64) {
    let (r, s) = guardian_approval(CHAIN, account.contract_address, ADD_DEVICE, joining.public_key, counter);
    account.add_device(joining.public_key, r, s);
}

fn device_signature(signer: StarkCurveKeyPair, hash: felt252) -> Array<felt252> {
    let (r, s) = signer.sign(hash).unwrap();
    array![signer.public_key, r, s]
}

fn stamped_signature(signer: StarkCurveKeyPair) -> Array<felt252> {
    let mut signature = device_signature(signer, TX_HASH);
    signature.append_span(array!['VRF1', 1, 2, 3, 4, 5].span());
    signature
}

fn one_call(account: IRealmsAccountDispatcher) -> starknet::account::Call {
    starknet::account::Call {
        to: account.contract_address, selector: selector!("is_device"), calldata: array![device(0).public_key].span(),
    }
}

#[test]
fn stamped_single_call_validates_the_original_device_signature() {
    let account = deploy_account();
    join(account, device(0), 1);
    start_cheat_transaction_hash(account.contract_address, TX_HASH);
    start_cheat_signature(account.contract_address, stamped_signature(device(0)).span());
    assert!(account.__validate__(array![one_call(account)]) == VALIDATED, "stamped device refused");
    assert!(
        account.is_valid_signature(TX_HASH, stamped_signature(device(0))) == 0,
        "message signature gained a suffix bypass",
    );
}

#[test]
fn unstamped_multicall_keeps_the_existing_validation_rule() {
    let account = deploy_account();
    join(account, device(0), 1);
    start_cheat_transaction_hash(account.contract_address, TX_HASH);
    start_cheat_signature(account.contract_address, device_signature(device(0), TX_HASH).span());
    assert!(account.__validate__(array![one_call(account), one_call(account)]) == VALIDATED, "unstamped rule changed");
}

#[test]
#[should_panic(expected: "one stamped call")]
fn stamped_multicall_is_refused_at_validation() {
    let account = deploy_account();
    join(account, device(0), 1);
    start_cheat_signature(account.contract_address, stamped_signature(device(0)).span());
    account.__validate__(array![one_call(account), one_call(account)]);
}

#[test]
#[should_panic(expected: "one stamped call")]
fn stamped_empty_invoke_is_refused_at_validation() {
    let account = deploy_account();
    join(account, device(0), 1);
    start_cheat_signature(account.contract_address, stamped_signature(device(0)).span());
    account.__validate__(array![]);
}

#[test]
#[should_panic(expected: "invalid stamp tag")]
fn unknown_nine_felt_suffix_is_not_a_stamp() {
    let account = deploy_account();
    join(account, device(0), 1);
    let mut signature = device_signature(device(0), TX_HASH);
    signature.append_span(array!['OTHER', 1, 2, 3, 4, 5].span());
    start_cheat_signature(account.contract_address, signature.span());
    account.__validate__(array![one_call(account)]);
}

#[test]
fn second_device_joins_and_revoked_device_is_refused() {
    let account = deploy_account();
    let (first, second) = (device(0), device(1));
    join(account, first, 1);
    join(account, second, 2);

    let (guardian_r, guardian_s) = guardian_approval(
        CHAIN, account.contract_address, REVOKE_DEVICE, first.public_key, 3,
    );
    account.revoke_device(first.public_key, guardian_r, guardian_s);

    assert!(account.is_valid_signature('intent', device_signature(first, 'intent')) == 0, "revoked device accepted");
    assert!(account.is_valid_signature('intent', device_signature(second, 'intent')) == VALIDATED, "device refused");
}

#[test]
fn unknown_device_is_refused() {
    let account = deploy_account();
    join(account, device(0), 1);

    assert!(
        account.is_valid_signature('intent', device_signature(device(1), 'intent')) == 0, "unknown device accepted",
    );
}

#[test]
#[should_panic(expected: "invalid signature")]
fn unknown_device_cannot_send_a_transaction() {
    let account = deploy_account();
    join(account, device(0), 1);
    let stranger = device(1);
    start_cheat_signature(account.contract_address, device_signature(stranger, TX_HASH).span());

    account.__validate__(array![]);
}

#[test]
fn a_device_change_sent_twice_changes_nothing_more() {
    let account = deploy_account();
    join(account, device(0), 1);
    join(account, device(0), 1);
    assert!(account.device_change_counter() == 1, "second add counted");

    let key = device(0).public_key;
    let (r, s) = guardian_approval(CHAIN, account.contract_address, REVOKE_DEVICE, key, 2);
    account.revoke_device(key, r, s);
    account.revoke_device(key, r, s);
    assert!(account.device_change_counter() == 2, "second revocation counted");
    assert!(!account.is_device(key), "device kept");
}

#[test]
#[should_panic(expected: "invalid guardian signature")]
fn revoking_an_absent_device_kills_the_approval_still_waiting_to_add_it() {
    let account = deploy_account();
    let key = device(0).public_key;
    let (add_r, add_s) = guardian_approval(CHAIN, account.contract_address, ADD_DEVICE, key, 1);
    let (r, s) = guardian_approval(CHAIN, account.contract_address, REVOKE_DEVICE, key, 1);
    account.revoke_device(key, r, s);
    account.revoke_device(key, r, s);
    assert!(account.device_change_counter() == 1, "the revocation must count once");

    account.add_device(key, add_r, add_s);
}

#[test]
fn a_stranger_cannot_use_up_a_waiting_approval() {
    let account = deploy_account();
    let key = device(0).public_key;

    account.revoke_device(key, 1, 1);

    assert!(account.device_change_counter() == 0, "an unsigned revocation counted");
    join(account, device(0), 1);
    assert!(account.is_device(key), "device refused");
}

#[test]
#[should_panic(expected: "invalid guardian signature")]
fn an_approval_used_before_a_revocation_is_refused() {
    let account = deploy_account();
    let key = device(0).public_key;
    join(account, device(0), 1);
    let (r, s) = guardian_approval(CHAIN, account.contract_address, REVOKE_DEVICE, key, 2);
    account.revoke_device(key, r, s);

    join(account, device(0), 1);
}

#[test]
#[should_panic(expected: "invalid guardian signature")]
fn out_of_order_guardian_change_is_refused() {
    let account = deploy_account();

    join(account, device(0), 2);
}

#[test]
#[should_panic(expected: "invalid guardian signature")]
fn guardian_change_for_another_chain_is_refused() {
    let account = deploy_account();
    let key = device(0).public_key;
    let (r, s) = guardian_approval(OTHER_CHAIN, account.contract_address, ADD_DEVICE, key, 1);

    account.add_device(key, r, s);
}

#[test]
#[should_panic(expected: "invalid guardian signature")]
fn guardian_change_for_another_account_is_refused() {
    let account = deploy_account();
    let key = device(0).public_key;
    let (r, s) = guardian_approval(CHAIN, 'other account'.try_into().unwrap(), ADD_DEVICE, key, 1);

    account.add_device(key, r, s);
}

#[test]
#[should_panic(expected: "device limit")]
fn device_set_is_bounded() {
    let account = deploy_account();
    for index in 0..MAX_DEVICES {
        join(account, device(index), index.into() + 1);
    }

    join(account, device(MAX_DEVICES), MAX_DEVICES.into() + 1);
}

#[test]
#[should_panic(expected: "only the account upgrades")]
fn a_stranger_cannot_upgrade_an_account() {
    deploy_account().upgrade();
}

#[test]
#[should_panic(expected: "invalid signature")]
fn a_five_part_signature_no_longer_adds_a_device() {
    let account = deploy_account();
    let joining = device(0);
    let (r, s) = joining.sign(TX_HASH).unwrap();
    let (guardian_r, guardian_s) = guardian_approval(
        CHAIN, account.contract_address, ADD_DEVICE, joining.public_key, 1,
    );
    start_cheat_transaction_hash(account.contract_address, TX_HASH);
    start_cheat_signature(account.contract_address, array![joining.public_key, r, s, guardian_r, guardian_s].span());

    account.__validate__(array![]);
}
