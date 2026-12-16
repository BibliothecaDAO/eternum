use starknet::ContractAddress;
use crate::balance::map::{REALM_PLACES, SETTLE_LABOR};
use crate::commands::ExecutionContext;
use crate::map::IMapLogicDispatcherTrait;
use crate::resources::ResourceKey;

pub fn realms_held(game_id: u32, player: ContractAddress) -> u32 {
    let mut held = 0;
    for realm_id in 1..REALM_PLACES.span().len() + 1 {
        if crate::logic::structures::owner(ResourceKey { game_id, entity_id: realm_id.into() }) == player {
            held += 1;
        }
    }
    for site in crate::logic::blitz::discovery::keys(game_id) {
        let record = crate::logic::structures::record(*site);
        if record.owner == player && record.base.category == crate::taxonomy::REALM_CATEGORY {
            held += 1;
        }
    }
    held
}

pub fn assert_holds_camp(camp: ResourceKey, actor: ContractAddress) {
    let record = crate::logic::structures::record(camp);
    assert!(record.owner == actor && record.base.category == crate::taxonomy::CAMP_CATEGORY, "this is not your camp");
}

pub fn pay(actor: ContractAddress, context: ExecutionContext) {
    crate::logic::structure_actions::spend(
        crate::logic::stores::stock(context.game_id, actor),
        crate::resources::LABOR,
        SETTLE_LABOR * realms_held(context.game_id, actor).into(),
        context.timestamp,
        crate::commands::resource_context(context),
    );
}

pub fn stop_camp_output(camp: ResourceKey, holder: ContractAddress, timestamp: u64) {
    crate::logic::blitz::base::IOutputTransferDispatcherTrait::move_output(
        crate::logic::blitz::base::IOutputTransferLibraryDispatcher {
            class_hash: crate::logic::release::class_of(camp.game_id, crate::slots::CONSTRUCTION),
        },
        camp,
        holder,
        0.try_into().unwrap(),
        timestamp,
    );
}

pub fn raise_starting_army(
    camp: ResourceKey, holder: ContractAddress, coord: crate::troops::Coord, context: ExecutionContext,
) {
    crate::logic::structure_actions::map_dispatcher(camp.game_id)
        .reveal_structure_surroundings(camp.game_id, coord, crate::commands::biome_context(context));
    if let Some(direction) = free_direction(camp.game_id, coord) {
        crate::logic::blitz::seating::raise_starting_army(holder, camp.entity_id, direction, context);
    }
}

fn free_direction(game_id: u32, coord: crate::troops::Coord) -> Option<u8> {
    let mut direction = 0_u8;
    while direction < 6 {
        let beside = crate::geometry::tile_key(game_id, crate::geometry::neighbor(coord, direction));
        if crate::logic::map::occupancy(beside).is_none() {
            return Some(direction);
        }
        direction += 1;
    }
    None
}
