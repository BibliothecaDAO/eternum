const RANGE_4: u16 = 0x10;
const RANGE_10: u16 = 0x400;
const LINE_FISH: u128 = 0x10000000000;
const LINE_WAITING: u128 = 0x100000000000000;
const LINE_KINDS: u128 = 0x200000000000000;

#[derive(Copy, Drop)]
pub struct Fish {
    pub species: u8,
    pub size: u8,
    pub shimmer: bool,
}

#[derive(Copy, Drop)]
pub struct FishLine {
    pub caught_at: u64,
    pub fish: u16,
    pub waiting: bool,
    pub kinds: u16,
}

pub fn pack_fish(fish: Fish) -> u16 {
    let shimmer = if fish.shimmer {
        RANGE_10
    } else {
        0
    };
    fish.species.into() + fish.size.into() * RANGE_4 + shimmer
}

pub fn pack_line(line: FishLine) -> u128 {
    let waiting = if line.waiting {
        LINE_WAITING
    } else {
        0
    };
    line.caught_at.into() + line.fish.into() * LINE_FISH + waiting + line.kinds.into() * LINE_KINDS
}

pub fn unpack_line(packed: u128) -> FishLine {
    let before_kinds = packed % LINE_KINDS;
    FishLine {
        caught_at: (packed % LINE_FISH).try_into().unwrap(),
        fish: (before_kinds % LINE_WAITING / LINE_FISH).try_into().unwrap(),
        waiting: before_kinds >= LINE_WAITING,
        kinds: (packed / LINE_KINDS).try_into().unwrap(),
    }
}

pub fn room_base(room: u8) -> u64 {
    match room {
        0 => 1,
        1 => 0x10000,
        2 => 0x100000000,
        3 => 0x1000000000000,
        _ => panic!("a pond has no such room"),
    }
}
