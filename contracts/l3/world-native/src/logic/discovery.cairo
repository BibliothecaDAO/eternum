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
    let guarded = match result {
        crate::discovery::Discovery::Camp | crate::discovery::Discovery::Rift | crate::discovery::Discovery::Ruin(_) |
        crate::discovery::Discovery::Beasts | crate::discovery::Discovery::BeastBand => true,
        _ => false,
    };
    if guarded {
        crate::structures::IStructureOperationsDispatcherTrait::create_discovery(
            crate::structures::IStructureOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(key.game_id, crate::slots::STRUCTURES),
            },
            key.game_id,
            home,
            Coord { alt: key.alt, x: key.col, y: key.row },
            result,
            seed,
            context.timestamp,
            context,
        );
    }
    let coord = Coord { alt: key.alt, x: key.col, y: key.row };
    if crate::logic::expedition_rules::is_dark(coord) {
        crate::logic::expeditions::open_dark(crate::logic::expeditions::dark_key(key.game_id, coord));
    }
    result
}

pub fn lore_rules(depth: u8, learned: u64) -> crate::expeditions::FrontierDiscoveryRules {
    let mut rules = *crate::balance::expeditions::FRONTIER_DISCOVERY.span().at(depth.into());
    let lore = crate::research::tier(learned, crate::research::ROW_LORE);
    if lore < crate::research::LORE_SHRINES {
        rules.shrine_bps = 0;
    }
    if lore < crate::research::LORE_WELLS {
        rules.well_bps = 0;
    }
    rules
}

// One categorical draw per reveal. After `empty_reveal_limit` empty reveals in a row the draw covers only the kinds
// still allowed. Each ruin carries its relic from discovery until the winning army clears it.
pub fn frontier(
    rules: crate::expeditions::FrontierDiscoveryRules,
    find_percent: u16,
    empty_reveals: u8,
    ruin: Option<crate::army_relics::ArmyRelic>,
    seed: u256,
) -> Discovery {
    let kinds = frontier_weights(rules, ruin);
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

pub fn frontier_weights(
    rules: crate::expeditions::FrontierDiscoveryRules, ruin: Option<crate::army_relics::ArmyRelic>,
) -> Array<(Discovery, u128)> {
    let camp: u128 = rules.camp_bps.into();
    let rift: u128 = rules.rift_bps.into();
    let shrine: u128 = rules.shrine_bps.into();
    let well: u128 = rules.well_bps.into();
    let (ruin_kind, ruin_weight): (Discovery, u128) = match ruin {
        Some(reward) => (Discovery::Ruin(reward), rules.ruin_bps.into()),
        None => (Discovery::None, 0),
    };
    array![
        (Discovery::Beasts, rules.herd_bps.into()), (Discovery::BeastBand, rules.band_bps.into()),
        (Discovery::Camp, camp), (Discovery::Rift, rift), (ruin_kind, ruin_weight), (Discovery::Shrine, shrine),
        (Discovery::Well, well),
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
    let learned = crate::logic::research::require(home_key).learned;
    let coord = Coord { alt: key.alt, x: key.col, y: key.row };
    let realm_day = crate::expeditions::ExpeditionDiscoveryKey {
        game_id: key.game_id,
        structure_id: home,
        epoch: crate::expeditions::region_day(coord, crate::logic::settlement::spacing()),
    };
    let depth = crate::logic::expeditions::depth_at(key.game_id, coord);
    let mut rules = lore_rules(depth, learned);
    if crate::logic::expedition_rules::is_dark(coord) {
        rules.shrine_bps = 0;
        rules.well_bps = 0;
    }
    let army = crate::troops::ExplorerKey { game_id: key.game_id, explorer_id };
    rules
        .empty_reveal_limit =
            crate::oaths::empty_reveal_limit(crate::logic::progression::require(army).oaths, rules.empty_reveal_limit);
    let find_percent = crate::logic::triumphs::effects(home_key, context.timestamp).find_percent;
    let empty_reveals = crate::logic::army_discovery::read(army).expect('missing army discovery');
    let ruin = Some(crate::army_relics::draw(crate::logic::expedition_rules::depth_rules(depth).chest, seed));
    let result = if crate::logic::expeditions::holds_spire(coord)
        && crate::logic::spires::discover_on_reveal(
            crate::spires::ExpeditionSpireKey {
                game_id: key.game_id, structure_id: home, epoch: realm_day.epoch, depth,
            },
            coord,
            learned,
            seed,
        ) {
        crate::discovery::Discovery::Spire
    } else {
        frontier(rules, find_percent, empty_reveals, ruin, seed)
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
    crate::logic::quest_progress::discovered(home_key, result, context.timestamp);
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
