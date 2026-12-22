#[cfg(not(feature: "blitz"))]
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum Discovery {
    None,
    Camp,
    Rift,
    Beasts,
    Shrine,
    Well,
    Spire,
    BeastBand,
    VeilBoss,
    DeepShadow,
}

#[cfg(feature: "blitz")]
#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub enum Discovery {
    None,
    Camp,
    Rift,
    Ruin: crate::army_relics::ArmyRelic,
    Beasts,
    Shrine,
    Well,
    Spire,
    Mine,
    Hyperstructure,
}

pub fn is_frontier_site(occupancy: Option<crate::map::TileOccupancy>) -> bool {
    match occupancy {
        Option::Some(site) => !site.is_structure
            && (site.category == crate::taxonomy::SHRINE_OCCUPIER || site.category == crate::taxonomy::WELL_OCCUPIER),
        Option::None => false,
    }
}

pub fn tile_occupier(discovery: Discovery) -> Option<u8> {
    match discovery {
        Discovery::Shrine => Some(crate::taxonomy::SHRINE_OCCUPIER),
        Discovery::Well => Some(crate::taxonomy::WELL_OCCUPIER),
        Discovery::Spire => Some(crate::taxonomy::DORMANT_SPIRE_OCCUPIER),
        _ => None,
    }
}


#[starknet::interface]
pub trait IExpeditionReveal<T> {
    fn reveal_expedition_tile(
        ref self: T, key: crate::map::TileKey, explorer_id: u64, seed: u256, context: crate::commands::ActionContext,
    ) -> Discovery;
}

#[starknet::interface]
pub trait ILayerGuardians<T> {
    fn raise_guardian(
        ref self: T,
        home: crate::resources::ResourceKey,
        center: crate::troops::Coord,
        context: crate::commands::ActionContext,
    );
}
