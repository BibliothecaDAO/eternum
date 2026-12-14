use crate::commands::ExecutionContext;
use crate::deep;
use crate::geometry::tile_key;
use crate::logic::deep_sites;
use crate::troops::{Coord, ExplorerKey, IBattleResolutionDispatcherTrait};

#[cfg(feature: "blitz")]
pub fn contains(_game_id: u32, _coord: Coord) -> bool {
    false
}

#[cfg(not(feature: "blitz"))]
pub fn contains(game_id: u32, coord: Coord) -> bool {
    crate::logic::game::game_exists(game_id)
        && deep::contains(coord, crate::logic::settlement::spacing(), deep_sites::rules())
}

#[cfg(feature: "blitz")]
pub fn assert_step(game_id: u32, _origin: Coord, destination: Coord) {
    crate::logic::blitz::map::assert_inside(game_id, destination);
}

#[cfg(not(feature: "blitz"))]
pub fn assert_step(game_id: u32, origin: Coord, destination: Coord) {
    let spacing = crate::logic::settlement::spacing();
    if contains(game_id, origin) {
        assert!(on_map(game_id, destination), "movement leaves Deep");
    } else {
        crate::expeditions::assert_same_region(origin, destination, spacing);
    }
}

pub fn on_map(game_id: u32, coord: Coord) -> bool {
    contains(game_id, coord)
        && deep::on_map(
            coord, crate::logic::settlement::spacing(), deep_sites::rules(), deep_sites::size_today(game_id),
        )
}

pub fn arrival(game_id: u32, aspect: u8, context: ExecutionContext) -> Coord {
    let game = context.game.unbox();
    let day = crate::days::day_of(game, crate::clock::day_unit_seconds(game), context.timestamp).index;
    deep_sites::require_ready(game_id, day);
    crate::logic::deep_ticks::assert_caught_up(game_id, context);
    let record = deep_sites::day_record(game_id, day).expect('missing Deep day record');
    let point = deep::point_of(record.arrangement, record.mirror, aspect);
    arrival_at(game_id, record.size, point, context)
}

#[derive(Copy, Drop)]
struct ArrivalSearch {
    game_id: u32,
    point: u8,
    spacing: u32,
    radius: i32,
    context: ExecutionContext,
}

pub fn arrival_at(game_id: u32, size: u8, point: u8, context: ExecutionContext) -> Coord {
    let spacing = crate::logic::settlement::spacing();
    let settings = deep_sites::rules();
    let origin = deep::gate(size, point, spacing, settings);
    clear_expired_occupant(game_id, origin, context);
    if crate::logic::map::occupancy(tile_key(game_id, origin)).is_none() {
        return origin;
    }
    let (gq, gr) = deep::to_axial(origin, spacing);
    let radius = deep::map_radius(settings, size);
    let shells_to_gate: u32 = deep::from_heart(origin, spacing).try_into().unwrap();
    let search = ArrivalSearch { game_id, point, spacing, radius: radius.try_into().unwrap(), context };
    for shell in 1..shells_to_gate + radius + 1 {
        if let Some(tile) = arrival_shell(search, gq, gr, shell) {
            return tile;
        }
    }
    panic!("Deep is full")
}

fn arrival_shell(search: ArrivalSearch, gq: i32, gr: i32, shell: u32) -> Option<Coord> {
    let mut best: Option<(deep::ArrivalPriority, Coord)> = None;
    let radius: i32 = shell.try_into().unwrap();
    for direction in 0_u8..6 {
        let (dq, dr) = axial_direction(direction);
        let (sq, sr) = axial_direction((direction + 2) % 6);
        let corner_q = gq + dq * radius;
        let corner_r = gr + dr * radius;
        for offset in 0..shell {
            let step: i32 = offset.try_into().unwrap();
            let q = corner_q + sq * step;
            let r = corner_r + sr * step;
            let distance = deep::axial_distance(q, r);
            if distance > search.radius {
                continue;
            }
            let tile = deep::to_coord(q, r, search.spacing);
            clear_expired_occupant(search.game_id, tile, search.context);
            if crate::logic::map::occupancy(tile_key(search.game_id, tile)).is_some() {
                continue;
            }
            let priority = deep::arrival_priority(search.point, q, r);
            if let Some((earlier, _)) = best {
                if !deep::arrives_before(priority, earlier) {
                    continue;
                }
            }
            best = Some((priority, tile));
        }
    }
    best.map(|candidate| {
        let (_, tile) = candidate;
        tile
    })
}

fn axial_direction(direction: u8) -> (i32, i32) {
    match direction {
        0 => (1, 0),
        1 => (0, 1),
        2 => (-1, 1),
        3 => (-1, 0),
        4 => (0, -1),
        5 => (1, -1),
        _ => panic!("invalid direction"),
    }
}

pub fn passable(game_id: u32, coord: Coord) -> bool {
    on_map(game_id, coord)
        && crate::logic::map::occupancy(tile_key(game_id, coord))
            .map(|occupied| crate::taxonomy::is_explorer(occupied.category))
            .unwrap_or(false)
}

pub fn clear_expired_occupant(game_id: u32, coord: Coord, context: ExecutionContext) {
    if !contains(game_id, coord) {
        return;
    }
    let Some(occupied) = crate::logic::map::occupancy(tile_key(game_id, coord)) else {
        return;
    };
    let key = ExplorerKey { game_id, explorer_id: occupied.entity_id };
    let Some(explorer) = crate::logic::troops::explorer(key) else {
        return;
    };
    let today = crate::days::day_of(
        context.game.unbox(), crate::clock::day_unit_seconds(context.game.unbox()), context.timestamp,
    )
        .index;
    if crate::logic::army_days::require(key) != today {
        crate::logic::combat::combat_troops(game_id)
            .expire_explorer(key, explorer, crate::commands::action_context(context));
    } else if crate::logic::deep_armies::is_dead(key, explorer, context) {
        let _ = crate::logic::troops::command_explorer(key, None, context.timestamp, context);
    }
}
