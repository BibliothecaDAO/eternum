pub use games_storage::deep::DeepDayRecord;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
use crate::deep::{self, DeepRingRules, DeepSite, DeepSlot};
use crate::guards::{Guard, GuardKey};
use crate::logic::deep_rules::{is_ranged, ring_rules, ring_sites, rules, size_entered_by};
use crate::resources::ResourceKey;

#[cfg(not(feature: "blitz"))]
mod frontier;
#[cfg(not(feature: "blitz"))]
pub use frontier::{prepare_day, record_day_draw};

pub fn site_rules(game_id: u32, site: DeepSite) -> DeepRingRules {
    ring_rules(size_on(game_id, site.day), site.ring)
}

pub fn site_count(size: u8) -> u8 {
    deep::site_count(size)
}

pub fn site_id(game_id: u32, index: u8) -> u64 {
    crate::state::read().deep.site_ids.read((game_id, index))
}

pub fn site(key: ResourceKey) -> Option<DeepSite> {
    crate::state::read().deep.sites.read((key.game_id, key.entity_id))
}

pub fn day_record(game_id: u32, day: u64) -> Option<DeepDayRecord> {
    crate::state::read().deep.days.read((game_id, day))
}

pub fn size_on(game_id: u32, day: u64) -> u8 {
    day_record(game_id, day).expect('missing Deep day record').size
}

pub fn size_today(game_id: u32) -> u8 {
    size_on(game_id, crate::state::read().deep.latest_day.read(game_id).expect('missing Deep day'))
}

pub fn size_at_dawn(game_id: u32, day: u64) -> u8 {
    match day_record(game_id, day) {
        Some(record) => record.size,
        None => next_size(game_id),
    }
}

fn next_size(game_id: u32) -> u8 {
    let state = crate::state::read();
    let Some(previous) = state.deep.latest_day.read(game_id) else {
        return 1;
    };
    let entries = state.deep.realms_entered.read((game_id, previous));
    core::cmp::max(size_on(game_id, previous), size_entered_by(entries))
}

pub fn is_ready(game_id: u32, day: u64) -> bool {
    let Some(record) = day_record(game_id, day) else {
        return false;
    };
    let entity_id = site_id(game_id, site_count(record.size) - 1);
    site(ResourceKey { game_id, entity_id }).map(|row| row.day == day).unwrap_or(false)
}

pub fn require_ready(game_id: u32, day: u64) {
    assert!(is_ready(game_id, day), "Deep is settling, try again");
}

pub fn assert_settled(game_id: u32, site: DeepSite, context: ExecutionContext) {
    let game = context.game.unbox();
    let day = crate::days::day_of(game, crate::clock::day_unit_seconds(game), context.timestamp);
    require_ready(game_id, day.index);
    assert!(site.day == day.index, "Deep is settling, try again");
    crate::logic::deep_ticks::assert_caught_up(game_id, context);
}

pub fn count_entry(game_id: u32, home: u64, context: ExecutionContext) {
    let day = crate::days::day_of(
        context.game.unbox(), crate::clock::day_unit_seconds(context.game.unbox()), context.timestamp,
    )
        .index;
    let state = crate::state::write();
    if state.deep.realm_entered.read((game_id, day, home)) {
        return;
    }
    state.deep.realm_entered.write((game_id, day, home), true);
    let count = state.deep.realms_entered.read((game_id, day)) + 1;
    state.deep.realms_entered.write((game_id, day), count);
}

pub fn dispatcher(game_id: u32) -> crate::deep::IDeepSitesLibraryDispatcher {
    let state = crate::state::read();
    let release = state.game_releases.read(game_id);
    assert!(release != 0, "game has no release");
    crate::deep::IDeepSitesLibraryDispatcher {
        class_hash: crate::logic::release::release_class(release, crate::slots::MAP),
    }
}

pub fn beast_size(key: ResourceKey) -> u128 {
    site_rules(key.game_id, site(key).expect('missing Deep site')).guard
}

#[cfg(feature: "blitz")]
fn initialize(_game_id: u32) {}

#[cfg(not(feature: "blitz"))]
fn initialize(game_id: u32) {
    let state = crate::state::write();
    if day_record(game_id, 0).is_some() {
        return;
    }
    crate::logic::deep_ticks::initialize(game_id);
    let game = crate::logic::game::game(game_id);
    for index in 0..site_count(deep::largest_size(rules())) {
        let entity_id = crate::logic::game::allocate_setup_entity(game_id).into();
        state.deep.site_ids.write((game_id, index), entity_id);
    }
    let seed = game.seed.into();
    let record = prepare_day(game_id, 0, seed);
    let mut kinds = DayKindsTrait::new(seed, game_id, 0, record.size);
    for index in 0..site_count(record.size) {
        let entity_id = site_id(game_id, index);
        let slot = deep::site_slot(index);
        let key = ResourceKey { game_id, entity_id };
        let coord = site_coord(slot);
        create_site(key, coord, game.start_main_at);
        reset_beast(key, DeepSite { kind: kinds.at(slot), ring: slot.ring, day: 0, aspect: 0 }, game.start_main_at);
    }
}

fn site_coord(slot: DeepSlot) -> crate::troops::Coord {
    deep::site_place(slot, crate::logic::settlement::spacing(), rules())
}

fn create_site(key: ResourceKey, coord: crate::troops::Coord, start: u64) {
    crate::logic::structures::StructureState::create(key, site_structure(start));
    crate::logic::map::MapState::occupy(
        crate::geometry::tile_key(key.game_id, coord), key.entity_id, crate::taxonomy::DEEP_SITE_OCCUPIER, true,
    );
}

fn site_structure(start: u64) -> crate::structures::StructureRecord {
    crate::structures::StructureRecord {
        owner: 0.try_into().unwrap(),
        base: crate::structures::StructureBase {
            troop_max_guard_count: crate::rules::DEEP_GUARD_SLOTS,
            troop_max_explorer_count: 0,
            created_at: start.try_into().unwrap(),
            category: crate::taxonomy::DEEP_SITE_CATEGORY,
            level: 0,
            starting_troops_granted: false,
        },
        resources_packed: 0,
        metadata: Default::default(),
    }
}

#[cfg(feature: "blitz")]
pub fn rollover(_game_id: u32, _context: ExecutionContext) -> bool {
    true
}

#[cfg(not(feature: "blitz"))]
pub fn rollover(game_id: u32, context: ExecutionContext) -> bool {
    frontier::roll_sites(game_id, context, crate::rules::DEEP_ROLL_SITE_BUDGET)
}

#[cfg(not(feature: "blitz"))]
#[cfg(feature: "test_support")]
pub fn rollover_unbudgeted_for_test(game_id: u32, context: ExecutionContext) -> bool {
    frontier::roll_sites(game_id, context, 0xffffffffffffffff)
}

#[derive(Drop)]
struct DayKinds {
    root: u256,
    game_id: u32,
    day: u64,
    size: u8,
    ring: Option<u8>,
    kinds: Span<u8>,
}

#[generate_trait]
impl DayKindsImpl of DayKindsTrait {
    fn new(root: u256, game_id: u32, day: u64, size: u8) -> DayKinds {
        DayKinds { root, game_id, day, size, ring: None, kinds: array![].span() }
    }

    fn at(ref self: DayKinds, slot: DeepSlot) -> u8 {
        if self.ring != Some(slot.ring) {
            self.ring = Some(slot.ring);
            let draw = deep::ring_draw(self.root, self.game_id, slot.ring, self.day);
            self.kinds = deep::ring_kinds(draw, ring_sites(self.size, slot.ring));
        }
        let position = deep::ring_position(self.size, slot);
        *self.kinds.at(position.into())
    }
}

pub fn hold(key: ResourceKey, aspect: u8) {
    write_site(key, DeepSite { aspect, ..site(key).expect('missing Deep site') });
}

fn reset_beast(key: ResourceKey, value: DeepSite, timestamp: u64) {
    write_site(key, value);
    crate::logic::guards::GuardState::save(
        GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot: 0 },
        Guard {
            troops: crate::troops::Troops {
                category: if is_ranged(value.kind) {
                    crate::troops::TroopType::Archer
                } else {
                    crate::troops::TroopType::Knight
                },
                count: site_rules(key.game_id, value).guard,
                stamina: crate::troops::Stamina { amount: 0, settled_at: timestamp.try_into().unwrap(), remainder: 0 }
                    .into(),
                ..Default::default(),
            },
            ..Default::default(),
        },
    );
}

fn write_site(key: ResourceKey, value: DeepSite) {
    crate::state::write().deep.sites.write((key.game_id, key.entity_id), Some(value));
    let mut keys = array![];
    key.serialize(ref keys);
    let mut values = array![];
    value.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet { version: 1, model: 'DeepSite', keys: keys.span(), values: values.span() },
        ),
    );
}

#[starknet::component]
pub mod DeepSites {
    #[storage]
    pub struct Storage {}
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {}
    #[embeddable_as(DeepSitesImpl)]
    pub impl Sites<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::deep::IDeepSites<ComponentState<TContractState>> {
        fn initialize_deep(ref self: ComponentState<TContractState>, game_id: u32) {
            super::initialize(game_id);
        }
        fn rollover_deep(
            ref self: ComponentState<TContractState>, game_id: u32, context: crate::commands::ActionContext,
        ) -> bool {
            super::rollover(game_id, crate::commands::execution_context(game_id, context))
        }
    }
}
