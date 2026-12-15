use starknet::ContractAddress;
use crate::balance::map::{REALM_PLACES, SETTLE_LABOR};
use crate::commands::{ActionContext, ExecutionContext};
use crate::resources::ResourceKey;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct SettleCamp {
    pub structure_id: u64,
}

#[starknet::interface]
pub trait ICampSettling<T> {
    fn settle_camp(ref self: T, game_id: u32, actor: ContractAddress, command: SettleCamp, context: ActionContext);
}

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
