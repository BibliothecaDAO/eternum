use crate::boss_powers::Fighter;

const BEATEN_UNIT: u128 = 2;
const KILLED_UNIT: u128 = 4;
const HOME_UNIT: u128 = 0x10000000000000000;
const SLOT_UNIT: u128 = 0x10000000000000000;

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Side {
    pub fighter: Fighter,
    pub is_army: bool,
    pub before: u128,
    pub after: u128,
}

#[derive(Copy, Drop, Serde, Debug, PartialEq)]
pub struct Exchange {
    pub game_id: u32,
    pub sides: (Side, Side),
    pub foe_falls_to_many: bool,
}

#[derive(Copy, Drop, Debug, PartialEq, Default)]
pub struct Rivalry {
    pub guarded_together: bool,
    pub beaten: bool,
    pub killed: u128,
}

pub impl RivalryPacking of starknet::storage_access::StorePacking<Rivalry, u128> {
    fn pack(value: Rivalry) -> u128 {
        let guarded = if value.guarded_together {
            1
        } else {
            0
        };
        let beaten = if value.beaten {
            BEATEN_UNIT
        } else {
            0
        };
        guarded + beaten + value.killed * KILLED_UNIT
    }

    fn unpack(value: u128) -> Rivalry {
        Rivalry {
            guarded_together: value % BEATEN_UNIT != 0,
            beaten: value / BEATEN_UNIT % 2 != 0,
            killed: value / KILLED_UNIT,
        }
    }
}

pub fn strike(rivalry: Rivalry, foe: Side, killed_limit: u128) -> Rivalry {
    Rivalry {
        beaten: rivalry.beaten || foe.after == 0,
        killed: core::cmp::min(rivalry.killed + foe.before - foe.after, killed_limit),
        ..rivalry,
    }
}

#[derive(Copy, Drop, Debug, PartialEq)]
pub struct FoeMark {
    pub foe: Fighter,
    pub losses_left: u64,
}

pub impl FoeMarkPacking of starknet::storage_access::StorePacking<FoeMark, felt252> {
    fn pack(value: FoeMark) -> felt252 {
        u256 {
            low: value.foe.entity_id.into() + value.foe.home.into() * HOME_UNIT,
            high: value.losses_left.into() + value.foe.slot.into() * SLOT_UNIT,
        }
            .try_into()
            .unwrap()
    }

    fn unpack(value: felt252) -> FoeMark {
        let value: u256 = value.into();
        FoeMark {
            foe: Fighter {
                entity_id: (value.low % HOME_UNIT).try_into().unwrap(),
                slot: (value.high / SLOT_UNIT).try_into().unwrap(),
                home: (value.low / HOME_UNIT).try_into().unwrap(),
            },
            losses_left: (value.high % SLOT_UNIT).try_into().unwrap(),
        }
    }
}

pub fn first_mark(army: u128, foe: Side, foe_percent: u8, loss_percent: u8) -> FoeMark {
    let losses_left = if foe.before * 100 < army * foe_percent.into() {
        0
    } else {
        (army * loss_percent.into() / 100).try_into().unwrap()
    };
    FoeMark { foe: foe.fighter, losses_left }
}

pub fn after_losses(mark: FoeMark, lost: u128) -> FoeMark {
    let left: u128 = mark.losses_left.into();
    FoeMark { losses_left: (left - core::cmp::min(left, lost)).try_into().unwrap(), ..mark }
}
