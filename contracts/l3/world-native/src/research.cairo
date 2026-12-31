pub const OATH_SLOTS_BASE: u8 = 2;
pub const OATH_SLOTS_STEPS: u8 = 3;
pub const LORE_WELLS: u8 = 1;
pub const LORE_SHRINES: u8 = 2;
pub const LORE_SPIRES: u8 = 3;

pub const FIELDS_RESEARCH: u8 = 0;
pub const TOOLS_RESEARCH: u8 = 1;
pub const CONSCRIPTION_RESEARCH: u8 = 2;
pub const LORE_RESEARCH: u8 = 3;
pub const OATH_SLOTS_RESEARCH: u8 = 4;
pub const STAMINA_RESEARCH: u8 = 5;
pub const RATIONS_RESEARCH: u8 = 6;
pub const DOCTRINE_RESEARCH: u8 = 7;
pub const DOCTRINE_KIND: u8 = 8;
pub const DOCTRINE_KNIGHTS: u8 = 1;
pub const DOCTRINE_ARCHERS: u8 = 2;
pub const DOCTRINE_SCOUTS: u8 = 3;
pub const HOMECOMING_RESEARCH: u8 = 9;
pub const PACK_LOAD_RESEARCH: u8 = 10;
pub const ARCHITECTURE_RESEARCH: u8 = 11;
pub const TROOP_CAPACITY_RESEARCH: u8 = 12;
pub const STABLE_STALLS: u8 = 4;
pub const MAX_PASTURES: u8 = 4;
pub const ARCHITECTURE_STEP_BPS: u16 = 500;
pub const OATH_SLOTS_FIRST: u8 = 1;

// Building categories used by construction and research.
pub const STOREROOM: u8 = 2;
pub const WORKSHOP: u8 = 25;
pub const BARRACKS: u8 = 28;
pub const RANGE: u8 = 31;
pub const FARM: u8 = 37;
pub const RATIONS_DEPOT: u8 = 41;
pub const SUPPLY_YARD: u8 = 42;
pub const SCOUTS_LODGE: u8 = 43;
pub const CONSCRIPTION_CAMP: u8 = 44;
pub const POND: u8 = 48;

pub const MEADOW: u8 = 50;
pub const ORCHARD: u8 = 51;
pub const GROVE: u8 = 52;
pub const PASTURE: u8 = 53;
pub const TAVERN: u8 = 54;

pub const DONKEY_STABLE: u8 = 55;
pub const ARMORY: u8 = 56;

pub const PRODUCERS: [u8; 5] = [FARM, WORKSHOP, BARRACKS, RANGE, SCOUTS_LODGE];

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct ResearchRow {
    pub row: u8,
    pub opens_at: u8,
    pub last_level: u16,
    pub ladder: bool,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Research {
    pub structure_id: u64,
    pub row: u8,
    pub troop: u8,
}

pub fn pasture_cap_for_level(level: u8) -> u8 {
    if level >= MAX_PASTURES {
        MAX_PASTURES
    } else {
        level + 1
    }
}

pub fn output_research(category: u8) -> Option<u8> {
    if category == FARM {
        Some(FIELDS_RESEARCH)
    } else if category == WORKSHOP {
        Some(TOOLS_RESEARCH)
    } else if category == BARRACKS || category == RANGE || category == SCOUTS_LODGE {
        Some(CONSCRIPTION_RESEARCH)
    } else {
        None
    }
}

pub fn assert_troop_choice(row: u8, troop: u8) {
    if row == DOCTRINE_RESEARCH {
        assert!(troop >= DOCTRINE_KNIGHTS && troop <= DOCTRINE_SCOUTS, "doctrine needs a troop kind");
    } else {
        assert!(troop == 0, "only the doctrine takes a troop kind");
    }
}

pub fn doctrine_resource(kind: u8) -> u8 {
    let category = if kind == DOCTRINE_KNIGHTS {
        BARRACKS
    } else if kind == DOCTRINE_ARCHERS {
        RANGE
    } else {
        SCOUTS_LODGE
    };
    crate::buildings::produced_resource(category)
}

pub fn assert_learnable(row: ResearchRow, level: u16, castle: u8) {
    assert!(row.last_level == 0 || level <= row.last_level, "research row is complete");
    assert!(castle >= opens_at(row, level), "research needs a higher realm level");
}

pub fn opens_at(row: ResearchRow, level: u16) -> u8 {
    if row.ladder {
        row.opens_at
    } else {
        row.opens_at + (level - 1).try_into().unwrap()
    }
}

pub fn essence_price(row: ResearchRow, level: u16, first_by_castle: Span<u128>, increase: u16) -> u128 {
    let first = *first_by_castle.at(opens_at(row, level).into());
    if row.ladder {
        crate::buildings::on_ladder(first, (level - 1).into(), increase)
    } else {
        first
    }
}

pub fn tier_slot(row: u8) -> (u64, u64) {
    match row {
        0 => (0x1, 8),
        1 => (0x80, 8),
        2 => (0x4000, 8),
        4 => (0x1000000, 8),
        5 => (0x8000000, 8),
        6 => (0x40000000, 4),
        7 => (0x100000000, 4),
        11 => (0x400000000, 4),
        10 => (0x1000000000000, 4),
        _ => panic!("invalid research row"),
    }
}

pub fn oath_slots(level: u16) -> u8 {
    OATH_SLOTS_FIRST + level.try_into().unwrap()
}

#[starknet::interface]
pub trait IResearch<T> {
    fn research(
        ref self: T,
        game_id: u32,
        actor: starknet::ContractAddress,
        command: Research,
        context: crate::commands::ActionContext,
    );
}
