use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess};
use crate::resources::{
    CART_RESOURCES, RealmCart, RealmCartTrait, RealmHomecoming, ResourceAmount, ResourceKey, ReturningArmy,
    SettledResource, has_castle_limit,
};

#[inline(always)]
pub fn store_key(place: ResourceKey) -> ResourceKey {
    place
}

#[inline(always)]
pub fn assert_makes(_production: crate::resources::Production) {}

#[inline(never)]
pub fn store_limit(key: ResourceKey, resource_type: u8) -> Option<u128> {
    if !has_castle_limit(resource_type) {
        return None;
    }
    let base = crate::state::read().structures.structures.entry((key.game_id, key.entity_id)).base.read();
    if base.category != crate::taxonomy::REALM_CATEGORY {
        return None;
    }
    let castle_base = castle_store(base.level) * crate::rules::RESOURCE_PRECISION;
    let counts = crate::logic::buildings::counts(key);
    let steps: u128 = if rides_cart(resource_type) {
        let stables: u128 = crate::buildings::building_count(counts, crate::research::DONKEY_STABLE).into();
        let load: u128 = crate::logic::research::level(key, crate::research::PACK_LOAD_RESEARCH).into();
        stables * (load + crate::research::STABLE_STALLS.into())
    } else {
        let capacity: u128 = crate::logic::research::level(key, crate::research::TROOP_CAPACITY_RESEARCH).into();
        let mut buildings: u128 = 0;
        for category in crate::research::PRODUCERS.span() {
            if is_troop_building(*category) {
                buildings += crate::buildings::building_count(counts, *category).into();
            }
        }
        buildings * capacity
    };
    let step: u128 = crate::balance::structures::BOARD.storage_step_bps.into();
    Some(castle_base * (10000 + steps * step) / 10000)
}

pub fn is_troop_building(category: u8) -> bool {
    crate::research::output_research(category) == Some(crate::research::CONSCRIPTION_RESEARCH)
}

fn castle_store(level: u8) -> u128 {
    let board = crate::balance::structures::BOARD;
    match level {
        0 => board.settlement_resource_cap,
        1 => board.city_resource_cap,
        2 => board.kingdom_resource_cap,
        3 => board.empire_resource_cap,
        _ => panic!("invalid structure level"),
    }.into()
}

pub fn cart(key: ResourceKey, timestamp: u64) -> RealmCart {
    today(stored_cart(key), crate::logic::glory::day(key.game_id, timestamp))
}

#[inline(never)]
pub fn bring_home(home: ResourceKey, haul: ResourceAmount, stored: u128, timestamp: u64) -> u128 {
    if stored == haul.amount || !rides_cart(haul.resource_type) {
        return stored;
    }
    let cart = cart(home, timestamp);
    let waiting = cart.waiting(haul.resource_type) + haul.amount - stored;
    write_cart(home, cart.holding(haul.resource_type, waiting));
    haul.amount
}

#[inline(never)]
pub fn unload_cart(key: ResourceKey, resource_type: u8, ref store: SettledResource, unit_weight: u128, timestamp: u64) {
    if !rides_cart(resource_type) || stored_cart(key).waiting(resource_type) == 0 {
        return;
    }
    let cart = cart(key, timestamp);
    let waiting = cart.waiting(resource_type);
    let moved = crate::resources::add(
        resource_type, ref store.balance, ref store.weight, waiting, unit_weight, store.limit,
    );
    if moved != 0 {
        write_cart(key, cart.holding(resource_type, waiting - moved));
    }
}

fn rides_cart(resource_type: u8) -> bool {
    let [wheat, labor] = CART_RESOURCES;
    resource_type == wheat || resource_type == labor
}

fn stored_cart(key: ResourceKey) -> RealmCart {
    let (day, wheat, labor) = crate::state::read().resources.carts.read((key.game_id, key.entity_id));
    RealmCart { day, wheat, labor }
}

fn today(cart: RealmCart, day: u64) -> RealmCart {
    if cart.day == day {
        cart
    } else {
        RealmCart { day, wheat: 0, labor: 0 }
    }
}

fn write_cart(key: ResourceKey, cart: RealmCart) {
    crate::state::write().resources.carts.write((key.game_id, key.entity_id), (cart.day, cart.wheat, cart.labor));
    let keys = array![key.game_id.into(), key.entity_id.into()].span();
    let event = if cart.wheat == 0 && cart.labor == 0 {
        crate::logic::structures::StructureState::Event::RowDeleted(
            crate::events::RowDeleted { version: 1, model: 'RealmCart', keys },
        )
    } else {
        let mut values = array![];
        cart.serialize(ref values);
        crate::logic::structures::StructureState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'RealmCart', keys, values: values.span() },
        )
    };
    crate::logic::structures::StructureState::emit(event);
}

#[inline(never)]
pub fn send_troops_home(home: ResourceKey, day: u64, survivors: Span<ReturningArmy>) {
    if survivors.is_empty() {
        return;
    }
    crate::resources::IRealmStoresDispatcherTrait::bring_troops_home(
        crate::resources::IRealmStoresLibraryDispatcher {
            class_hash: crate::logic::release::class_of(home.game_id, crate::slots::RESOURCES),
        },
        home,
        day,
        survivors,
    );
}

pub fn homecoming(home: ResourceKey, day: u64) -> RealmHomecoming {
    let (stored_day, knights, archers, scouts) = crate::state::read()
        .resources
        .homecomings
        .read((home.game_id, home.entity_id));
    if stored_day == day {
        RealmHomecoming { day, knights, archers, scouts }
    } else {
        RealmHomecoming { day, knights: 0, archers: 0, scouts: 0 }
    }
}

pub fn write_homecoming(home: ResourceKey, returned: RealmHomecoming) {
    let RealmHomecoming { day, knights, archers, scouts } = returned;
    crate::state::write().resources.homecomings.write((home.game_id, home.entity_id), (day, knights, archers, scouts));
    let mut values = array![];
    returned.serialize(ref values);
    crate::logic::structures::StructureState::emit(
        crate::logic::structures::StructureState::Event::RowSet(
            crate::events::RowSet {
                version: 1,
                model: 'RealmHomecoming',
                keys: array![home.game_id.into(), home.entity_id.into()].span(),
                values: values.span(),
            },
        ),
    );
}
