use core::num::traits::Zero;
use crate::commands::ExecutionContext;
use crate::logic::blitz::base::{IOutputTransferDispatcherTrait, IOutputTransferLibraryDispatcher};
use crate::ownership::{Story, StructureCapturedStory};
use crate::resources::ResourceKey;
use crate::structures::Structure;

pub fn capture(key: ResourceKey, capturing_home: u64, target: Structure, context: ExecutionContext) {
    let timestamp = context.timestamp;
    let owner = crate::logic::structures::owner(ResourceKey { game_id: key.game_id, entity_id: capturing_home });
    assert!(owner.is_non_zero(), "capturing home is unowned");
    let first_capture = target.owner.is_zero() && crate::logic::blitz::hyperstructures::never_held(key);
    crate::logic::guards::GuardState::reset(key);
    crate::logic::structures::StructureState::transfer_owner(key, owner);
    IOutputTransferDispatcherTrait::move_output(
        IOutputTransferLibraryDispatcher {
            class_hash: crate::logic::release::class_of(key.game_id, crate::slots::CONSTRUCTION),
        },
        key,
        target.owner,
        owner,
        timestamp,
    );
    crate::logic::blitz::hyperstructures::pay_holder(key, target.owner, timestamp);
    if first_capture {
        crate::logic::blitz::points::award(key.game_id, owner, first_capture_points(target.base.category), timestamp);
    }
    crate::logic::stories::emit_entity_story(
        key,
        owner,
        Story::StructureCapturedStory(StructureCapturedStory { previous_owner: target.owner, new_owner: owner }),
        timestamp,
    );
    if target.base.category == crate::taxonomy::REALM_CATEGORY && target.owner.is_non_zero() {
        crate::logic::blitz::elimination::retire_without_realm(key, target.owner, timestamp);
    }
}

fn first_capture_points(category: u8) -> u128 {
    if category == crate::taxonomy::HYPERSTRUCTURE_CATEGORY {
        crate::balance::points::HYPERSTRUCTURE_CAPTURE_POINTS
    } else {
        crate::balance::points::CAPTURE_POINTS
    }
}
