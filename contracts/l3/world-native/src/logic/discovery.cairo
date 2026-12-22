use starknet::storage::{StoragePathEntry, StoragePointerReadAccess};
use crate::discovery::Discovery;
use crate::map::TileKey;
use crate::troops::Coord;

pub fn reveal(
    key: TileKey, explorer_id: u64, seed: u256, context: crate::commands::ActionContext,
) -> crate::discovery::Discovery {
    let execution = crate::commands::execution_context(key.game_id, context);
    let biome = crate::commands::biome_context(execution);
    let already_revealed = crate::logic::map::tile(key)
        .map(|tile| tile.data / crate::map::BIOME_SCALE % crate::map::BYTE_RANGE != 0)
        .unwrap_or(false);
    assert!(!already_revealed, "expedition tile already revealed");
    crate::logic::map::MapState::reveal(key, crate::logic::map::biome(key, biome));
    let home = crate::state::read().troops.explorers.entry((key.game_id, explorer_id)).owner.read();
    let result = roll(key, explorer_id, seed, context);
    let coord = Coord { alt: key.alt, x: key.col, y: key.row };
    let guarded = match result {
        crate::discovery::Discovery::Camp | crate::discovery::Discovery::Rift | crate::discovery::Discovery::Beasts |
        crate::discovery::Discovery::BeastBand => true,
        _ => false,
    };
    if guarded {
        raise_guarded(
            crate::resources::ResourceKey { game_id: key.game_id, entity_id: home }, coord, result, seed, context,
        );
    }
    if crate::logic::expedition_rules::is_dark(coord) {
        crate::logic::expeditions::open_dark(crate::logic::expeditions::dark_key(key.game_id, coord));
        crate::logic::achievements::record(
            crate::resources::ResourceKey { game_id: key.game_id, entity_id: home }, crate::achievements::EXPLORER, 1,
        );
    }
    result
}

pub fn raise_guardian(home: crate::resources::ResourceKey, center: Coord, context: crate::commands::ActionContext) {
    if crate::logic::expeditions::depth_at(home.game_id, center) == crate::expeditions::VEIL {
        raise_veil_boss(home, center, context);
    } else {
        raise_deep_shadow(home, center, context);
    }
}

fn raise_deep_shadow(home: crate::resources::ResourceKey, center: Coord, context: crate::commands::ActionContext) {
    let key = crate::logic::deep_shadow::key_at(home.game_id, center);
    if crate::logic::deep_shadow::read(key).site_id == 0 {
        crate::logic::deep_shadow::open(key, raise_guarded(home, center, Discovery::DeepShadow, 0, context));
    }
}

fn raise_veil_boss(home: crate::resources::ResourceKey, center: Coord, context: crate::commands::ActionContext) {
    let key = crate::expeditions::ExpeditionDiscoveryKey {
        game_id: home.game_id,
        structure_id: home.entity_id,
        epoch: crate::expeditions::region_day(center, crate::logic::settlement::spacing()),
    };
    if crate::logic::veil_boss::read(key).is_none() {
        crate::logic::veil_boss::open(key, raise_guarded(home, center, Discovery::VeilBoss, 0, context));
    }
}

fn raise_guarded(
    home: crate::resources::ResourceKey,
    coord: Coord,
    find: Discovery,
    seed: u256,
    context: crate::commands::ActionContext,
) -> u64 {
    crate::structures::IStructureOperationsDispatcherTrait::create_discovery(
        crate::structures::IStructureOperationsLibraryDispatcher {
            class_hash: crate::logic::release::class_of(home.game_id, crate::slots::STRUCTURES),
        },
        home.game_id,
        home.entity_id,
        coord,
        find,
        seed,
        context.timestamp,
        context,
    )
}

pub fn lore_rules(layer: u8, ring: u8, lore: u16) -> crate::expeditions::FrontierDiscoveryRules {
    let mut rules = crate::logic::expedition_rules::ring_rules(layer, ring).discovery;
    if lore < crate::research::LORE_SHRINES.into() {
        rules.shrine_bps = 0;
    }
    if lore < crate::research::LORE_WELLS.into() {
        rules.well_bps = 0;
    }
    rules
}

pub fn frontier(
    rules: crate::expeditions::FrontierDiscoveryRules, find_percent: u16, empty_reveals: u8, seed: u256,
) -> Discovery {
    let kinds = frontier_weights(rules);
    let mut total: u128 = 0;
    for (_, weight) in kinds.span() {
        total += *weight * find_percent.into() / 100;
    }
    let floor = empty_reveals >= rules.empty_reveal_limit;
    let draw = crate::random::range(seed, 29, if floor {
        total
    } else {
        10000
    });
    frontier_at_roll(kinds.span(), find_percent, draw)
}

pub fn frontier_weights(rules: crate::expeditions::FrontierDiscoveryRules) -> Array<(Discovery, u128)> {
    let camp: u128 = rules.camp_bps.into();
    let rift: u128 = rules.rift_bps.into();
    let shrine: u128 = rules.shrine_bps.into();
    let well: u128 = rules.well_bps.into();
    array![
        (Discovery::Beasts, rules.herd_bps.into()), (Discovery::BeastBand, rules.band_bps.into()),
        (Discovery::Camp, camp), (Discovery::Rift, rift), (Discovery::Shrine, shrine), (Discovery::Well, well),
    ]
}

pub fn frontier_at_roll(kinds: Span<(Discovery, u128)>, find_percent: u16, mut draw: u128) -> Discovery {
    for (kind, base) in kinds {
        let weight = *base * find_percent.into() / 100;
        if draw < weight {
            return *kind;
        }
        draw -= weight;
    }
    Discovery::None
}

fn roll(
    key: TileKey, explorer_id: u64, seed: u256, context: crate::commands::ActionContext,
) -> crate::discovery::Discovery {
    let home = crate::state::read().troops.explorers.entry((key.game_id, explorer_id)).owner.read();
    assert!(home != 0, "missing exploring army");
    let home_key = crate::resources::ResourceKey { game_id: key.game_id, entity_id: home };
    let lore = crate::logic::research::level(home_key, crate::research::LORE_RESEARCH);
    let coord = Coord { alt: key.alt, x: key.col, y: key.row };
    let realm_day = crate::expeditions::ExpeditionDiscoveryKey {
        game_id: key.game_id,
        structure_id: home,
        epoch: crate::expeditions::region_day(coord, crate::logic::settlement::spacing()),
    };
    let depth = crate::logic::expeditions::depth_at(key.game_id, coord);
    let mut rules = lore_rules(depth, crate::logic::expeditions::ring_at(coord), lore);
    let army = crate::troops::ExplorerKey { game_id: key.game_id, explorer_id };
    rules
        .empty_reveal_limit =
            crate::oaths::empty_reveal_limit(crate::logic::progression::require(army).oaths, rules.empty_reveal_limit);
    let find_percent = crate::logic::triumphs::effects(home_key, context.timestamp).find_percent;
    let empty_reveals = crate::logic::army_discovery::read(army).expect('missing army discovery');
    let result = if crate::logic::expeditions::holds_spire(coord)
        && crate::logic::spires::discover_on_reveal(
            crate::spires::ExpeditionSpireKey {
                game_id: key.game_id, structure_id: home, epoch: realm_day.epoch, depth,
            },
            coord,
            lore,
            seed,
        ) {
        crate::discovery::Discovery::Spire
    } else {
        frontier(rules, find_percent, empty_reveals, seed)
    };
    let next_count = if result == crate::discovery::Discovery::None {
        empty_reveals + 1
    } else {
        0
    };
    if next_count != empty_reveals {
        crate::logic::army_discovery::write(army, next_count);
    }
    crate::logic::expeditions::record_realm_reveal(realm_day);
    occupy_discovery(key, home, result, seed);
    crate::logic::quest_progress::revealed(home_key, 1, context.timestamp);
    result
}

fn occupy_discovery(key: TileKey, home: u64, result: crate::discovery::Discovery, seed: u256) {
    if let Some(category) = crate::discovery::tile_occupier(result) {
        let id = crate::entity_ids::allocate_home(key.game_id, home);

        let category = if result == crate::discovery::Discovery::Spire {
            crate::taxonomy::SPIRE_OCCUPIER
        } else {
            category
        };
        crate::logic::map::MapState::occupy(key, id, category, false);
    }
}
