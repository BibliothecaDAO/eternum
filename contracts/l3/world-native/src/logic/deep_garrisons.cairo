use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
use crate::deep::GarrisonSlot;
use crate::guards::GuardKey;
use crate::resources::ResourceKey;
use crate::troops::Troops;

pub fn home(key: GuardKey) -> u64 {
    crate::state::read().deep.slots.read((key.game_id, key.structure_id, key.slot))
}

pub fn is_site(game_id: u32, structure_id: u64) -> bool {
    crate::rules::DEEP_IN_PLAY
        && crate::logic::deep_sites::site(ResourceKey { game_id, entity_id: structure_id }).is_some()
}

pub fn assert_garrison(key: GuardKey, army_home: u64, troops: Troops, context: ExecutionContext) {
    let site = crate::logic::deep_sites::site(site_key(key)).expect('missing Deep site');
    crate::logic::deep_sites::assert_settled(key.game_id, site, context);
    assert!(site.aspect != 0, "site is not claimed");
    assert!(
        crate::logic::aspects::shares_aspect(ResourceKey { game_id: key.game_id, entity_id: army_home }, site.aspect),
        "only the owner and his Aspect garrison this site",
    );
    let army_owner = crate::logic::structures::owner(ResourceKey { game_id: key.game_id, entity_id: army_home });
    let holder = home(key);
    assert!(holder == 0 || holder == army_home, "slot belongs to another player");
    let held = crate::logic::guards::guard(key).troops;
    assert!(held.count == 0 || same_type(held, troops), "slot holds another troop type");
    for slot in 0..crate::rules::DEEP_GUARD_SLOTS {
        if slot == key.slot {
            continue;
        }
        let other_home = home(GuardKey { slot, ..key });
        if other_home == 0 {
            continue;
        }
        assert!(
            other_home != army_home
                && crate::logic::structures::owner(
                    ResourceKey { game_id: key.game_id, entity_id: other_home },
                ) != army_owner,
            "you already garrison a slot here",
        );
    }
}

pub fn assert_withdraw(key: GuardKey, army_home: u64, context: ExecutionContext) {
    let site = crate::logic::deep_sites::site(site_key(key)).expect('missing Deep site');
    crate::logic::deep_sites::assert_settled(key.game_id, site, context);
    assert!(home(key) == army_home, "slot belongs to another player");
}

pub fn record(key: GuardKey, army_home: u64) {
    if crate::logic::guards::guard(key).troops.count == 0 {
        vacate(key);
    } else if home(key) == 0 {
        occupy(key, army_home);
    }
}

fn claim(site: ResourceKey, army_home: u64) -> ContractAddress {
    let army_home = ResourceKey { game_id: site.game_id, entity_id: army_home };
    let owner = crate::logic::structures::owner(army_home);
    clear(site, owner);
    crate::logic::deep_sites::hold(site, crate::logic::aspects::home_aspect(army_home));
    owner
}

pub fn clear(site: ResourceKey, owner: ContractAddress) {
    for slot in 0..crate::rules::DEEP_GUARD_SLOTS {
        let key = GuardKey { game_id: site.game_id, structure_id: site.entity_id, slot };
        vacate(key);
        let guard = crate::logic::guards::guard(key);
        if guard.troops.count != 0 || guard.destroyed_tick != 0 {
            crate::logic::guards::GuardState::save(key, Default::default());
        }
    }
    if crate::logic::structures::owner(site) != owner {
        crate::logic::structures::StructureState::transfer_owner(site, owner);
    }
}

pub fn count(site: ResourceKey) -> u64 {
    let mut held = 0;
    for slot in 0..crate::rules::DEEP_GUARD_SLOTS {
        if home(GuardKey { game_id: site.game_id, structure_id: site.entity_id, slot }) != 0 {
            held += 1;
        }
    }
    held
}

pub fn oaths_held(army_home: ResourceKey, today: u64) -> u16 {
    let game_id = army_home.game_id;
    if !crate::logic::deep_sites::is_ready(game_id, today) {
        return 0;
    }
    let aspect = crate::logic::aspects::home_aspect(army_home);
    let mut oaths = 0;
    for index in 0..crate::logic::deep_sites::site_count(crate::logic::deep_sites::size_today(game_id)) {
        let structure_id = crate::logic::deep_sites::site_id(game_id, index);
        let site = crate::logic::deep_sites::site(ResourceKey { game_id, entity_id: structure_id });
        if site.expect('missing Deep site').aspect != aspect {
            continue;
        }
        for slot in 0..crate::rules::DEEP_GUARD_SLOTS {
            let key = GuardKey { game_id, structure_id, slot };
            if home(key) == army_home.entity_id {
                oaths = oaths | crate::logic::guards::guard(key).oaths;
            }
        }
    }
    oaths
}

fn same_type(a: Troops, b: Troops) -> bool {
    a.category == b.category && a.tier == b.tier
}

fn site_key(key: GuardKey) -> ResourceKey {
    ResourceKey { game_id: key.game_id, entity_id: key.structure_id }
}

fn occupy(key: GuardKey, army_home: u64) {
    crate::state::write().deep.slots.write((key.game_id, key.structure_id, key.slot), army_home);
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    GarrisonSlot { home: army_home }.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'GarrisonSlot', keys: keys.span(), values: values.span() },
        ),
    );
    crate::logic::achievements::garrison_joined(key);
}

fn vacate(key: GuardKey) {
    if home(key) == 0 {
        return;
    }
    crate::state::write().deep.slots.write((key.game_id, key.structure_id, key.slot), 0);
    let mut keys = array![];
    key.serialize(ref keys);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'GarrisonSlot', keys: keys.span() },
        ),
    );
}

pub fn capture(taken: crate::deep::DeepCapture, timestamp: u64) {
    let home = ResourceKey { game_id: taken.site.game_id, entity_id: taken.army_home };
    if let Some(slot) = taken.slot {
        record(slot, taken.defender_home);
        if taken.army_home == 0 {
            return;
        }
        let size = if taken.defender_home == 0 {
            let troops = crate::logic::deep_sites::beast_size(taken.site);
            crate::logic::achievements::guard_beaten(home, crate::expeditions::DEEP, troops);
            troops
        } else {
            taken.defender_before
        };
        crate::logic::quest_progress::guard_beaten(home, size, timestamp);
        if crate::logic::guards::GuardState::next(taken.site, crate::rules::DEEP_GUARD_SLOTS).is_some() {
            return;
        }
        crate::logic::quest_progress::site_cleared(home, timestamp);
    }
    if taken.army_home != 0 {
        claim_site(taken.site, home, timestamp);
    }
}

fn claim_site(site: ResourceKey, home: ResourceKey, timestamp: u64) {
    let held_by = crate::logic::deep_sites::site(site).expect('missing Deep site').aspect;
    crate::logic::achievements::site_taken(home, site, held_by, timestamp);
    let previous_owner = crate::logic::structures::owner(site);
    let new_owner = claim(site, home.entity_id);
    crate::logic::stories::emit_entity_story(
        site,
        new_owner,
        crate::ownership::Story::StructureCapturedStory(
            crate::ownership::StructureCapturedStory { previous_owner, new_owner },
        ),
        timestamp,
    );
}
