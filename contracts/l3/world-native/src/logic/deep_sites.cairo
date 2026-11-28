pub use games_storage::deep::DeepDayRecord;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
#[cfg(not(feature: "blitz"))]
use crate::deep::DeepDay;
use crate::deep::{self, DeepBeast, DeepSettings, DeepSite, DeepSlot};
use crate::guards::{Guard, GuardKey};
use crate::resources::ResourceKey;

#[cfg(feature: "blitz")]
pub fn rules() -> DeepSettings {
    panic!("this family has no Deep")
}

#[cfg(not(feature: "blitz"))]
pub fn rules() -> DeepSettings {
    crate::balance::deep::DEEP_SETTINGS
}

#[cfg(feature: "blitz")]
pub fn beast(_kind: u8) -> DeepBeast {
    panic!("this family has no Deep")
}

#[cfg(not(feature: "blitz"))]
pub fn beast(kind: u8) -> DeepBeast {
    *crate::balance::deep::DEEP_BEASTS.span().at(kind.into())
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

pub fn size_today(game_id: u32) -> u8 {
    let day = crate::state::read().deep.latest_day.read(game_id).expect('missing Deep day');
    day_record(game_id, day).expect('missing Deep day record').size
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
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1,
                model: 'DeepEntries',
                keys: array![game_id.into(), day.into()].span(),
                values: array![count.into()].span(),
            },
        ),
    );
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
    beast(site(key).expect('missing Deep site').kind).count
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
    roll_sites(game_id, context, crate::rules::DEEP_CATCH_UP_GUARD_TICKS)
}

#[cfg(not(feature: "blitz"))]
#[cfg(feature: "test_support")]
pub fn rollover_unbudgeted_for_test(game_id: u32, context: ExecutionContext) -> bool {
    roll_sites(game_id, context, 0xffffffffffffffff)
}

#[cfg(not(feature: "blitz"))]
fn roll_sites(game_id: u32, context: ExecutionContext, budget: u64) -> bool {
    let game = context.game.unbox();
    if context.timestamp < game.start_main_at || context.timestamp >= game.end_at {
        return true;
    }
    let unit = crate::clock::day_unit_seconds(game);
    let day = crate::days::day_of(game, unit, context.timestamp);
    if is_ready(game_id, day.index) {
        return true;
    }
    let record = prepare_day(game_id, day.index, context.raw_root);
    let state = crate::state::read();
    let root = state.deep.day_draws.read((game_id, day.index)).expect('missing Deep day draw');
    let mut kinds = DayKindsTrait::new(root, game_id, day.index, record.size);
    let cursor = state.deep.paid_tick.read(game_id).expect('missing Deep cursor');
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let mut spent = 0;
    for index in 0..site_count(record.size) {
        let key = ResourceKey { game_id, entity_id: site_id(game_id, index) };
        let old = site(key);
        if old.map(|row| row.day == day.index).unwrap_or(false) {
            continue;
        }
        let guards = if old.is_some() {
            crate::logic::deep_garrisons::count(key)
        } else {
            0
        };
        let cost = site_roll_cost(guards, old.is_none());
        if spent != 0 && spent + cost > budget {
            return false;
        }
        spent += cost;

        let slot = deep::site_slot(index);
        if let Some(previous) = old {
            if guards != 0 {
                let last_payable = crate::days::day_at_index(game, unit, previous.day).end / interval;
                assert!(cursor >= last_payable, "Deep garrison is still owed ticks");
            }
            crate::logic::deep_garrisons::clear(key, 0.try_into().unwrap());
        } else {
            let coord = site_coord(slot);
            crate::logic::deep::clear_expired_occupant(game_id, coord, context);
            assert!(
                crate::logic::map::occupancy(crate::geometry::tile_key(game_id, coord)).is_none(),
                "new Deep site is occupied",
            );
            create_site(key, coord, day.start);
        }
        reset_beast(key, DeepSite { kind: kinds.at(slot), ring: slot.ring, day: day.index, aspect: 0 }, day.start);
    }
    true
}

#[cfg(not(feature: "blitz"))]
pub fn site_roll_cost(guards: u64, new_site: bool) -> u64 {
    let creation = if new_site {
        crate::rules::DEEP_CATCH_UP_SITE_TICKS
    } else {
        0
    };
    guards * crate::rules::DEEP_CATCH_UP_DEATH_TICKS + 1 + creation
}

#[cfg(not(feature: "blitz"))]
pub fn record_day_draw(game_id: u32, day: u64, raw_root: u256) -> u256 {
    let state = crate::state::write();
    if let Some(draw) = state.deep.day_draws.read((game_id, day)) {
        return draw;
    }
    state.deep.day_draws.write((game_id, day), Some(raw_root));
    raw_root
}

#[cfg(not(feature: "blitz"))]
pub fn prepare_day(game_id: u32, day: u64, incoming_root: u256) -> DeepDayRecord {
    let root = record_day_draw(game_id, day, incoming_root);
    if let Some(record) = day_record(game_id, day) {
        return record;
    }
    let state = crate::state::write();
    let size = next_size(game_id);
    let bag = day / deep::SEAT_BAG_DAYS;
    let used = state.deep.seat_bags.read((game_id, bag));
    let (arrangement, mirror) = deep::seat(deep::seat_draw(root, game_id, day), used);
    let record = DeepDayRecord { size, arrangement, mirror };
    state.deep.days.write((game_id, day), Some(record));
    state.deep.seat_bags.write((game_id, bag), used | deep::seat_bit(arrangement));
    state.deep.latest_day.write(game_id, Some(day));
    emit_day(game_id, day, record);
    record
}

#[cfg(not(feature: "blitz"))]
fn next_size(game_id: u32) -> u8 {
    let state = crate::state::read();
    let Some(previous) = state.deep.latest_day.read(game_id) else {
        return 1;
    };
    let old_size = day_record(game_id, previous).expect('missing Deep day record').size;
    let entries = state.deep.realms_entered.read((game_id, previous));
    let mut size = 1_u8;
    for threshold in crate::balance::deep::DEEP_GROWTH.span() {
        if entries < *threshold {
            break;
        }
        size += 1;
    }
    core::cmp::max(old_size, size)
}

#[cfg(not(feature: "blitz"))]
fn emit_day(game_id: u32, day: u64, record: DeepDayRecord) {
    let mut points = array![];
    for aspect in 1_u8..5 {
        points.append(deep::point_of(record.arrangement, record.mirror, aspect));
    }
    let mut values = array![];
    DeepDay { size: record.size, points: points.span() }.serialize(ref values);
    crate::logic::troops::TroopState::emit(
        crate::logic::troops::TroopState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'DeepDay', keys: array![game_id.into(), day.into()].span(), values: values.span(),
            },
        ),
    );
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
            self.kinds = deep::ring_kinds(draw, self.size, slot.ring);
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
    let guard = beast(value.kind);
    crate::logic::guards::GuardState::save(
        GuardKey { game_id: key.game_id, structure_id: key.entity_id, slot: 0 },
        Guard {
            troops: crate::troops::Troops {
                category: if guard.bow {
                    crate::troops::TroopType::Crossbowman
                } else {
                    crate::troops::TroopType::Knight
                },
                count: guard.count,
                stamina: crate::troops::Stamina { amount: 0, settled_at: timestamp.try_into().unwrap(), remainder: 0 }
                    .into(),
                ..Default::default(),
            },
            destroyed_tick: 0,
            oaths: 0,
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
