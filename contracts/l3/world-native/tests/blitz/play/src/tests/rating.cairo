use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::rating::{RATING_FLOOR, RATING_MAX_CHANGE, RATING_START};
use crate::fragments::{ShopItemKind, item_kind_id};
use crate::logic::blitz::rating::{player_rating, soft_reset};
use super::fixture::{open_season, seated_pair};
use super::results::settle;

fn rating(d: super::Deployment, account: ContractAddress) -> u128 {
    snforge_std::interact_with_state(
        d.games, || crate::logic::blitz::rating::rating_of(account, crate::logic::blitz::season::current()),
    )
}

fn held(d: super::Deployment, season: u32, account: ContractAddress, kind: ShopItemKind) -> u16 {
    snforge_std::interact_with_state(
        d.games, || crate::state::read().entry.account_items.read((season, account, item_kind_id(kind))),
    )
}

fn give(d: super::Deployment, season: u32, account: ContractAddress, kind: ShopItemKind) {
    snforge_std::interact_with_state(
        d.games, || crate::state::write().entry.account_items.write((season, account, item_kind_id(kind)), 1),
    );
}

fn lead(d: super::Deployment, game_id: u32, player: ContractAddress) {
    snforge_std::interact_with_state(
        d.games, || {
            crate::logic::blitz::points::award(game_id, player, 10, starknet::get_block_timestamp())
        },
    );
}

#[test]
fn a_settled_match_rates_its_winner_up_and_its_loser_down() {
    let (d, game_id, rival) = seated_pair();
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let gain = player_rating(RATING_START, 1, 1, 2, RATING_START) - RATING_START;
    let loss = RATING_START - player_rating(RATING_START, 2, 1, 2, RATING_START);
    assert!(gain > 0 && gain <= RATING_MAX_CHANGE && loss > 0 && loss <= RATING_MAX_CHANGE);
    assert_eq!(rating(d, d.actor), RATING_START + gain);
    assert_eq!(rating(d, rival), RATING_START - loss);
}

#[test]
fn a_sword_from_the_seasons_shop_doubles_a_gain_and_is_spent() {
    let (d, game_id, _) = seated_pair();
    open_season(d, game_id);
    give(d, game_id, d.actor, ShopItemKind::Sword);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let gain = player_rating(RATING_START, 1, 1, 2, RATING_START) - RATING_START;
    assert_eq!(rating(d, d.actor), RATING_START + gain * 2);
    assert_eq!(held(d, game_id, d.actor, ShopItemKind::Sword), 0);
}

#[test]
fn a_shield_from_the_seasons_shop_halves_a_loss_and_is_spent() {
    let (d, game_id, rival) = seated_pair();
    open_season(d, game_id);
    give(d, game_id, rival, ShopItemKind::Shield);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let loss = RATING_START - player_rating(RATING_START, 2, 1, 2, RATING_START);
    assert_eq!(rating(d, rival), RATING_START - loss / 2);
    assert_eq!(held(d, game_id, rival, ShopItemKind::Shield), 0);
}

#[test]
fn a_sword_from_another_season_is_not_used() {
    let (d, game_id, _) = seated_pair();
    open_season(d, game_id);
    give(d, game_id + 1, d.actor, ShopItemKind::Sword);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let gain = player_rating(RATING_START, 1, 1, 2, RATING_START) - RATING_START;
    assert_eq!(rating(d, d.actor), RATING_START + gain);
    assert_eq!(held(d, game_id + 1, d.actor, ShopItemKind::Sword), 1);
}

#[test]
fn a_sword_is_kept_through_a_loss_and_a_shield_through_a_gain() {
    let (d, game_id, rival) = seated_pair();
    open_season(d, game_id);
    give(d, game_id, rival, ShopItemKind::Sword);
    give(d, game_id, d.actor, ShopItemKind::Shield);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    assert_eq!(held(d, game_id, rival, ShopItemKind::Sword), 1);
    assert_eq!(held(d, game_id, d.actor, ShopItemKind::Shield), 1);
}

#[test]
fn a_new_season_softly_resets_a_rating_once_at_its_first_rated_match() {
    let (d, game_id, _) = seated_pair();
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let won = rating(d, d.actor);
    open_season(d, game_id);
    assert_eq!(rating(d, d.actor), soft_reset(won));
    assert_eq!(soft_reset(1400), 1200);
    assert_eq!(soft_reset(600), 800);
    assert_eq!(soft_reset(RATING_START), RATING_START);
}

#[test]
fn the_authority_names_the_current_season() {
    let (d, game_id, _) = seated_pair();
    open_season(d, game_id);
    assert_eq!(snforge_std::interact_with_state(d.games, || crate::logic::blitz::season::current()), game_id);
}

#[test]
fn players_level_on_points_move_alike() {
    let (d, game_id, rival) = seated_pair();
    settle(d, game_id);
    assert_eq!(rating(d, d.actor), player_rating(RATING_START, 1, 2, 2, RATING_START));
    assert_eq!(rating(d, rival), rating(d, d.actor));
}

#[test]
fn a_better_place_never_rates_lower_and_no_rating_falls_under_the_floor() {
    let mut previous = player_rating(RATING_START, 1, 1, 6, RATING_START);
    for rank in 2_u16..7 {
        let next = player_rating(RATING_START, rank, 1, 6, RATING_START);
        assert!(previous > next);
        previous = next;
    }
    assert_eq!(player_rating(RATING_FLOOR, 6, 1, 6, RATING_FLOOR), RATING_FLOOR);
    assert_eq!(player_rating(RATING_START, 1, 1, 1, RATING_START), RATING_START);
}

#[test]
fn games_answer_an_account_s_blitz_rating_through_the_prizes_slot() {
    let (d, game_id, rival) = seated_pair();
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let view = |account: ContractAddress| {
        crate::games::IGamesSlotsDispatcherTrait::family_view(
            crate::games::IGamesSlotsDispatcher { contract_address: d.games },
            crate::game::BLITZ,
            crate::slots::PRIZES,
            array![account.into()].span(),
        )
    };
    assert_eq!(view(d.actor), array![rating(d, d.actor).into()].span());
    assert_eq!(view(rival), array![rating(d, rival).into()].span());
    assert!(rating(d, d.actor) != rating(d, rival));
}
