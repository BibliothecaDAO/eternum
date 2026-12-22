use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::achievements::Renown;
use crate::race::RaceMember;
use crate::resources::ResourceKey;

pub fn renown(key: ResourceKey) -> Renown {
    let (earned, quests) = crate::state::read().season.renown.read((key.game_id, key.entity_id));
    Renown { earned, quests }
}

pub fn credit(key: ResourceKey, glory: u128, quests: u16, contribution: u128) {
    let member = crate::logic::race::member(key);
    let grown = RaceMember { contribution: member.contribution + contribution, ..member };
    let progress = crate::logic::achievements::steps_glory(
        crate::achievements::ARCHIVIST, member.contribution, grown.contribution,
    );
    let before = renown(key);
    let after = Renown { earned: before.earned + glory + progress, quests: before.quests + quests };
    if after != before {
        crate::state::write().season.renown.write((key.game_id, key.entity_id), (after.earned, after.quests));
        crate::logic::race::emit('Renown', key, after);
    }
    let grown = RaceMember { glory: crate::logic::achievements::counted_glory(after), ..grown };
    if grown == member {
        return;
    }
    crate::state::write().season.race_members.write((key.game_id, key.entity_id), (grown.glory, grown.contribution));
    crate::logic::race::emit('RaceMember', key, grown);
    add_lifetime(crate::logic::structures::owner(key), grown.glory - member.glory);
}

pub fn carry(carry: crate::glory::GloryCarry) {
    assert!(carry.glory != 0, "invalid glory amount");
    assert!(carry.account != 0.try_into().unwrap(), "invalid account");
    if crate::state::read().season.carried_glory.read(carry.account) != 0 {
        return;
    }
    crate::state::write().season.carried_glory.write(carry.account, carry.glory);
    add_lifetime(carry.account, carry.glory);
}

pub fn lifetime(account: starknet::ContractAddress) -> u128 {
    crate::state::read().season.account_glory.read(account)
}

fn add_lifetime(account: starknet::ContractAddress, glory: u128) {
    if glory == 0 {
        return;
    }
    assert!(account != 0.try_into().unwrap(), "invalid account");
    let won = lifetime(account) + glory;
    crate::state::write().season.account_glory.write(account, won);
    crate::logic::race::emit('AccountGlory', account, won);
}

pub fn day(game_id: u32, timestamp: u64) -> u64 {
    let game = crate::logic::game::game(game_id);
    crate::days::day_of(game, crate::clock::day_unit_seconds(game), core::cmp::min(timestamp, game.end_at - 1)).index
}
