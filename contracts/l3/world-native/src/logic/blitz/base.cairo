use starknet::ContractAddress;
use crate::buildings::StructureBuildings;
use crate::resources::ResourceKey;
use crate::troops::Coord;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct PlaceBuildings {
    pub structure_id: u64,
    pub category: u8,
    pub places: Span<Coord>,
}

#[starknet::interface]
pub trait IBaseCommands<T> {
    fn place_buildings(
        ref self: T,
        game_id: u32,
        actor: ContractAddress,
        command: PlaceBuildings,
        context: crate::commands::ActionContext,
    );
    fn raise_building(
        ref self: T,
        game_id: u32,
        actor: ContractAddress,
        command: crate::buildings::ChangeBuilding,
        context: crate::commands::ActionContext,
    );
    fn destroy_building(
        ref self: T,
        game_id: u32,
        actor: ContractAddress,
        command: crate::buildings::ChangeBuilding,
        context: crate::commands::ActionContext,
    );
}

#[starknet::interface]
pub trait IOutputTransfer<T> {
    fn move_output(ref self: T, place: ResourceKey, from: ContractAddress, to: ContractAddress, timestamp: u64);
}

pub fn raised_to(category: u8) -> u8 {
    *crate::balance::structures::RAISED_TO.span().at(category.into() - 1)
}

pub fn castle_for(category: u8) -> u8 {
    *crate::balance::structures::CASTLE_FOR.span().at(category.into() - 1)
}

pub fn made_by_order(resource_type: u8) -> bool {
    (*crate::balance::resources::RECIPES.span().at(resource_type.into() - 1)).complex_count != 0
}

pub fn standing_in_line(counts: StructureBuildings, first: u8) -> u8 {
    let mut standing = 0;
    let mut category = first;
    while category != 0 {
        standing += crate::buildings::category_count(counts, category);
        category = raised_to(category);
    }
    standing
}

pub fn copies_price(base: u128, standing: u128, copies: u128, increase: u16) -> u128 {
    let step = crate::math::PercentageImpl::get(base, increase.into());
    let mut price = 0;
    for copy in standing..standing + copies {
        price += base + copy * copy * step;
    }
    price
}

pub fn standing_buildings(counts: StructureBuildings) -> Span<(u8, u8)> {
    let mut standing = array![];
    let mut first = 1_u8;
    for packed in array![counts.packed_counts_1, counts.packed_counts_2, counts.packed_counts_3] {
        let mut rest = packed;
        let mut category = first;
        while rest != 0 {
            let (above, count) = core::num::traits::DivRem::div_rem(rest, 256);
            if count != 0 {
                standing.append((category, count.try_into().unwrap()));
            }
            rest = above;
            category += 1;
        }
        first += 16;
    }
    standing.span()
}
