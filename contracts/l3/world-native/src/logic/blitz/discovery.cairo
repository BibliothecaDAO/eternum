use starknet::storage::StorageMapReadAccess;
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
    let found = if key.alt {
        Discovery::None
    } else {
        surface(context.rules.map_config, context.rules.mode_rules, seed)
    };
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

pub fn surface(config: crate::rules::MapConfig, mode_rules: u32, seed: u256) -> Discovery {
    if crate::random::lottery(
        seed, 2, config.shards_mines_win_probability.into(), config.shards_mines_fail_probability.into(),
    ) {
        return Discovery::Mine;
    }
    if mode_rules & crate::rules::DISCOVER_CAMPS != 0
        && crate::random::lottery(seed, 7, config.camp_win_probability.into(), config.camp_fail_probability.into()) {
        return Discovery::Camp;
    }
    Discovery::None
}
