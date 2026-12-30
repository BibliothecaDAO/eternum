use crate::resources::ResourceKey;
use crate::stamina::StaminaTrait;
use crate::troops::{Coord, Stamina, StaminaRefill, TroopBoosts};

pub fn refill(
    home: ResourceKey,
    coord: Coord,
    ref stamina: Stamina,
    ref boosts: TroopBoosts,
    maximum: u64,
    rate_bps: u32,
    bonus_per_hour: u16,
    request: StaminaRefill,
) {
    let since: u64 = stamina.settled_at.into();
    if since == request.timestamp {
        return;
    }
    if since == 0 || !crate::rules::DAYS_IN_PLAY || crate::logic::expeditions::depth_at(home.game_id, coord) == 3 {
        settle(ref stamina, ref boosts, maximum, request, request.timestamp, rate_bps, bonus_per_hour);
        return;
    }
    for window in crate::logic::boon_effects::traveller_windows(home, since, request.timestamp) {
        settle(ref stamina, ref boosts, maximum, request, *window.start, rate_bps, bonus_per_hour);
        let rate_in_window = rate_bps * Into::<u16, u32>::into(*window.percent) / 100;
        settle(ref stamina, ref boosts, maximum, request, *window.end, rate_in_window, bonus_per_hour);
    }
    settle(ref stamina, ref boosts, maximum, request, request.timestamp, rate_bps, bonus_per_hour);
}

fn settle(
    ref stamina: Stamina,
    ref boosts: TroopBoosts,
    maximum: u64,
    request: StaminaRefill,
    until: u64,
    rate_bps: u32,
    bonus_per_hour: u16,
) {
    stamina
        .refill_to_max(
            ref boosts,
            maximum,
            request.stamina_config,
            request.armies_tick_in_seconds,
            until,
            rate_bps,
            bonus_per_hour,
        );
}
