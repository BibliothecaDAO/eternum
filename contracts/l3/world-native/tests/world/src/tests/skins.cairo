use snforge_std::{EventSpyTrait, EventsFilterTrait};
use crate::names::{
    BASE_REALM_SKIN, DEFAULT_REALM_SKIN, DEVCON_REALM_SKIN, GIFT_ARCHER_SKIN, GOLDEN_DEVCON_REALM_SKIN, KNIGHT_SKINS,
    SEASON_ONE_REALM_SKIN, STARKNET_REALM_SKIN, WONDER_REALM_SKIN,
};
use crate::skins::SkinGrant;
use super::entry::IHomeGrantsSafeDispatcherTrait;

const HOLDER: felt252 = 0xace;

#[feature("safe_dispatcher")]
fn grant(d: super::Deployment, caller: starknet::ContractAddress, account: felt252, skin: u16) -> bool {
    snforge_std::start_cheat_caller_address(d.games, caller);
    let granted = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .grant_skin(SkinGrant { account: account.try_into().unwrap(), skin })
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
    assert!(!grant(d, HOLDER.try_into().unwrap(), HOLDER, SEASON_ONE_REALM_SKIN.into()));
    assert!(!grant(d, super::authority(), HOLDER, SEASON_ONE_REALM_SKIN.into()));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
    for skin in array![
        SEASON_ONE_REALM_SKIN.into(), DEVCON_REALM_SKIN.into(), GOLDEN_DEVCON_REALM_SKIN.into(),
        STARKNET_REALM_SKIN.into(), GIFT_ARCHER_SKIN,
    ] {
        assert!(grant(d, operator, HOLDER, skin));
        assert!(grant(d, operator, HOLDER, skin));
    }
    assert_eq!(
        skin_rows(ref spy, d).span(),
        array![
            array![2, HOLDER, 2, 1, 1].span(), array![2, HOLDER, 4, 1, 1].span(), array![2, HOLDER, 5, 1, 1].span(),
            array![2, HOLDER, 6, 1, 1].span(), array![2, HOLDER, GIFT_ARCHER_SKIN.into(), 1, 1].span(),
        ]
            .span(),
    );
}

#[test]
fn a_skin_not_granted_by_hand_and_a_zero_account_are_refused() {
    let (d, operator) = setup();
    let mut spy = snforge_std::spy_events();
    for skin in array![
        DEFAULT_REALM_SKIN.into(), BASE_REALM_SKIN.into(), WONDER_REALM_SKIN.into(), GIFT_ARCHER_SKIN + 1,
    ] {
        assert!(!grant(d, operator, HOLDER, skin));
    }
    for skin in KNIGHT_SKINS.span() {
        assert!(!grant(d, operator, HOLDER, *skin));
    }
    assert!(!grant(d, operator, 0, SEASON_ONE_REALM_SKIN.into()));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
}

fn knight_rows(account: starknet::ContractAddress) -> Span<Span<felt252>> {
    let mut rows = array![];
    for skin in KNIGHT_SKINS.span() {
        rows.append(array![2, account.into(), (*skin).into(), 1, 1].span());
    }
    rows.span()
}

fn army_skins_held(d: super::Deployment, account: starknet::ContractAddress) -> Array<u16> {
    snforge_std::interact_with_state(
        d.games,
        || {
            let mut held = array![];
            for skin in KNIGHT_SKINS.span() {
                if crate::logic::skins::holds(account, *skin) {
                    held.append(*skin);
                }
            }
            if crate::logic::skins::holds(account, GIFT_ARCHER_SKIN) {
                held.append(GIFT_ARCHER_SKIN);
            }
            held
        },
    )
}

#[feature("safe_dispatcher")]
fn credit_seal(d: super::Deployment, game_id: u32, id: felt252, account: starknet::ContractAddress) -> bool {
    snforge_std::start_cheat_caller_address(d.games, super::authority());
    let credited = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .credit_seal(game_id, crate::fragments::SealCredit { id, account })
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    credited
}

#[feature("safe_dispatcher")]
fn grant_seal(d: super::Deployment, game_id: u32, account: starknet::ContractAddress) -> bool {
    snforge_std::start_cheat_caller_address(d.games, super::authority());
    let granted = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .grant_seal(game_id, account)
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    granted
}

#[test]
fn a_seal_gives_the_four_knight_skins_once_by_each_way_to_get_it() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    let credited = HOLDER.try_into().unwrap();
    let mut spy = snforge_std::spy_events();
    assert!(credit_seal(d, game_id, 'paid', credited));
    assert_eq!(skin_rows(ref spy, d).span(), knight_rows(credited));
    let mut spy = snforge_std::spy_events();
    assert!(credit_seal(d, game_id, 'paid', credited));
    assert!(!credit_seal(d, game_id, 'paid again', credited));
    assert!(grant_seal(d, game_id, credited));
    assert_eq!(skin_rows(ref spy, d).len(), 0);

    let granted = 0xbee.try_into().unwrap();
    let mut spy = snforge_std::spy_events();
    assert!(grant_seal(d, game_id, granted));
    assert_eq!(skin_rows(ref spy, d).span(), knight_rows(granted));

    let game = snforge_std::interact_with_state(d.games, || crate::logic::game::game(game_id));
    let price: u128 = crate::fragments::SEAL_FRAGMENTS.into();
    snforge_std::interact_with_state(d.games, || crate::logic::fragments::add(game_id, d.actor, price * 3));
    let mut spy = snforge_std::spy_events();
    let gift = crate::commands::Command::BuyGiftSeal(());
    assert!(super::resource_commands::execute_in_game(d, game_id, gift, game.start_main_at + 10));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
    let buy = crate::commands::Command::BuySeal(());
    assert!(super::resource_commands::execute_in_game(d, game_id, buy, game.start_main_at + 10));
    assert!(!super::resource_commands::execute_in_game(d, game_id, buy, game.start_main_at + 10));
    assert_eq!(skin_rows(ref spy, d).span(), knight_rows(d.actor));
}

#[test]
fn a_later_game_keeps_the_army_skins_and_its_seal_adds_none() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    let holder = HOLDER.try_into().unwrap();
    assert!(credit_seal(d, game_id, 'first', holder));
    let later = super::play_fixture::create_game(d.games, super::play_fixture::fixture_params('later'));
    assert!(later != game_id);
    assert_eq!(army_skins_held(d, holder).span(), KNIGHT_SKINS.span());
    let mut spy = snforge_std::spy_events();
    assert!(credit_seal(d, later, 'second', holder));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
    assert_eq!(army_skins_held(d, holder).span(), KNIGHT_SKINS.span());
}

#[test]
fn a_carried_season_one_holder_and_an_account_without_a_seal_have_no_army_skin() {
    let (d, operator) = setup();
    assert!(grant(d, operator, HOLDER, SEASON_ONE_REALM_SKIN.into()));
    let holder = HOLDER.try_into().unwrap();
    assert!(
        snforge_std::interact_with_state(
            d.games, || crate::logic::skins::holds(holder, SEASON_ONE_REALM_SKIN.into()),
        ),
    );
    assert_eq!(army_skins_held(d, holder).len(), 0);
    assert_eq!(army_skins_held(d, d.actor).len(), 0);
}

#[test]
fn the_gift_gives_the_archer_skin_alone_and_a_repair_by_hand_adds_no_row() {
    let (d, operator) = setup();
    let holder = HOLDER.try_into().unwrap();
    snforge_std::interact_with_state(d.games, || crate::logic::skins::give_archer_skin(holder));
    assert_eq!(army_skins_held(d, holder).span(), array![GIFT_ARCHER_SKIN].span());
    let mut spy = snforge_std::spy_events();
    assert!(grant(d, operator, HOLDER, GIFT_ARCHER_SKIN));
    assert_eq!(skin_rows(ref spy, d).len(), 0);
}
