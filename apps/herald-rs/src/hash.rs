use starknet_crypto::{Felt as StarkFelt, poseidon_hash_many};

use crate::felt::Felt;

pub fn stark(value: Felt) -> StarkFelt {
    StarkFelt::from_bytes_be(&value.to_bytes_be())
}

pub fn stark_hex(hex: &str) -> StarkFelt {
    StarkFelt::from_hex(hex).expect("a table salt is a felt")
}

pub fn poseidon(values: &[StarkFelt]) -> StarkFelt {
    poseidon_hash_many(values)
}

pub fn remainder(value: StarkFelt, modulus: u64) -> u64 {
    value.to_bytes_be().iter().fold(0u64, |acc, byte| ((acc as u128 * 256 + *byte as u128) % modulus as u128) as u64)
}

pub fn halves(value: StarkFelt) -> (StarkFelt, StarkFelt) {
    let bytes = value.to_bytes_be();
    (StarkFelt::from_bytes_be_slice(&bytes[16..]), StarkFelt::from_bytes_be_slice(&bytes[..16]))
}

pub fn felt_of(value: StarkFelt) -> Felt {
    Felt::parse(&value.to_hex_string()).expect("a Poseidon hash is a felt")
}
