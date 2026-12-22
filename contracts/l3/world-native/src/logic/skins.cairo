use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};

pub fn holds(account: ContractAddress, skin: u16) -> bool {
    crate::state::read().entry.account_skins.read((account, skin))
}

pub fn grant(grant: crate::skins::SkinGrant) {
    assert!(crate::skins::is_account_skin(grant.skin), "skin is not granted to accounts");
    assert!(grant.account != 0.try_into().unwrap(), "invalid account");
    if holds(grant.account, grant.skin) {
        return;
    }
    crate::state::write().entry.account_skins.write((grant.account, grant.skin), true);
    crate::logic::race::emit('AccountSkin', (grant.account, grant.skin), true);
}
