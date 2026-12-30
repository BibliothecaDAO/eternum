use snforge_std::interact_with_state;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use super::entry::IHomeGrantsSafeDispatcherTrait;

fn glory(amount: u32) -> u128 {
    amount.into() * RESOURCE_PRECISION
}

fn realm() -> (super::Deployment, ResourceKey) {
    let d = super::registrar::setup();
    let (_, home, _) = super::registrar::expedition_home(d);
    (d, home)
}

fn won(d: super::Deployment, home: ResourceKey) -> u128 {
    interact_with_state(d.games, || crate::logic::race::member(home).glory)
}

fn credit(d: super::Deployment, home: ResourceKey, amount: u32) {
    interact_with_state(d.games, || crate::logic::glory::credit(home, glory(amount), 0, 0));
}

fn lifetime(d: super::Deployment, account: starknet::ContractAddress) -> u128 {
    interact_with_state(d.games, || crate::logic::glory::lifetime(account))
}

fn owner(d: super::Deployment, home: ResourceKey) -> starknet::ContractAddress {
    interact_with_state(d.games, || crate::logic::structures::owner(home))
}

#[feature("safe_dispatcher")]
fn carry(d: super::Deployment, caller: starknet::ContractAddress, carry: crate::glory::GloryCarry) -> bool {
    snforge_std::start_cheat_caller_address(d.games, caller);
    let carried = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }.carry_glory(carry).is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    carried
}

#[test]
fn the_glory_a_realm_wins_also_grows_its_owner_s_lifetime_glory() {
    let (d, home) = realm();
    credit(d, home, 1000);
    credit(d, home, 200);
    assert_eq!(lifetime(d, owner(d, home)), glory(1200));
    assert_eq!(won(d, home), glory(1200));
}

#[test]
fn season_one_glory_is_carried_once_per_account_to_its_last_fraction_by_the_ledger_operator_into_lifetime_glory_alone() {
    let (d, home) = realm();
    super::entry::set_operator(d, super::authority());
    let account = owner(d, home);
    let held = glory(629) + RESOURCE_PRECISION / 4;
    let season_one = crate::glory::GloryCarry { account, glory: held };
    assert!(!carry(d, account, season_one));
    assert!(!carry(d, super::authority(), crate::glory::GloryCarry { glory: 0, ..season_one }));
    assert!(carry(d, super::authority(), season_one));
    assert!(carry(d, super::authority(), season_one));
    assert!(carry(d, super::authority(), crate::glory::GloryCarry { glory: held + 1, ..season_one }));
    assert_eq!(lifetime(d, account), held);
    assert_eq!(won(d, home), 0);
    credit(d, home, 10);
    assert_eq!(lifetime(d, account), held + glory(10));
}
