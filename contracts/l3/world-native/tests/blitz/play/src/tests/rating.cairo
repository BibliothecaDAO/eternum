use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::rating::{RATING_FLOOR, RATING_MAX_CHANGE, RATING_START};
use crate::fragments::{ShopItemKind, item_kind_id};
use crate::logic::blitz::rating::player_rating;
use super::fixture::seated_pair;
use super::results::settle;

fn rating(d: super::Deployment, account: ContractAddress) -> u128 {
    snforge_std::interact_with_state(d.games, || crate::logic::blitz::rating::rating_of(account))
}

fn held(d: super::Deployment, account: ContractAddress, kind: ShopItemKind) -> u16 {
    snforge_std::interact_with_state(
        d.games, || crate::state::read().entry.account_gear.read((account, item_kind_id(kind))),
    )
}

fn give(d: super::Deployment, account: ContractAddress, kind: ShopItemKind) {
    snforge_std::interact_with_state(
        d.games, || crate::state::write().entry.account_gear.write((account, item_kind_id(kind)), 1),
    );
}

fn lead(d: super::Deployment, game_id: u32, player: ContractAddress) {
    snforge_std::interact_with_state(d.games, || crate::logic::blitz::points::award(game_id, player, 10));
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
fn a_held_sword_doubles_a_gain_and_is_spent() {
    let (d, game_id, _) = seated_pair();
    give(d, d.actor, ShopItemKind::Sword);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let gain = player_rating(RATING_START, 1, 1, 2, RATING_START) - RATING_START;
    assert_eq!(rating(d, d.actor), RATING_START + gain * 2);
    assert_eq!(held(d, d.actor, ShopItemKind::Sword), 0);
}

#[test]
fn a_held_shield_halves_a_loss_and_is_spent() {
    let (d, game_id, rival) = seated_pair();
    give(d, rival, ShopItemKind::Shield);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    let loss = RATING_START - player_rating(RATING_START, 2, 1, 2, RATING_START);
    assert_eq!(rating(d, rival), RATING_START - loss / 2);
    assert_eq!(held(d, rival, ShopItemKind::Shield), 0);
}

#[test]
fn a_sword_is_kept_through_a_loss_and_a_shield_through_a_gain() {
    let (d, game_id, rival) = seated_pair();
    give(d, rival, ShopItemKind::Sword);
    give(d, d.actor, ShopItemKind::Shield);
    lead(d, game_id, d.actor);
    settle(d, game_id);
    assert_eq!(held(d, rival, ShopItemKind::Sword), 1);
    assert_eq!(held(d, d.actor, ShopItemKind::Shield), 1);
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
