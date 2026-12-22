use crate::rules::RESOURCE_PRECISION;

pub const LABOR: u8 = 23;
pub const WHEAT: u8 = 35;
pub const LORDS: u8 = 37;
pub const ESSENCE: u8 = 38;
pub const UNLIMITED_OUTPUT: u128 = 0xffffffffffffffffffffffffffffffff;
// Settlements before this rule wore markers down by what they produced; a season never produces this much.
const UNLIMITED_MARGIN: u128 = 0x10000000000000000;
pub const RESOURCE_RATE_SCALE: u128 = 0x10000000000000000;
pub const FIRST_TROOP_RESOURCE: u8 = 26;
pub const LAST_TROOP_RESOURCE: u8 = 34;
pub const TROOP_STORE_KINDS: [u8; 3] = [26, 29, 32];
pub const CART_RESOURCES: [u8; 2] = [WHEAT, LABOR];

/// Whether a producer's output budget is the unlimited marker, the one comparison every reader makes.
pub fn is_unlimited(output_amount_left: u128) -> bool {
    output_amount_left >= UNLIMITED_OUTPUT - UNLIMITED_MARGIN
}

pub fn is_troop_resource(resource_type: u8) -> bool {
    resource_type >= FIRST_TROOP_RESOURCE && resource_type <= LAST_TROOP_RESOURCE
}

pub fn has_castle_limit(resource_type: u8) -> bool {
    resource_type == WHEAT || resource_type == LABOR || shares_troop_store(resource_type)
}

pub fn shares_troop_store(resource_type: u8) -> bool {
    let [knights, archers, scouts] = TROOP_STORE_KINDS;
    resource_type == knights || resource_type == archers || resource_type == scouts
}

#[derive(Copy, Drop, Serde, Debug, PartialEq, starknet::Store)]
pub struct ResourceAmount {
    pub resource_type: u8,
    pub amount: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ResourceBurn {
    pub entity_id: u64,
    pub resources: Span<ResourceAmount>,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ResourceTransfer {
    pub from_entity_id: u64,
    pub to_entity_id: u64,
    pub resources: Span<ResourceAmount>,
}

#[inline(never)]
pub fn assert_unique_resources(resources: Span<ResourceAmount>) {
    let mut seen: core::dict::Felt252Dict<u128> = Default::default();
    for resource in resources {
        let id = (*resource.resource_type).into();
        assert!(seen.get(id) == 0, "duplicate transfer resource");
        seen.insert(id, 1);
    }
}

#[derive(Copy, Drop, Serde, Default, PartialEq, Debug)]
pub struct Production {
    pub building_count: u8,
    pub production_rate: u64,
    pub output_amount_left: u128,
    pub last_settled_at: u32,
    pub remainder: u8,
}

const PRODUCTION_TIME_SCALE: u128 = 0x10000000000000000;
const PRODUCTION_COUNT_SCALE: u128 = 0x1000000000000000000000000;

const PRODUCTION_REMAINDER_SCALE: u128 = 0x100000000000000000000000000;

// The cap occupies the low limb; rate, time, count and fractional output use 111 high bits.
pub impl ProductionPacking of starknet::storage_access::StorePacking<Production, felt252> {
    fn pack(value: Production) -> felt252 {
        let high = value.production_rate.into()
            + value.last_settled_at.into() * PRODUCTION_TIME_SCALE
            + value.building_count.into() * PRODUCTION_COUNT_SCALE
            + value.remainder.into() * PRODUCTION_REMAINDER_SCALE;
        u256 { low: value.output_amount_left, high }.try_into().unwrap()
    }
    fn unpack(value: felt252) -> Production {
        let value: u256 = value.into();
        Production {
            building_count: (value.high / PRODUCTION_COUNT_SCALE % 256).try_into().unwrap(),
            remainder: (value.high / PRODUCTION_REMAINDER_SCALE).try_into().unwrap(),
            production_rate: (value.high % PRODUCTION_TIME_SCALE).try_into().unwrap(),
            output_amount_left: value.low,
            last_settled_at: (value.high / PRODUCTION_TIME_SCALE % 0x100000000).try_into().unwrap(),
        }
    }
}
#[derive(Copy, Drop, Serde, Default, PartialEq, Debug, starknet::Store)]
pub struct Weight {
    pub capacity: u128,
    pub weight: u128,
}
#[derive(Copy, Drop, Serde, PartialEq, Debug)]
pub struct ResourceKey {
    pub game_id: u32,
    pub entity_id: u64,
}
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ResourceSlot {
    pub game_id: u32,
    pub entity_id: u64,
    pub resource_type: u8,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct RealmCart {
    pub day: u64,
    pub wheat: u128,
    pub labor: u128,
}

#[generate_trait]
pub impl RealmCartImpl of RealmCartTrait {
    fn waiting(self: RealmCart, resource_type: u8) -> u128 {
        if resource_type == WHEAT {
            self.wheat
        } else if resource_type == LABOR {
            self.labor
        } else {
            0
        }
    }
    fn holding(self: RealmCart, resource_type: u8, amount: u128) -> RealmCart {
        if resource_type == WHEAT {
            RealmCart { wheat: amount, ..self }
        } else {
            RealmCart { labor: amount, ..self }
        }
    }
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct RealmHomecoming {
    pub day: u64,
    pub knights: u128,
    pub archers: u128,
    pub scouts: u128,
}

#[generate_trait]
pub impl RealmHomecomingImpl of RealmHomecomingTrait {
    fn joined_by(self: RealmHomecoming, troop: u8, count: u128) -> RealmHomecoming {
        let [knights, archers, _] = TROOP_STORE_KINDS;
        if troop == knights {
            RealmHomecoming { knights: self.knights + count, ..self }
        } else if troop == archers {
            RealmHomecoming { archers: self.archers + count, ..self }
        } else {
            RealmHomecoming { scouts: self.scouts + count, ..self }
        }
    }
}

#[derive(Copy, Drop, Serde)]
pub struct ReturningArmy {
    pub troops: ResourceAmount,
    pub from_deep: bool,
}

pub fn troops_coming_home(survivors: u128, level: u16, step_bps: u16) -> u128 {
    let share = core::cmp::min(Into::<u16, u128>::into(level) * step_bps.into(), 10000);
    survivors / RESOURCE_PRECISION * share / 10000 * RESOURCE_PRECISION
}

#[starknet::interface]
pub trait IRealmStores<T> {
    fn unload_cart(ref self: T, key: ResourceKey, timestamp: u64);
    fn bring_troops_home(ref self: T, home: ResourceKey, day: u64, survivors: Span<ReturningArmy>);
}

#[derive(Copy, Drop)]
pub struct SettledResource {
    pub balance: u128,
    pub production: Production,
    pub weight: Weight,
    // A store's own limit, where it has one; the shared weight still bounds every store.
    pub limit: Option<u128>,
}

pub fn assert_resource(resource_type: u8) {
    assert!(resource_type > 0 && resource_type <= 58, "invalid resource type");
}

pub fn assert_production(resource_type: u8) {
    assert_resource(resource_type);
    assert!(resource_type < 39 || resource_type > 56, "resource has no production");
}

pub fn has_production(resource_type: u8) -> bool {
    resource_type != LORDS && (resource_type < 39 || resource_type > 56)
}

/// Pays a producer its rate for every second since it last settled.
pub fn settle(
    resource_type: u8,
    ref balance: u128,
    ref production: Production,
    ref weight: Weight,
    unit_weight: u128,
    limit: Option<u128>,
    now: u32,
) {
    settle_at_rate(resource_type, ref balance, ref production, ref weight, unit_weight, limit, now, 100);
}

fn settle_at_rate(
    resource_type: u8,
    ref balance: u128,
    ref production: Production,
    ref weight: Weight,
    unit_weight: u128,
    limit: Option<u128>,
    now: u32,
    percent: u16,
) {
    let since = production.last_settled_at;
    production.last_settled_at = now;
    if resource_type == LORDS || production.building_count == 0 {
        return;
    }
    let seconds: u128 = (now - since).into();
    let numerator = seconds * production.production_rate.into() * percent.into() + production.remainder.into();
    let mut produced = numerator / 100;
    production.remainder = (numerator % 100).try_into().unwrap();
    if resource_type != 35 && resource_type != 36 && !is_unlimited(production.output_amount_left) {
        produced = core::cmp::min(produced, production.output_amount_left);
        production.output_amount_left -= produced;
        if production.output_amount_left == 0 {
            production.remainder = 0;
        }
    }
    if produced != 0 {
        let stored = add(resource_type, ref balance, ref weight, produced, unit_weight, limit);
        if stored < produced {
            production.remainder = 0;
        }
    }
    let at_limit = match limit {
        Some(cap) => balance >= cap,
        None => false,
    };
    let weight_full = unit_weight != 0 && weight.capacity != UNLIMITED_OUTPUT && weight.weight >= weight.capacity;
    if weight_full || at_limit {
        production.remainder = 0;
    }
}

/// Stores what fits, under the shared weight and the store's own limit, and returns it: the rest is gone.
pub fn add(
    resource_type: u8, ref balance: u128, ref weight: Weight, amount: u128, unit_weight: u128, limit: Option<u128>,
) -> u128 {
    let unlimited = weight.capacity == 0xffffffffffffffffffffffffffffffff;
    let remaining = if unlimited {
        weight.capacity
    } else {
        weight.capacity - core::cmp::min(weight.capacity, weight.weight)
    };
    let total_weight = amount * unit_weight;
    let mut storable = if remaining < total_weight {
        remaining / unit_weight
    } else {
        amount
    };
    if let Some(limit) = limit {
        storable = core::cmp::min(storable, limit - core::cmp::min(limit, balance));
    }
    balance += storable;
    assert_relic_precision(resource_type, balance);
    if !unlimited {
        weight.weight += storable * unit_weight;
    }
    storable
}

pub fn spend(resource_type: u8, ref balance: u128, ref weight: Weight, amount: u128, unit_weight: u128) {
    assert!(balance >= amount, "insufficient resource balance");
    balance -= amount;
    assert_relic_precision(resource_type, balance);
    if weight.capacity != 0xffffffffffffffffffffffffffffffff {
        weight.weight -= amount * unit_weight;
    }
}

fn assert_relic_precision(resource_type: u8, balance: u128) {
    if resource_type >= 39 && resource_type <= 56 {
        assert!(balance % RESOURCE_PRECISION == 0, "fractional relic balance");
    }
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ResourceRule {
    pub resource_type: u8,
    pub unit_weight: u128,
    pub realm_rate: u64,
    pub village_rate: u64,
}

#[starknet::interface]
pub trait IResourceOperations<T> {
    fn initialize_resources(ref self: T, key: ResourceKey, capacity: u128);
    fn initialize_explorer_resources(
        ref self: T, key: ResourceKey, amount: u128, game_context: crate::commands::ResourceContext,
    );
    fn destroy_resources(ref self: T, key: ResourceKey);
    fn change_explorer_capacity(
        ref self: T, key: ResourceKey, amount: u128, increase: bool, game_context: crate::commands::ResourceContext,
    );
    fn grant_resource(
        ref self: T,
        key: ResourceKey,
        resource_type: u8,
        amount: u128,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    ) -> u128;
    fn spend_resource(
        ref self: T,
        key: ResourceKey,
        resource_type: u8,
        amount: u128,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    // Takes troops out of a structure's stock for an army; on a board the structure also pays their recipe.
    fn raise_troops(
        ref self: T,
        key: ResourceKey,
        resource_type: u8,
        amount: u128,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    fn restart_troop_clocks(ref self: T, key: ResourceKey, resource_type: u8, at: u64);
    fn start_production(
        ref self: T,
        key: ResourceKey,
        resource_type: u8,
        rate: u64,
        output: u128,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    fn stop_production(
        ref self: T,
        key: ResourceKey,
        resource_type: u8,
        rate: u64,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    // Settles every producing store, as a change to its limits must first.
    fn settle_production(ref self: T, key: ResourceKey, timestamp: u64, game_context: crate::commands::ResourceContext);
    fn assert_loot_available(
        ref self: T,
        from: ResourceKey,
        resources: Span<ResourceAmount>,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    fn take_loot(
        ref self: T,
        from: ResourceKey,
        to: ResourceKey,
        resources: Span<ResourceAmount>,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    fn change_structure_capacity(
        ref self: T,
        key: ResourceKey,
        amount: u128,
        adding: bool,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    fn spend_food(
        ref self: T,
        key: ResourceKey,
        wheat: u128,
        fish: u128,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
    fn spend_spire_fee(ref self: T, key: ResourceKey, timestamp: u64, game_context: crate::commands::ResourceContext);
}

#[starknet::interface]
pub trait IResourceDelivery<T> {
    fn queue_resource_delivery(
        ref self: T,
        key: crate::resources::ResourceKey,
        resource: crate::resources::ResourceAmount,
        travel_time: u64,
        timestamp: u64,
        game_context: crate::commands::ResourceContext,
    );
}

pub fn settle_windows(
    resource_type: u8,
    ref resource: SettledResource,
    unit_weight: u128,
    now: u32,
    windows: Span<crate::banes::BaneWindow>,
    percent: u16,
) {
    for window in windows {
        if *window.kind != crate::banes::ASH_FALL {
            continue;
        }
        settle(
            resource_type,
            ref resource.balance,
            ref resource.production,
            ref resource.weight,
            unit_weight,
            resource.limit,
            (*window.start).try_into().unwrap(),
        );
        settle_at_rate(
            resource_type,
            ref resource.balance,
            ref resource.production,
            ref resource.weight,
            unit_weight,
            resource.limit,
            (*window.end).try_into().unwrap(),
            percent,
        );
    }
    settle(
        resource_type,
        ref resource.balance,
        ref resource.production,
        ref resource.weight,
        unit_weight,
        resource.limit,
        now,
    );
}

pub fn settle_together(
    kinds: Span<u8>, stored: Span<SettledResource>, limit: u128, now: u32, effects: Option<crate::banes::BaneEffects>,
) -> Span<SettledResource> {
    let mut made = array![];
    let (mut held, mut total) = (0, 0);
    for index in 0..kinds.len() {
        let kind = *stored.at(index);
        let (amount, production) = made_since(*kinds.at(index), kind.production, now, effects);
        held += kind.balance;
        total += amount;
        made.append((amount, production));
    }
    let room = limit - core::cmp::min(limit, held);
    let full = total >= room;
    let mut settled = array![];
    for index in 0..kinds.len() {
        let (amount, mut production) = *made.at(index);
        let share = if full && total != 0 {
            amount * room / total
        } else {
            amount
        };
        if full {
            production.remainder = 0;
        }
        let kind = *stored.at(index);
        settled.append(SettledResource { balance: kind.balance + share, production, ..kind });
    }
    settled.span()
}

fn made_since(
    resource_type: u8, production: Production, now: u32, effects: Option<crate::banes::BaneEffects>,
) -> (u128, Production) {
    let mut made = SettledResource {
        balance: 0, production, weight: Weight { capacity: UNLIMITED_OUTPUT, weight: 0 }, limit: None,
    };
    let idle = production.building_count == 0 || production.last_settled_at >= now;
    if idle || effects.is_none() {
        made.production.last_settled_at = core::cmp::max(production.last_settled_at, now);
    } else {
        let effects = effects.unwrap();
        settle_windows(resource_type, ref made, 0, now, effects.windows, effects.production_percent);
    }
    (made.balance, made.production)
}
