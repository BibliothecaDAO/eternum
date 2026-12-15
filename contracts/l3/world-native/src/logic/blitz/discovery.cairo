use starknet::storage::{StorageMapReadAccess, StoragePathEntry, StoragePointerReadAccess};
use crate::balance::map::{CAMPS_IN_10K_TILES, RIFTS_IN_10K_TILES};
use crate::discovery::Discovery;
use crate::map::TileKey;
use crate::resources::ResourceKey;
use crate::troops::Coord;

const FINDS_NAMESPACE: u32 = 17;

pub fn claim_key(game_id: u32) -> ResourceKey {
    ResourceKey { game_id, entity_id: crate::entity_ids::allocate_home(game_id, FINDS_NAMESPACE.into()) }
}

pub fn keys(game_id: u32) -> Span<ResourceKey> {
    let namespace = Into::<u32, u64>::into(FINDS_NAMESPACE) * crate::entity_ids::LOCAL_RANGE;
    let mut keys = array![];
    for index in 0..crate::state::read().games.home_entities.read((game_id, FINDS_NAMESPACE)) {
        keys.append(ResourceKey { game_id, entity_id: namespace + index.into() + 1 });
    }
    keys.span()
}

pub fn reveal(key: TileKey, explorer_id: u64, seed: u256, context: crate::commands::ActionContext) -> Discovery {
    let execution = crate::commands::execution_context(key.game_id, context);
    crate::logic::map::MapState::reveal(key, crate::logic::map::biome(key, crate::commands::biome_context(execution)));
    award_explorer(key.game_id, explorer_id, context.timestamp);
    let found = draw(seed);
    if found != Discovery::None {
        crate::structures::IStructureOperationsDispatcherTrait::create_discovery(
            crate::structures::IStructureOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(key.game_id, crate::slots::STRUCTURES),
            },
            key.game_id,
            0,
            Coord { alt: key.alt, x: key.col, y: key.row },
            found,
            seed,
            context.timestamp,
            context,
        );
    }
    found
}

fn award_explorer(game_id: u32, explorer_id: u64, now: u64) {
    let home = crate::state::read().troops.explorers.entry((game_id, explorer_id)).owner.read();
    let owner = crate::logic::structures::owner(ResourceKey { game_id, entity_id: home });
    crate::logic::blitz::points::award(game_id, owner, crate::balance::points::EXPLORE_POINTS, now);
}

pub fn draw(seed: u256) -> Discovery {
    let roll = crate::random::range(seed, 'BLITZ_FIND', 10000);
    if roll < RIFTS_IN_10K_TILES {
        Discovery::Mine
    } else if roll < RIFTS_IN_10K_TILES + CAMPS_IN_10K_TILES {
        Discovery::Camp
    } else {
        Discovery::None
    }
}
