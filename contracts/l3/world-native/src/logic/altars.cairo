use core::dict::Felt252Dict;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::boons::{AltarMinutes, BOON_KINDS, BoonDayKey, BoonKind, SentBane};
use crate::race::AspectKey;

const MINUTES_WIDTH: u128 = 0x10000;
const FREE_DAY_PLACE: u128 = 0x10000000000000000;

#[derive(Copy, Drop)]
struct Bar {
    minutes: AltarMinutes,
    free_day: u64,
}

#[derive(Destruct)]
pub struct AltarBars {
    game_id: u32,
    threshold: u32,
    minutes: Felt252Dict<u32>,
    free_days: Felt252Dict<u64>,
}

#[generate_trait]
pub impl AltarBarsImpl of AltarBarsTrait {
    fn load(game_id: u32) -> AltarBars {
        let mut minutes: Felt252Dict<u32> = Default::default();
        let mut free_days: Felt252Dict<u64> = Default::default();
        for aspect in 1_u8..5 {
            let bar = stored_bar(AspectKey { game_id, aspect });
            for kind in BOON_KINDS.span() {
                minutes.insert(place(aspect, *kind), minutes_of(bar.minutes, *kind));
            }
            free_days.insert(aspect.into(), bar.free_day);
        }
        AltarBars { game_id, threshold: crate::logic::deep_rules::rules().altar_threshold, minutes, free_days }
    }

    fn hold(ref self: AltarBars, aspect: u8, kind: BoonKind) {
        if !self.is_full(aspect) {
            let place = place(aspect, kind);
            let minutes = self.minutes.get(place);
            self.minutes.insert(place, minutes + 1);
        }
    }

    fn is_full(ref self: AltarBars, aspect: u8) -> bool {
        let AltarMinutes { traveller, hunter, worker, warrior } = self.minutes(aspect);
        traveller + hunter + worker + warrior >= self.threshold
    }

    fn give_filled(ref self: AltarBars, aspect: u8, today: u64, heights: Span<u32>) {
        if self.is_full(aspect) && self.free_days.get(aspect.into()) <= today + 1 {
            self.give(aspect, today, heights);
        }
    }

    fn give_waiting(ref self: AltarBars, today: u64) {
        for aspect in 1_u8..5 {
            let free_day = self.free_days.get(aspect.into());
            if free_day != 0 && free_day <= today + 1 && self.is_full(aspect) {
                self.give(aspect, free_day - 1, stored_heights(self.game_id));
            }
        }
        self.save();
    }

    fn give(ref self: AltarBars, source: u8, filled_day: u64, heights: Span<u32>) {
        let game_id = self.game_id;
        let day = core::cmp::max(filled_day + 1, crate::state::read().banes.next_open_day.read(game_id));
        if !is_played(game_id, filled_day, day) {
            return;
        }
        let kind = self.strongest(source);
        crate::logic::boons::bless(BoonDayKey { game_id, aspect: source, day }, kind);
        crate::logic::boons::curse(
            BoonDayKey { game_id, aspect: highest_rival(source, heights), day }, SentBane { kind, sender: source },
        );
        for kind in BOON_KINDS.span() {
            self.minutes.insert(place(source, *kind), 0);
        }
        self.free_days.insert(source.into(), day + 1);
    }

    fn strongest(ref self: AltarBars, aspect: u8) -> BoonKind {
        let mut strongest = BoonKind::Traveller;
        let mut most = 0;
        for kind in BOON_KINDS.span() {
            let minutes = self.minutes.get(place(aspect, *kind));
            if minutes > most {
                strongest = *kind;
                most = minutes;
            }
        }
        strongest
    }

    fn minutes(ref self: AltarBars, aspect: u8) -> AltarMinutes {
        AltarMinutes {
            traveller: self.minutes.get(place(aspect, BoonKind::Traveller)),
            hunter: self.minutes.get(place(aspect, BoonKind::Hunter)),
            worker: self.minutes.get(place(aspect, BoonKind::Worker)),
            warrior: self.minutes.get(place(aspect, BoonKind::Warrior)),
        }
    }

    fn save(ref self: AltarBars) {
        for aspect in 1_u8..5 {
            let bar = Bar { minutes: self.minutes(aspect), free_day: self.free_days.get(aspect.into()) };
            save_bar(AspectKey { game_id: self.game_id, aspect }, bar);
        }
    }
}

pub fn close_day_to_boons(game_id: u32, today: u64) {
    let state = crate::state::write();
    if state.banes.next_open_day.read(game_id) <= today {
        state.banes.next_open_day.write(game_id, today + 1);
    }
}

pub fn minutes(key: AspectKey) -> AltarMinutes {
    stored_bar(key).minutes
}

fn is_played(game_id: u32, from_day: u64, day: u64) -> bool {
    let game = crate::logic::game::game(game_id);
    let unit = crate::clock::day_unit_seconds(game);
    let mut cursor = crate::days::day_at_index(game, unit, from_day);
    while cursor.index < day && cursor.end < game.end_at {
        cursor = crate::days::day_of(game, unit, cursor.end);
    }
    cursor.index == day
}

fn highest_rival(source: u8, heights: Span<u32>) -> u8 {
    let mut rival = 0;
    let mut highest = 0;
    for aspect in 1_u8..5 {
        let height = *heights.at((aspect - 1).into());
        if aspect != source && (rival == 0 || height > highest) {
            rival = aspect;
            highest = height;
        }
    }
    rival
}

fn stored_heights(game_id: u32) -> Span<u32> {
    let mut heights = array![];
    for aspect in 1_u8..5 {
        heights.append(crate::logic::race::hyperstructure(AspectKey { game_id, aspect }).height);
    }
    heights.span()
}

fn stored_bar(key: AspectKey) -> Bar {
    let mut packed = crate::state::read().banes.altar_minutes.read((key.game_id, key.aspect));
    let free_day = (packed / FREE_DAY_PLACE).try_into().unwrap();
    let mut minutes = array![];
    for _ in 0_u8..4 {
        minutes.append((packed % MINUTES_WIDTH).try_into().unwrap());
        packed /= MINUTES_WIDTH;
    }
    let minutes = AltarMinutes {
        traveller: *minutes.at(0), hunter: *minutes.at(1), worker: *minutes.at(2), warrior: *minutes.at(3),
    };
    Bar { minutes, free_day }
}

fn save_bar(key: AspectKey, bar: Bar) {
    let mut packed: u128 = bar.free_day.into();
    for kind in array![BoonKind::Warrior, BoonKind::Worker, BoonKind::Hunter, BoonKind::Traveller] {
        packed = packed * MINUTES_WIDTH + minutes_of(bar.minutes, kind).into();
    }
    let state = crate::state::write();
    if state.banes.altar_minutes.read((key.game_id, key.aspect)) != packed {
        state.banes.altar_minutes.write((key.game_id, key.aspect), packed);
        crate::logic::boons::emit('AltarMinutes', key, bar.minutes);
    }
}

fn minutes_of(minutes: AltarMinutes, kind: BoonKind) -> u32 {
    match kind {
        BoonKind::Traveller => minutes.traveller,
        BoonKind::Hunter => minutes.hunter,
        BoonKind::Worker => minutes.worker,
        BoonKind::Warrior => minutes.warrior,
    }
}

fn place(aspect: u8, kind: BoonKind) -> felt252 {
    let index = match kind {
        BoonKind::Traveller => 0,
        BoonKind::Hunter => 1,
        BoonKind::Worker => 2,
        BoonKind::Warrior => 3,
    };
    aspect.into() * 4 + index
}
