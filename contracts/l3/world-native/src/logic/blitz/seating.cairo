use starknet::ContractAddress;
use crate::balance::map::REALM_PLACES;
use crate::balance::settlement::{STARTING_ARMY, STARTING_TROOP};
use crate::commands::{
    CreateExplorer, ExecutionContext, ICreateExplorerDispatcherTrait, ICreateExplorerLibraryDispatcher,
};
use crate::resources::ResourceKey;
use crate::settlement::{
    ISettlementCreationDispatcherTrait, ISettlementCreationLibraryDispatcher, RealmCreation, SettlementCreation,
};
use crate::troops::TroopType;

pub const SEATS_AN_ORDER: u32 = 4;

pub fn place_hyperstructures(context: ExecutionContext) {
    crate::structures::IMapHyperstructuresDispatcherTrait::place_hyperstructures(
        crate::structures::IMapHyperstructuresLibraryDispatcher {
            class_hash: crate::logic::release::class_of(context.game_id, crate::slots::STRUCTURES),
        },
        context.game_id,
        crate::commands::action_context(context),
    );
}

pub fn found_realm(player: ContractAddress, realm_id: u16, context: ExecutionContext) {
    let seat = *REALM_PLACES.span().at(realm_id.into() - 1);
    crate::logic::blitz::stores::open(ResourceKey { game_id: context.game_id, entity_id: realm_id.into() }, player);
    let center = crate::settlement_grid::map_center(context.rules.unbox().map_center_offset);
    let structure_id = ISettlementCreationLibraryDispatcher {
        class_hash: crate::logic::release::class_of(context.game_id, crate::slots::STRUCTURES),
    }
        .create_settlement(
            context.game_id,
            player,
            crate::logic::blitz::map::coord(center, seat.place),
            SettlementCreation::Realm(
                RealmCreation {
                    realm_id,
                    traits: crate::realms::RealmTraits {
                        wonder: crate::realms::NO_WONDER,
                        order: 0,
                        resources: crate::logic::settlement::grants().realm_resources,
                    },
                    troops: crate::settlement::StartingTroops::Biome,
                    activate_economy: true,
                },
            ),
            crate::commands::action_context(context),
        );
    raise_starting_army(player, structure_id, seat.army_direction, context);
}

fn raise_starting_army(player: ContractAddress, structure_id: u64, direction: u8, context: ExecutionContext) {
    let at_start = ExecutionContext {
        timestamp: core::cmp::max(context.timestamp, context.game.unbox().start_main_at), ..context,
    };
    ICreateExplorerLibraryDispatcher {
        class_hash: crate::logic::release::class_of(context.game_id, crate::slots::TROOPS),
    }
        .create_explorer(
            context.game_id,
            player,
            CreateExplorer {
                slot: 0, structure_id, category: troop_code(STARTING_TROOP), tier: 0, amount: STARTING_ARMY, direction,
            },
            crate::commands::action_context(at_start),
        );
}

fn troop_code(troop: TroopType) -> u8 {
    troop.into()
}
