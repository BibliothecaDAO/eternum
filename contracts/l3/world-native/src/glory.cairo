#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct GloryCarry {
    pub account: starknet::ContractAddress,
    pub glory: u128,
}
