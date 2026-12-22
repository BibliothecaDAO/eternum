use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use starknet::storage_access::StorePacking;
use crate::achievements::{ALLY, DUELIST, RAIDER, TACTICIAN, WARLORD};
use crate::balance::glory::{
    RAIDER_HELD_TICKS, TACTICIAN_FOE_PERCENT, TACTICIAN_LOSS_PERCENT, WARLORD_TROOPS_PER_REALM,
};
use crate::guards::GuardKey;
use crate::logic::achievements::add;
use crate::resources::ResourceKey;
use crate::rivals::{Exchange, FoeMark, Rivalry, Side, after_losses, first_mark, strike};

pub fn exchanged(exchange: Exchange) {
    let Exchange { game_id, sides, foe_falls_to_many } = exchange;
    let (first, second) = sides;
    struck(game_id, first, second);
    struck(game_id, second, first);
    measured(game_id, first, second, foe_falls_to_many);
    measured(game_id, second, first, foe_falls_to_many);
}

fn struck(game_id: u32, side: Side, foe: Side) {
    if side.fighter.home == 0 || foe.fighter.home == 0 || foe.before == foe.after {
        return;
    }
    let home = ResourceKey { game_id, entity_id: side.fighter.home };
    let before = rivalry(home, foe.fighter.home);
    let after = strike(before, foe, WARLORD_TROOPS_PER_REALM);
    if after == before {
        return;
    }
    write_rivalry(home, foe.fighter.home, after);
    if after.beaten && !before.beaten {
        add(home, DUELIST, 1);
    }
    if after.killed != before.killed {
        add(home, WARLORD, after.killed - before.killed);
    }
}

fn measured(game_id: u32, army: Side, foe: Side, foe_falls_to_many: bool) {
    if !army.is_army || army.after == 0 {
        return;
    }
    let key = (game_id, army.fighter.entity_id);
    let stored = crate::state::read().troops.foe_marks.read(key);
    let held: FoeMark = StorePacking::unpack(stored);
    let mark = if stored != 0 && held.foe == foe.fighter {
        held
    } else if foe_falls_to_many {
        FoeMark { foe: foe.fighter, losses_left: 0 }
    } else {
        first_mark(army.before, foe, TACTICIAN_FOE_PERCENT, TACTICIAN_LOSS_PERCENT)
    };
    let mark = after_losses(mark, army.before - army.after);
    let fell = foe.after == 0;
    let packed = if fell {
        0
    } else {
        StorePacking::pack(mark)
    };
    if packed != stored {
        crate::state::write().troops.foe_marks.write(key, packed);
    }
    if fell && mark.losses_left != 0 {
        add(ResourceKey { game_id, entity_id: army.fighter.home }, TACTICIAN, 1);
    }
}

pub fn guarded_together(joined: GuardKey) {
    let game_id = joined.game_id;
    let home = crate::logic::deep_garrisons::home(joined);
    for slot in 0..crate::rules::DEEP_GUARD_SLOTS {
        let other = crate::logic::deep_garrisons::home(GuardKey { slot, ..joined });
        if other != 0 && other != home {
            became_allies(game_id, home, other);
        }
    }
}

fn became_allies(game_id: u32, home: u64, other: u64) {
    let first = ResourceKey { game_id, entity_id: core::cmp::min(home, other) };
    let second = ResourceKey { game_id, entity_id: core::cmp::max(home, other) };
    let before = rivalry(first, second.entity_id);
    if before.guarded_together {
        return;
    }
    write_rivalry(first, second.entity_id, Rivalry { guarded_together: true, ..before });
    add(first, ALLY, 1);
    add(second, ALLY, 1);
}

pub fn site_taken(home: ResourceKey, site: ResourceKey, held_by: u8, timestamp: u64) {
    let state = crate::state::write();
    let tick = timestamp / crate::clock::armies_tick_seconds(crate::logic::game::game(site.game_id));
    let held_since = state.season.site_held_at.read((site.game_id, site.entity_id));
    state.season.site_held_at.write((site.game_id, site.entity_id), tick);
    if held_by == 0 || tick < held_since + RAIDER_HELD_TICKS {
        return;
    }
    let today = crate::logic::glory::day(site.game_id, timestamp);
    let taken_today = (home.game_id, home.entity_id, site.entity_id.into(), today);
    if state.season.glory_caps.read(taken_today) != 0 {
        return;
    }
    state.season.glory_caps.write(taken_today, 1);
    add(home, RAIDER, 1);
}

fn rivalry(home: ResourceKey, other: u64) -> Rivalry {
    StorePacking::unpack(crate::state::read().season.rivalries.read((home.game_id, home.entity_id, other)))
}

fn write_rivalry(home: ResourceKey, other: u64, rivalry: Rivalry) {
    crate::state::write()
        .season
        .rivalries
        .write((home.game_id, home.entity_id, other), StorePacking::pack(rivalry));
}
