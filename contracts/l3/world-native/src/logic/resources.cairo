use starknet::storage::StorageMapReadAccess;
use crate::resources::{Production, ResourceKey, Weight, assert_resource, has_production};

#[inline(never)]
pub fn assert_exists(key: ResourceKey) {
    let state = crate::state::read();
    assert!(state.resources.resource_exists.read((key.game_id, key.entity_id)), "missing resource owner");
}

#[inline(never)]
pub fn balance(key: ResourceKey, resource_type: u8) -> u128 {
    let state = crate::state::read();
    assert_exists(key);
    assert_resource(resource_type);
    state.resources.balances.read((key.game_id, key.entity_id, resource_type))
}

#[inline(never)]
pub fn production(key: ResourceKey, resource_type: u8) -> Production {
    let state = crate::state::read();
    assert_exists(key);
    assert_resource(resource_type);
    if !has_production(resource_type) {
        return Default::default();
    }
    state.resources.productions.read((key.game_id, key.entity_id, resource_type))
}

pub fn weight(key: ResourceKey) -> Weight {
    let state = crate::state::read();
    assert_exists(key);
    state.resources.weights.read((key.game_id, key.entity_id))
}

pub fn level_labor_rate(level: u8) -> u64 {
    let mut rate = rule(crate::resources::LABOR).realm_rate;
    for _ in 0..level {
        rate *= 2;
    }
    rate
}

pub fn rule(resource_type: u8) -> crate::resources::ResourceRule {
    assert_resource(resource_type);
    *crate::balance::resources::RESOURCE_RULES.span().at(resource_type.into() - 1)
}

fn troop_rate_windows(
    key: ResourceKey, kinds: Span<u8>, troops: Span<crate::resources::SettledResource>, now: u32,
) -> Span<Span<crate::boons::RateWindow>> {
    let mut since = now;
    for kind in troops {
        if *kind.production.building_count != 0 {
            since = core::cmp::min(since, *kind.production.last_settled_at);
        }
    }
    crate::logic::boon_effects::worker_rates(key, kinds, since.into(), now.into())
}

#[starknet::component]
pub mod ResourceState {
    use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerWriteAccess};
    use crate::events::{RowDeleted, RowSet};
    use crate::resources::{
        Production, ResourceKey, SettledResource, Weight, add, assert_production, has_production, spend,
    };

    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    pub struct Storage {
        #[flat]
        pub data: crate::state::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: RowSet,
        RowDeleted: RowDeleted,
    }
    #[generate_trait]
    pub impl InternalImpl<TContractState, +HasComponent<TContractState>> of InternalTrait<TContractState> {
        fn burn_resource(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            unit_weight: u128,
        ) {
            let key = crate::logic::stores::store_key(key);
            // Explicit burns spend the stored balance; they never harvest pending production.
            let mut balance = crate::logic::resources::balance(key, resource_type);
            let mut weight = crate::logic::resources::weight(key);
            let previous_balance = balance;
            let previous_weight = weight;
            spend(resource_type, ref balance, ref weight, amount, unit_weight);
            self.write_balance(key, resource_type, previous_balance, balance);
            self.write_weight(key, previous_weight, weight);
        }
        fn destroy(ref self: ComponentState<TContractState>, key: ResourceKey) {
            crate::logic::resources::assert_exists(key);
            for resource_type in 1_u8..59 {
                let storage_key = (key.game_id, key.entity_id, resource_type);
                self.write_balance(key, resource_type, self.data.resources.balances.read(storage_key), 0);
            }
            self.data.resources.weights.write((key.game_id, key.entity_id), Default::default());
            self.data.resources.resource_exists.write((key.game_id, key.entity_id), false);
            self
                .emit(
                    RowDeleted {
                        version: 1,
                        model: 'ResourceWeight',
                        keys: array![key.game_id.into(), key.entity_id.into()].span(),
                    },
                );
        }
        fn change_capacity(ref self: ComponentState<TContractState>, key: ResourceKey, amount: u128, increase: bool) {
            crate::logic::resources::assert_exists(key);
            let previous = self.data.resources.weights.read((key.game_id, key.entity_id));
            let mut weight = previous;
            if weight.capacity != 0xffffffffffffffffffffffffffffffff {
                weight.capacity = if increase {
                    weight.capacity + amount
                } else {
                    weight.capacity - amount
                };
                self.write_weight(key, previous, weight);
            }
        }
        fn initialize(ref self: ComponentState<TContractState>, key: ResourceKey, capacity: u128) {
            assert!(key.game_id != 0 && key.entity_id != 0, "reserved resource key");
            assert!(
                !self.data.resources.resource_exists.read((key.game_id, key.entity_id)),
                "resources already initialized",
            );
            let weight = Weight { capacity, weight: 0 };
            self.data.resources.weights.write((key.game_id, key.entity_id), weight);
            self.data.resources.resource_exists.write((key.game_id, key.entity_id), true);
            self.emit_weight(key, weight);
        }

        fn settle_resource(
            ref self: ComponentState<TContractState>, key: ResourceKey, resource_type: u8, unit_weight: u128, now: u32,
        ) -> u128 {
            let (previous, resource) = self.load_settled(key, resource_type, unit_weight, now);
            self.commit_resource(key, resource_type, previous, resource);
            resource.balance
        }
        // A rate or a storage limit applies from the moment it changes: what accrued before settles under the old one.
        fn settle_production(ref self: ComponentState<TContractState>, key: ResourceKey, now: u32) {
            let key = crate::logic::stores::store_key(key);
            for resource_type in 1_u8..59 {
                if has_production(resource_type)
                    && crate::logic::resources::production(key, resource_type).building_count != 0 {
                    self
                        .settle_resource(
                            key, resource_type, crate::logic::resources::rule(resource_type).unit_weight, now,
                        );
                }
            }
        }
        fn spend(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            timestamp: u64,
            game_context: crate::commands::ResourceContext,
        ) {
            let rule = super::rule(resource_type);
            self.spend_resource(key, resource_type, amount, rule.unit_weight, timestamp.try_into().unwrap());
        }
        fn spend_resource(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            unit_weight: u128,
            now: u32,
        ) {
            let key = crate::logic::stores::store_key(key);
            let (previous, resource) = self.load_settled(key, resource_type, unit_weight, now);
            self.pay(key, resource_type, previous, resource, amount, unit_weight, now);
        }
        #[inline(always)]
        fn pay(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            previous: SettledResource,
            mut resource: SettledResource,
            amount: u128,
            unit_weight: u128,
            now: u32,
        ) {
            spend(resource_type, ref resource.balance, ref resource.weight, amount, unit_weight);
            crate::logic::stores::unload_cart(key, resource_type, ref resource, unit_weight, now.into());
            self.commit_resource(key, resource_type, previous, resource);
        }
        fn unload_cart(ref self: ComponentState<TContractState>, key: ResourceKey, now: u32) {
            for resource_type in crate::resources::CART_RESOURCES.span() {
                let unit_weight = super::rule(*resource_type).unit_weight;
                let (previous, mut resource) = self.load_settled(key, *resource_type, unit_weight, now);
                crate::logic::stores::unload_cart(key, *resource_type, ref resource, unit_weight, now.into());
                self.commit_resource(key, *resource_type, previous, resource);
            }
        }
        fn grant_resource(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            amount: u128,
            unit_weight: u128,
            now: u32,
        ) -> u128 {
            let key = crate::logic::stores::store_key(key);
            let (previous, mut resource) = self.load_settled(key, resource_type, unit_weight, now);
            let granted = add(
                resource_type, ref resource.balance, ref resource.weight, amount, unit_weight, resource.limit,
            );
            self.commit_resource(key, resource_type, previous, resource);
            granted
        }
        fn refill_production(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            output: u128,
            unit_weight: u128,
            now: u32,
        ) {
            let key = crate::logic::stores::store_key(key);
            assert_production(resource_type);
            let (previous, mut resource) = self.load_settled(key, resource_type, unit_weight, now);
            crate::logic::stores::assert_makes(resource.production);
            if !crate::resources::is_unlimited(resource.production.output_amount_left) {
                resource.production.output_amount_left += output;
            }
            self.commit_resource(key, resource_type, previous, resource);
        }
        fn start_production(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            rate: u64,
            output: u128,
            unit_weight: u128,
            now: u32,
        ) {
            let key = crate::logic::stores::store_key(key);
            assert_production(resource_type);
            let rate = crate::clock::per_second(key.game_id, rate);
            let (previous, mut resource) = self.load_settled(key, resource_type, unit_weight, now);
            resource.production.building_count += 1;
            resource.production.production_rate += rate;
            if crate::resources::is_unlimited(output) {
                resource.production.output_amount_left = output;
            } else if !crate::resources::is_unlimited(resource.production.output_amount_left) {
                resource.production.output_amount_left += output;
            }
            self.commit_resource(key, resource_type, previous, resource);
        }
        fn set_production(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            rate: u64,
            buildings: u8,
            unit_weight: u128,
            now: u32,
        ) {
            let key = crate::logic::stores::store_key(key);
            assert_production(resource_type);
            let rate = crate::clock::per_second(key.game_id, rate);
            let standing = crate::logic::resources::production(key, resource_type);
            if standing.production_rate == rate && standing.building_count == buildings {
                return;
            }
            let (previous, mut resource) = self.load_settled(key, resource_type, unit_weight, now);
            resource.production.building_count = buildings;
            resource.production.production_rate = rate;
            resource
                .production
                .output_amount_left = if buildings == 0 {
                    0
                } else {
                    crate::resources::UNLIMITED_OUTPUT
                };
            self.commit_resource(key, resource_type, previous, resource);
        }
        fn start_buildings(
            ref self: ComponentState<TContractState>,
            stock: ResourceKey,
            resource_type: u8,
            rate: u64,
            count: u8,
            endless: bool,
            unit_weight: u128,
            now: u32,
        ) {
            let rate = crate::clock::per_second(stock.game_id, rate) * count.into();
            let (previous, mut resource) = self.load_settled(stock, resource_type, unit_weight, now);
            resource.production.building_count += count;
            resource.production.production_rate += rate;
            if endless {
                resource.production.output_amount_left = crate::resources::UNLIMITED_OUTPUT;
            }
            self.commit_resource(stock, resource_type, previous, resource);
        }
        fn stop_buildings(
            ref self: ComponentState<TContractState>,
            stock: ResourceKey,
            resource_type: u8,
            rate: u64,
            count: u8,
            unit_weight: u128,
            now: u32,
        ) {
            let rate = crate::clock::per_second(stock.game_id, rate) * count.into();
            let (previous, mut resource) = self.load_settled(stock, resource_type, unit_weight, now);
            resource.production.building_count -= count;
            resource.production.production_rate -= rate;
            self.commit_resource(stock, resource_type, previous, resource);
        }
        fn change_structure_capacity(
            ref self: ComponentState<TContractState>, key: ResourceKey, amount: u128, adding: bool, now: u32,
        ) {
            crate::logic::resources::assert_exists(key);
            if crate::logic::resources::weight(key).capacity == 0xffffffffffffffffffffffffffffffff {
                return;
            }
            // Storage only caps what settles, so the old limit must cap what accrued under it.
            self.settle_production(key, now);
            let previous = self.data.resources.weights.read((key.game_id, key.entity_id));
            let mut weight = previous;
            weight.capacity = if adding {
                weight.capacity + amount
            } else {
                weight.capacity - amount
            };
            if !adding {
                assert!(weight.weight <= weight.capacity, "structure exceeds reduced capacity");
            }
            self.write_weight(key, previous, weight);
        }
        fn load_settled(
            ref self: ComponentState<TContractState>, key: ResourceKey, resource_type: u8, unit_weight: u128, now: u32,
        ) -> (SettledResource, SettledResource) {
            super::assert_exists(key);
            crate::resources::assert_resource(resource_type);
            let limit = crate::logic::stores::store_limit(key, resource_type);
            if let Some(store) = limit {
                if crate::resources::shares_troop_store(resource_type) {
                    return self.load_settled_troops(key, resource_type, store, now);
                }
            }
            let previous = self.load_stored(key, resource_type, limit);
            let mut resource = previous;
            let mut since = resource.production.last_settled_at;
            if crate::rules::PRODUCTION_FROM_MAIN {
                let main: u32 = crate::logic::game::game(key.game_id).start_main_at.try_into().unwrap();
                since = core::cmp::max(since, core::cmp::min(now, main));
                resource.production.last_settled_at = since;
            }
            if since < now && resource.production.building_count != 0 {
                let rates = crate::logic::boon_effects::worker_rates(
                    key, array![resource_type].span(), since.into(), now.into(),
                );
                crate::resources::settle_windows(resource_type, ref resource, unit_weight, now, *rates.at(0));
            } else {
                resource.production.last_settled_at = core::cmp::max(since, now);
            }
            (previous, resource)
        }

        #[inline(never)]
        fn load_settled_troops(
            ref self: ComponentState<TContractState>, key: ResourceKey, resource_type: u8, store: u128, now: u32,
        ) -> (SettledResource, SettledResource) {
            let kinds = crate::resources::TROOP_STORE_KINDS.span();
            let mut stored = array![];
            for kind in kinds {
                stored.append(self.load_stored(key, *kind, None));
            }
            let stored = stored.span();
            let settled = crate::resources::settle_together(
                kinds, stored, store, now, super::troop_rate_windows(key, kinds, stored, now),
            );
            let mut asked = (*stored.at(0), *settled.at(0));
            let mut others = 0;
            for index in 0..kinds.len() {
                let (kind, before, after) = (*kinds.at(index), *stored.at(index), *settled.at(index));
                if kind == resource_type {
                    asked = (before, after);
                } else {
                    others += after.balance;
                    self.commit_resource(key, kind, before, after);
                }
            }
            let (previous, resource) = asked;
            (previous, SettledResource { limit: Some(store - core::cmp::min(store, others)), ..resource })
        }

        fn load_stored(
            self: @ComponentState<TContractState>, key: ResourceKey, resource_type: u8, limit: Option<u128>,
        ) -> SettledResource {
            let storage_key = (key.game_id, key.entity_id, resource_type);
            SettledResource {
                balance: self.data.resources.balances.read(storage_key),
                production: if has_production(resource_type) {
                    self.data.resources.productions.read(storage_key)
                } else {
                    Default::default()
                },
                weight: self.data.resources.weights.read((key.game_id, key.entity_id)),
                limit,
            }
        }

        fn commit_resource(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            previous: SettledResource,
            resource: SettledResource,
        ) {
            self.write_balance(key, resource_type, previous.balance, resource.balance);
            self.write_production(key, resource_type, previous.production, resource.production);
            self.write_weight(key, previous.weight, resource.weight);
        }
        #[inline(never)]
        fn write_balance(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            previous: u128,
            balance: u128,
        ) {
            let storage_key = (key.game_id, key.entity_id, resource_type);
            if previous == balance {
                return;
            }
            self.data.resources.balances.write(storage_key, balance);
            let keys = array![key.game_id.into(), key.entity_id.into(), resource_type.into()].span();
            if balance == 0 {
                self.emit(RowDeleted { version: 1, model: 'ResourceBalance', keys });
            } else {
                self.emit(RowSet { version: 1, model: 'ResourceBalance', keys, values: array![balance.into()].span() });
            }
        }
        fn restart_clock(ref self: ComponentState<TContractState>, key: ResourceKey, resource_type: u8, at: u32) {
            let previous = self.data.resources.productions.read((key.game_id, key.entity_id, resource_type));
            if previous.last_settled_at > at {
                self.write_production(key, resource_type, previous, Production { last_settled_at: at, ..previous });
            }
        }
        #[inline(never)]
        fn write_production(
            ref self: ComponentState<TContractState>,
            key: ResourceKey,
            resource_type: u8,
            previous: Production,
            production: Production,
        ) {
            if !has_production(resource_type) {
                return;
            }
            let production = if production.building_count == 0 {
                Production { last_settled_at: 0, ..production }
            } else {
                production
            };
            let storage_key = (key.game_id, key.entity_id, resource_type);
            if previous == production {
                return;
            }
            self.data.resources.productions.write(storage_key, production);
            let keys = array![key.game_id.into(), key.entity_id.into(), resource_type.into()].span();
            if production == Default::default() {
                self.emit(RowDeleted { version: 1, model: 'ResourceProduction', keys });
            } else {
                let mut values = array![];
                production.serialize(ref values);
                self.emit(RowSet { version: 1, model: 'ResourceProduction', keys, values: values.span() });
            }
        }
        #[inline(never)]
        fn write_weight(ref self: ComponentState<TContractState>, key: ResourceKey, previous: Weight, weight: Weight) {
            if previous == weight {
                return;
            }
            let stored = self.data.resources.weights.entry((key.game_id, key.entity_id));
            if previous.capacity != weight.capacity {
                stored.capacity.write(weight.capacity);
            }
            if previous.weight != weight.weight {
                stored.weight.write(weight.weight);
            }
            self.emit_weight(key, weight);
        }
        fn emit_weight(ref self: ComponentState<TContractState>, key: ResourceKey, weight: Weight) {
            let mut values = array![];
            weight.serialize(ref values);
            self
                .emit(
                    RowSet {
                        version: 1,
                        model: 'ResourceWeight',
                        keys: array![key.game_id.into(), key.entity_id.into()].span(),
                        values: values.span(),
                    },
                );
        }
    }
}
