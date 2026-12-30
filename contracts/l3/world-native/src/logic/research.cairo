use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::research::ResearchRow;
use crate::resources::ResourceKey;

pub fn level(key: ResourceKey, row: u8) -> u16 {
    crate::state::read().buildings.research.read((key.game_id, key.entity_id, row))
}

pub fn write(key: ResourceKey, row: u8, level: u16) {
    crate::state::write().buildings.research.write((key.game_id, key.entity_id, row), level);
    let event = crate::logic::structures::StructureState::Event::RowSet(
        crate::events::RowSet {
            version: 1,
            model: 'RealmResearch',
            keys: array![key.game_id.into(), key.entity_id.into(), row.into()].span(),
            values: array![level.into()].span(),
        },
    );
    crate::logic::structures::StructureState::emit(event);
}

#[cfg(feature: "blitz")]
pub fn ration_discount(_key: ResourceKey, _per_troops: u128) -> u128 {
    0
}

#[cfg(not(feature: "blitz"))]
#[inline(always)]
pub fn ration_discount(key: ResourceKey, per_troops: u128) -> u128 {
    let rations: u128 = level(key, crate::research::RATIONS_RESEARCH).into();
    crate::logic::buildings::board().ration_step * rations * per_troops
}

#[cfg(not(feature: "blitz"))]
pub fn row(row: u8) -> ResearchRow {
    for candidate in crate::balance::structures::RESEARCH_ROWS.span() {
        if *candidate.row == row {
            return *candidate;
        }
    }
    panic!("invalid research row")
}

#[cfg(not(feature: "blitz"))]
pub fn essence_price(row: ResearchRow, level: u16, increase: u16) -> u128 {
    crate::research::essence_price(row, level, crate::balance::structures::RESEARCH_FIRST_ESSENCE.span(), increase)
}
