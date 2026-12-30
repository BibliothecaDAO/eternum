use starknet::account::Call;

pub const MAX_DEVICES: u8 = 8;
pub const VRF_STAMP_TAG: felt252 = 'VRF1';
pub const DEVICE_CHANGE: felt252 = 'REALMS_DEVICE_CHANGE';
pub const ADD_DEVICE: felt252 = 'ADD';
pub const REVOKE_DEVICE: felt252 = 'REVOKE';

#[starknet::interface]
pub trait IRealmsAccount<TState> {
    fn __execute__(self: @TState, calls: Array<Call>);
    fn __validate__(self: @TState, calls: Array<Call>) -> felt252;
    /// SNIP-6: `'VALID'` when `signature` is `[device_key, r, s]` from a registered device, otherwise 0.
    fn is_valid_signature(self: @TState, hash: felt252, signature: Array<felt252>) -> felt252;
    fn add_device(ref self: TState, device_key: felt252, guardian_r: felt252, guardian_s: felt252);
    /// Anyone may submit a guardian-signed revocation.
    fn revoke_device(ref self: TState, device_key: felt252, guardian_r: felt252, guardian_s: felt252);
    fn upgrade(ref self: TState);
    fn is_device(self: @TState, device_key: felt252) -> bool;
    /// The number of device changes applied; the guardian signs the next change with this plus one.
    fn device_change_counter(self: @TState) -> u64;
    /// Replaces the registry's `owner_of`: names the player behind an actor address.
    fn realms_id(self: @TState) -> felt252;
}

pub fn device_change_hash(
    chain_id: felt252, account: starknet::ContractAddress, action: felt252, device_key: felt252, counter: u64,
) -> felt252 {
    core::poseidon::poseidon_hash_span(
        array![DEVICE_CHANGE, chain_id, account.into(), action, device_key, counter.into()].span(),
    )
}

#[starknet::contract(account)]
pub mod RealmsAccount {
    use core::ecdsa::check_ecdsa_signature;
    use core::num::traits::Zero;
    use starknet::account::Call;
    use starknet::storage::{Map, StoragePathEntry, StoragePointerReadAccess, StoragePointerWriteAccess};
    use starknet::syscalls::{call_contract_syscall, get_class_hash_at_syscall, replace_class_syscall};
    use starknet::{
        ContractAddress, SyscallResultTrait, VALIDATED, get_caller_address, get_contract_address, get_tx_info,
    };
    use crate::games::{Authentication, IGamesAuthenticationDispatcher, IGamesAuthenticationDispatcherTrait};
    use super::{
        ADD_DEVICE, IRealmsAccount, IRealmsAccountDispatcher, IRealmsAccountDispatcherTrait, MAX_DEVICES, REVOKE_DEVICE,
        device_change_hash,
    };

    #[storage]
    pub struct Storage {
        pub realms_id: felt252,
        pub games: ContractAddress,
        pub device_change_counter: u64,
        pub device_count: u8,
        pub devices: Map<felt252, bool>,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        DeviceAdded: DeviceChanged,
        DeviceRevoked: DeviceChanged,
    }

    #[derive(Drop, starknet::Event)]
    pub struct DeviceChanged {
        #[key]
        pub device_key: felt252,
        pub counter: u64,
    }

    #[constructor]
    pub fn constructor(ref self: ContractState, realms_id: felt252, games: ContractAddress) {
        assert!(realms_id.is_non_zero(), "zero realms id");
        assert!(games.is_non_zero(), "zero games");
        self.realms_id.write(realms_id);
        self.games.write(games);
    }

    #[abi(embed_v0)]
    impl RealmsAccountImpl of IRealmsAccount<ContractState> {
        fn __execute__(self: @ContractState, calls: Array<Call>) {
            assert!(get_caller_address().is_zero(), "invalid caller");
            let version: u256 = get_tx_info().unbox().version.into();
            assert!(version.low == 3, "invalid tx version");
            self.assert_stamped_call_count(calls.len());
            for call in calls {
                call_contract_syscall(call.to, call.selector, call.calldata).unwrap_syscall();
            }
        }

        fn __validate__(self: @ContractState, calls: Array<Call>) -> felt252 {
            self.assert_stamped_call_count(calls.len());
            let tx_info = get_tx_info().unbox();
            let signature = if tx_info.signature.len() == 9 {
                tx_info.signature.slice(0, 3)
            } else {
                tx_info.signature
            };
            assert!(self.is_signed_by_device(tx_info.transaction_hash, signature), "invalid signature");
            VALIDATED
        }

        fn is_valid_signature(self: @ContractState, hash: felt252, signature: Array<felt252>) -> felt252 {
            if self.is_signed_by_device(hash, signature.span()) {
                VALIDATED
            } else {
                0
            }
        }

        fn add_device(ref self: ContractState, device_key: felt252, guardian_r: felt252, guardian_s: felt252) {
            if self.devices.entry(device_key).read() {
                return;
            }
            let counter = self.consume_guardian_change(ADD_DEVICE, device_key, guardian_r, guardian_s);
            let device_count = self.device_count.read();
            assert!(device_count < MAX_DEVICES, "device limit");
            self.devices.entry(device_key).write(true);
            self.device_count.write(device_count + 1);
            self.emit(Event::DeviceAdded(DeviceChanged { device_key, counter }));
        }

        fn revoke_device(ref self: ContractState, device_key: felt252, guardian_r: felt252, guardian_s: felt252) {
            if !self.devices.entry(device_key).read() {
                let counter = self.device_change_counter.read() + 1;
                if self.is_approved_by_guardian(REVOKE_DEVICE, device_key, counter, guardian_r, guardian_s) {
                    self.device_change_counter.write(counter);
                }
                return;
            }
            let counter = self.consume_guardian_change(REVOKE_DEVICE, device_key, guardian_r, guardian_s);
            self.devices.entry(device_key).write(false);
            self.device_count.write(self.device_count.read() - 1);
            self.emit(Event::DeviceRevoked(DeviceChanged { device_key, counter }));
        }

        fn upgrade(ref self: ContractState) {
            let account = get_contract_address();
            assert!(get_caller_address() == account, "only the account upgrades");
            let approved = self.authentication().account_class;
            if get_class_hash_at_syscall(account).unwrap_syscall() == approved {
                return;
            }
            replace_class_syscall(approved).unwrap_syscall();
            IRealmsAccountDispatcher { contract_address: account }.upgrade();
        }

        fn is_device(self: @ContractState, device_key: felt252) -> bool {
            self.devices.entry(device_key).read()
        }

        fn device_change_counter(self: @ContractState) -> u64 {
            self.device_change_counter.read()
        }

        fn realms_id(self: @ContractState) -> felt252 {
            self.realms_id.read()
        }
    }

    #[generate_trait]
    impl InternalImpl of InternalTrait {
        fn authentication(self: @ContractState) -> Authentication {
            IGamesAuthenticationDispatcher { contract_address: self.games.read() }.authentication()
        }

        fn assert_stamped_call_count(self: @ContractState, count: usize) {
            let signature = get_tx_info().unbox().signature;
            if signature.len() == 9 {
                assert!(*signature[3] == super::VRF_STAMP_TAG, "invalid stamp tag");
                assert!(count == 1, "one stamped call");
            }
        }

        /// The guardian signs each change for the next counter, so a change applies once and in order.
        fn consume_guardian_change(
            ref self: ContractState, action: felt252, device_key: felt252, guardian_r: felt252, guardian_s: felt252,
        ) -> u64 {
            let counter = self.device_change_counter.read() + 1;
            assert!(
                self.is_approved_by_guardian(action, device_key, counter, guardian_r, guardian_s),
                "invalid guardian signature",
            );
            self.device_change_counter.write(counter);
            counter
        }

        fn is_approved_by_guardian(
            self: @ContractState,
            action: felt252,
            device_key: felt252,
            counter: u64,
            guardian_r: felt252,
            guardian_s: felt252,
        ) -> bool {
            let hash = device_change_hash(
                get_tx_info().unbox().chain_id, get_contract_address(), action, device_key, counter,
            );
            check_ecdsa_signature(hash, self.authentication().guardian_public_key, guardian_r, guardian_s)
        }

        fn is_signed_by_device(self: @ContractState, hash: felt252, signature: Span<felt252>) -> bool {
            if signature.len() != 3 {
                return false;
            }
            let device_key = *signature[0];
            self.devices.entry(device_key).read()
                && check_ecdsa_signature(hash, device_key, *signature[1], *signature[2])
        }
    }
}
