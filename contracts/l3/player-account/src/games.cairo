use starknet::ClassHash;

#[derive(Copy, Drop, Serde, PartialEq, Debug, starknet::Store)]
pub struct Authentication {
    pub origin_class: ClassHash,
    pub account_class: ClassHash,
    pub guardian_public_key: felt252,
}

#[starknet::interface]
pub trait IGamesAuthentication<T> {
    fn authentication(self: @T) -> Authentication;
}
