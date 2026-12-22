use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};

pub fn holds(account: ContractAddress, skin: u16) -> bool {
    crate::state::read().entry.account_skins.read((account, skin))
}

pub fn grant(grant: crate::skins::SkinGrant) {
    assert!(crate::skins::is_granted_by_hand(grant.skin), "skin is not granted by hand");
    assert!(grant.account != 0.try_into().unwrap(), "invalid account");
    give(grant.account, grant.skin);
}

pub fn give_knight_skins(account: ContractAddress) {
    for skin in crate::names::KNIGHT_SKINS.span() {
        give(account, *skin);
    }
}

pub fn give_archer_skin(account: ContractAddress) {
    give(account, crate::names::GIFT_ARCHER_SKIN);
}

fn give(account: ContractAddress, skin: u16) {
    if holds(account, skin) {
        return;
    }
    crate::state::write().entry.account_skins.write((account, skin), true);
    crate::logic::race::emit('AccountSkin', (account, skin), true);
}
