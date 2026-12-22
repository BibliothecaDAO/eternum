use snforge_std::{EventSpyTrait, EventsFilterTrait};
use crate::names::{
    BASE_REALM_SKIN, DEFAULT_REALM_SKIN, DEVCON_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN, SEASON_ONE_REALM_SKIN,
    STARKNET_REALM_SKIN, WONDER_REALM_SKIN,
};
use crate::skins::SkinGrant;
use super::entry::IHomeGrantsSafeDispatcherTrait;

const HOLDER: felt252 = 0xace;

#[feature("safe_dispatcher")]
fn grant(d: super::Deployment, caller: starknet::ContractAddress, account: felt252, skin: u8) -> bool {
    snforge_std::start_cheat_caller_address(d.games, caller);
    let granted = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .grant_skin(SkinGrant { account: account.try_into().unwrap(), skin: skin.into() })
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    granted
}

fn skin_rows(ref spy: snforge_std::EventSpy, d: super::Deployment) -> Array<Span<felt252>> {
    let mut rows = array![];
    for (_, event) in spy.get_events().emitted_by(d.games).events {
        if *event.keys.at(event.keys.len() - 1) == 'AccountSkin' {
            rows.append(event.data.span());
        }
    }
    rows
}

fn setup() -> (super::Deployment, starknet::ContractAddress) {
    let d = super::registrar::setup();
    let operator = 0x0b.try_into().unwrap();
    super::entry::set_operator(d, operator);
    (d, operator)
}

#[test]
fn only_the_ledger_operator_grants_a_skin_and_a_repeat_emits_nothing() {
    let (d, operator) = setup();
    let mut spy = snforge_std::spy_events();
    assert!(!grant(d, HOLDER.try_into().unwrap(), HOLDER, SEASON_ONE_REALM_SKIN));
    assert!(!grant(d, super::authority(), HOLDER, SEASON_ONE_REALM_SKIN));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
    for skin in array![SEASON_ONE_REALM_SKIN, DEVCON_REALM_SKIN, GOLDEN_DEVCON_REALM_SKIN, STARKNET_REALM_SKIN] {
        assert!(grant(d, operator, HOLDER, skin));
        assert!(grant(d, operator, HOLDER, skin));
    }
    assert_eq!(
        skin_rows(ref spy, d).span(),
        array![
            array![2, HOLDER, 2, 1, 1].span(), array![2, HOLDER, 4, 1, 1].span(), array![2, HOLDER, 5, 1, 1].span(),
            array![2, HOLDER, 6, 1, 1].span(),
        ]
            .span(),
    );
}

#[test]
fn a_skin_no_account_can_own_and_a_zero_account_are_refused() {
    let (d, operator) = setup();
    let mut spy = snforge_std::spy_events();
    for skin in array![DEFAULT_REALM_SKIN, BASE_REALM_SKIN, WONDER_REALM_SKIN, 7] {
        assert!(!grant(d, operator, HOLDER, skin));
    }
    assert!(!grant(d, operator, 0, SEASON_ONE_REALM_SKIN));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
}
