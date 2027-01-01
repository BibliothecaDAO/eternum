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

pub fn equip(game_id: u32, actor: ContractAddress, command: crate::names::SetAccountSkin, dev: bool) {
    let crate::names::SetAccountSkin { slot, skin } = command;
    assert!(wearable(game_id, actor, slot, skin, dev), "skin not held for slot");
    let key = (actor, slot);
    if crate::state::read().entry.equipped_skins.read(key) == Some(skin) {
        return;
    }
    crate::state::write().entry.equipped_skins.write(key, Some(skin));
    crate::logic::race::emit('EquippedSkin', key, skin);
}

fn wearable(game_id: u32, actor: ContractAddress, slot: u8, skin: u16, dev: bool) -> bool {
    if slot == 0 {
        let Some(family) = skin.try_into() else {
            return false;
        };
        let wonder = if family == crate::names::WONDER_REALM_SKIN {
            let entity_id = crate::state::read().games.open_homes.read((game_id, actor));
            match crate::logic::structures::structure(crate::resources::ResourceKey { game_id, entity_id }) {
                Some(home) => home.owner == actor && home.metadata.has_wonder,
                None => false,
            }
        } else {
            false
        };
        return crate::names::holds_realm_skin(holds(actor, skin), 1, wonder, dev, family);
    }
    if skin == 0 {
        return slot <= 3;
    }
    if !holds(actor, skin) {
        return false;
    }
    if slot == 1 + Into::<crate::troops::TroopType, u8>::into(crate::troops::TroopType::Knight) {
        for knight in crate::names::KNIGHT_SKINS.span() {
            if *knight == skin {
                return true;
            }
        }
    }
    slot == 1
        + Into::<crate::troops::TroopType, u8>::into(crate::troops::TroopType::Archer)
            && skin == crate::names::GIFT_ARCHER_SKIN
}
