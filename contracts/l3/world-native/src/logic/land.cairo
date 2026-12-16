use core::num::traits::Zero;
use eternum_cubit::f128::types::fixed::Fixed;
use crate::balance::land::{LAND_OF_BIOME, STRONG_TROOP_OF_LAND, WEAK_TROOP_OF_LAND};
use crate::biome::Biome;
use crate::math::PercentageValueImpl;
use crate::troops::TroopType;

pub fn damage_multiplier(category: TroopType, biome: Biome, edge: u16) -> Fixed {
    let whole: Fixed = PercentageValueImpl::_100().into();
    match land_edge(category, biome) {
        Option::Some(true) => (whole + edge.into()) / whole,
        Option::Some(false) => (whole - edge.into()) / whole,
        Option::None => 1_u8.into(),
    }
}

pub fn land_edge(category: TroopType, biome: Biome) -> Option<bool> {
    let biome: u8 = biome.into();
    let land: u32 = (*LAND_OF_BIOME.span().at(biome.into())).into();
    if land.is_zero() {
        return Option::None;
    }
    let troop: u8 = category.into();
    if *STRONG_TROOP_OF_LAND.span().at(land - 1) == troop {
        return Option::Some(true);
    }
    if *WEAK_TROOP_OF_LAND.span().at(land - 1) == troop {
        return Option::Some(false);
    }
    Option::None
}
