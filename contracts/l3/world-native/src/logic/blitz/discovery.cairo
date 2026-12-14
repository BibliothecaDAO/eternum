use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::balance::map::{DARK_TILES, FINDS, LAIR_GRANTS};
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

pub fn reveal(key: TileKey, _explorer_id: u64, seed: u256, context: crate::commands::ActionContext) -> Discovery {
    let execution = crate::commands::execution_context(key.game_id, context);
    crate::logic::map::MapState::reveal(key, crate::logic::map::biome(key, crate::commands::biome_context(execution)));
    let found = draw(key, seed);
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

pub fn pile(category: u8) -> Span<crate::resources::ResourceAmount> {
    if category == crate::taxonomy::CAMP_CATEGORY {
        crate::balance::structures::CAMP_GRANTS.span()
    } else if category == crate::taxonomy::BEASTS_CATEGORY {
        LAIR_GRANTS.span()
    } else {
        array![].span()
    }
}

fn draw(key: TileKey, seed: u256) -> Discovery {
    let tile = Coord { alt: key.alt, x: key.col, y: key.row };
    match crate::logic::blitz::map::share_of(crate::logic::blitz::map::center(key.game_id), tile) {
        Some(share) => draw_in(key.game_id, share, seed),
        None => Discovery::None,
    }
}

pub fn draw_in(game_id: u32, share: u32, seed: u256) -> Discovery {
    let state = crate::state::write();
    let drawn = state.blitz_map.drawn.read((game_id, share));
    let dark = *DARK_TILES.span().at(share);
    if drawn >= dark {
        return Discovery::None;
    }
    state.blitz_map.drawn.write((game_id, share), drawn + 1);
    let left = finds_left(game_id, share);
    match pick(left, dark - drawn, seed) {
        Some(index) => {
            let find = *FINDS.span().at(index);
            state.blitz_map.found.write((game_id, share, index), find.count - *left.at(index) + 1);
            find.discovery
        },
        None => Discovery::None,
    }
}

pub fn finds_left(game_id: u32, share: u32) -> Span<u32> {
    let finds = FINDS.span();
    let mut left = array![];
    for index in 0..finds.len() {
        left.append(*finds.at(index).count - crate::state::read().blitz_map.found.read((game_id, share, index)));
    }
    left.span()
}

pub fn pick(left: Span<u32>, dark: u32, seed: u256) -> Option<u32> {
    let mut roll = crate::random::range(seed, 'BLITZ_FIND', dark.into());
    for index in 0..left.len() {
        let count: u128 = (*left.at(index)).into();
        if roll < count {
            return Some(index);
        }
        roll -= count;
    }
    None
}
