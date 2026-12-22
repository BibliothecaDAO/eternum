use core::dict::Felt252Dict;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::commands::ExecutionContext;
use crate::deep::{DeepShare, IDeepBanesDispatcherTrait};
use crate::guards::GuardKey;
use crate::logic::race::DeepRaceTrait;
use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};
use crate::stamina::StaminaSourceTrait;

#[derive(Copy, Drop)]
struct Guard {
    key: GuardKey,
    home: u64,
    loss: u128,
    antidote_loss: u128,
    antidote_end_tick: u64,
    end: u64,
}

#[derive(Copy, Drop)]
struct Site {
    is_heart: bool,
    kind: u8,
    aspect: u8,
    pay: u32,
    amount: u128,
    first: u32,
    last: u32,
}

#[derive(Copy, Drop)]
struct Held {
    sites: Span<Site>,
    guards: Span<Guard>,
    counts: Span<u128>,
    ticks: Span<u64>,
    minutes: Span<u128>,
    contribution: Span<u128>,
    owed: Span<u128>,
    day_end: u64,
}

#[derive(Destruct)]
struct Payouts {
    race: crate::logic::race::DeepRace,
    altars: Felt252Dict<u32>,
    altar_threshold: u32,
}

pub fn initialize(game_id: u32) {
    let state = crate::state::write();
    if state.deep.paid_tick.read(game_id).is_some() {
        return;
    }
    let game = crate::logic::game::game(game_id);
    let tick = game.start_main_at / crate::clock::armies_tick_seconds(game);
    save_cursor(game_id, tick);
}

#[cfg(feature: "blitz")]
pub fn settle(_game_id: u32, _context: ExecutionContext) {}

#[cfg(not(feature: "blitz"))]
pub fn settle(game_id: u32, context: ExecutionContext) {
    let game = context.game.unbox();
    if context.timestamp < game.start_main_at {
        return;
    }
    if context.timestamp < game.end_at {
        let day = crate::days::day_of(game, crate::clock::day_unit_seconds(game), context.timestamp).index;
        crate::logic::deep_sites::record_day_draw(game_id, day, context.raw_root);
    }
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let end = crate::logic::race::result(game_id).map(|value| value.ended_at).unwrap_or(game.end_at);
    let last = core::cmp::min(context.timestamp, end) / interval;
    let cursor = crate::state::read().deep.paid_tick.read(game_id).expect('missing Deep cursor');
    let (reached, paid) = if cursor < last {
        walk(game_id, cursor, last, context)
    } else {
        (cursor, false)
    };
    if reached < last {
        return;
    }
    crate::logic::race::finish_expired(game_id, context.timestamp);
    if !paid && crate::logic::race::result(game_id).is_none() && context.timestamp < game.end_at {
        roll_over(game_id, context);
    }
}

pub fn assert_caught_up(game_id: u32, context: ExecutionContext) {
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    assert_paid_to(game_id, core::cmp::min(context.timestamp, context.game.unbox().end_at) / interval);
}

pub fn assert_paid_to(game_id: u32, tick: u64) {
    let cursor = crate::state::read().deep.paid_tick.read(game_id).expect('missing Deep cursor');
    assert!(cursor >= tick, "The Deep is catching up, try again in a moment");
}

fn walk(game_id: u32, cursor: u64, last: u64, context: ExecutionContext) -> (u64, bool) {
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let mut held = held(game_id, cursor, context);
    if held.guards.is_empty() {
        save_cursor(game_id, last);
        return (last, false);
    }
    let mut payouts = payouts(game_id, (cursor + 1) * interval);
    let mut reached = cursor;
    let mut spent = 0;
    while reached < last {
        let boundary = (reached + 1) * interval;
        if boundary - 1 >= held.day_end {
            if reached > cursor {
                save_cursor(game_id, reached);
                write_payouts(game_id, ref payouts, held, reached * interval, context);
                return (reached, true);
            }
            if !roll_over(game_id, context) {
                return (reached, false);
            }
            save_cursor(game_id, last);
            return (last, false);
        }
        let (drained, deaths) = drain(held, boundary, interval);
        let cost = alive_count(held.counts) + deaths * crate::rules::DEEP_CATCH_UP_DEATH_TICKS;
        if reached > cursor && spent + cost > crate::rules::DEEP_CATCH_UP_GUARD_TICKS {
            break;
        }
        spent += cost;
        held = drained;
        reached += 1;
        if !alive(held.counts) {
            save_cursor(game_id, last);
            write_payouts(game_id, ref payouts, held, boundary, context);
            return (last, true);
        }
        held = pay_sites(game_id, held, boundary, ref payouts);
        if payouts.race.finish_tick(heart_holder(held), boundary) {
            break;
        }
    }
    save_cursor(game_id, reached);
    write_payouts(game_id, ref payouts, held, reached * interval, context);
    (reached, reached > cursor)
}

fn held(game_id: u32, cursor: u64, context: ExecutionContext) -> Held {
    let rules = crate::logic::deep_rules::rules();
    let unit = crate::clock::day_unit_seconds(context.game.unbox());
    let mut sites = array![];
    let mut guards = array![];
    let mut counts = array![];
    let mut ticks = array![];
    let mut zeros = array![];
    let mut held_day = None;
    let mut day_end = 0;
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let size = crate::logic::deep_sites::size_today(game_id);
    for index in 0..crate::logic::deep_sites::site_count(size) {
        let site_id = crate::logic::deep_sites::site_id(game_id, index);
        let Some(site) = crate::logic::deep_sites::site(ResourceKey { game_id, entity_id: site_id }) else {
            continue;
        };
        let first = guards.len();
        let ring = crate::logic::deep_sites::site_rules(game_id, site);
        for slot in 0..crate::rules::DEEP_GUARD_SLOTS {
            let key = GuardKey { game_id, structure_id: site_id, slot };
            let home = crate::logic::deep_garrisons::home(key);
            if home == 0 {
                continue;
            }
            match held_day {
                Some(day) => assert!(day == site.day, "Deep garrisons span multiple days"),
                None => {
                    held_day = Some(site.day);
                    day_end = crate::days::day_at_index(context.game.unbox(), unit, site.day).end;
                },
            }
            let guard = crate::logic::guards::guard(key);
            assert!(guard.troops.count != 0, "empty garrison holds a Deep slot");
            let poison = ring.poison + crate::logic::boss_powers::garrison_venom(key);
            let loss = crate::army_relics::deep_loss_for_army(guard.oaths, poison, 0);
            let antidote_loss = crate::army_relics::deep_loss_for_army(guard.oaths, poison, guard.antidote.rank);
            guards
                .append(
                    Guard {
                        key,
                        home,
                        loss,
                        antidote_loss,
                        antidote_end_tick: guard.antidote.expires_at / interval,
                        end: day_end,
                    },
                );
            counts.append(guard.troops.count);
            ticks.append(cursor);
            zeros.append(0);
        }
        if guards.len() == first {
            continue;
        }
        let aspect = site.aspect;
        let (pay, amount) = if pays_resources(site.kind) {
            (0, ring.pay)
        } else {
            (crate::deep::site_pay(rules.building_pay, site.ring), 0)
        };
        sites.append(Site { is_heart: index == 0, kind: site.kind, aspect, pay, amount, first, last: guards.len() });
    }
    let zeros = zeros.span();
    Held {
        sites: sites.span(),
        guards: guards.span(),
        counts: counts.span(),
        ticks: ticks.span(),
        minutes: zeros,
        contribution: zeros,
        owed: zeros,
        day_end,
    }
}

fn pays_resources(kind: u8) -> bool {
    crate::deep::is_core(kind) || crate::deep::is_mine(kind)
}

fn payouts(game_id: u32, boundary: u64) -> Payouts {
    let altar_threshold = crate::logic::deep_rules::rules().altar_threshold;
    let mut altars: Felt252Dict<u32> = Default::default();
    for aspect in 1_u8..5 {
        altars.insert(aspect.into(), crate::state::read().banes.altar_bars.read((game_id, aspect)));
    }
    Payouts { race: crate::logic::race::DeepRaceTrait::load(game_id, boundary), altars, altar_threshold }
}

fn drain(held: Held, boundary: u64, interval: u64) -> (Held, u64) {
    let mut counts = array![];
    let mut ticks = array![];
    let mut deaths = 0;
    for index in 0..held.guards.len() {
        let guard = *held.guards.at(index);
        let before = *held.counts.at(index);
        let last_tick = *held.ticks.at(index);
        let tick = core::cmp::min(boundary, guard.end) / interval;
        if before == 0 || tick <= last_tick {
            counts.append(before);
            ticks.append(last_tick);
            continue;
        }
        // The catch-up walk drains one boundary before paying its survivors.
        let loss = if tick <= guard.antidote_end_tick {
            guard.antidote_loss
        } else {
            guard.loss
        };
        let after = crate::deep::troops_after_ticks(before, last_tick, tick, loss);
        if after == 0 {
            deaths += 1;
        }
        counts.append(after);
        ticks.append(tick);
    }
    (Held { counts: counts.span(), ticks: ticks.span(), ..held }, deaths)
}

fn alive_count(counts: Span<u128>) -> u64 {
    let mut alive = 0;
    for count in counts {
        if *count != 0 {
            alive += 1;
        }
    }
    alive
}

fn alive(counts: Span<u128>) -> bool {
    for count in counts {
        if *count != 0 {
            return true;
        }
    }
    false
}

fn pay_sites(game_id: u32, held: Held, boundary: u64, ref payouts: Payouts) -> Held {
    let mut minutes = array![];
    let mut contribution = array![];
    let mut owed = array![];
    for site in held.sites {
        let shares = shares(@held, *site);
        let (guarded, contributions, payments) = if shares.is_empty() {
            (array![].span(), array![].span(), array![].span())
        } else if pays_resources(*site.kind) {
            (array![].span(), array![].span(), crate::race::split_payment(*site.amount, shares))
        } else if crate::deep::is_altar(*site.kind) {
            charge_altar(game_id, *site.aspect, *site.pay, boundary, ref payouts);
            let minute = crate::race::split_payment(crate::rules::RESOURCE_PRECISION, shares);
            (minute, array![].span(), array![].span())
        } else {
            let progress = payouts.race.build_archive(*site.aspect, shares, *site.pay, boundary);
            (array![].span(), progress, array![].span())
        };
        let mut share = 0;
        for index in *site.first..*site.last {
            let paid = *held.counts.at(index) != 0;
            minutes.append(*held.minutes.at(index) + share_of(guarded, share, paid));
            contribution.append(*held.contribution.at(index) + share_of(contributions, share, paid));
            owed.append(*held.owed.at(index) + share_of(payments, share, paid));
            if paid {
                share += 1;
            }
        }
    }
    Held { minutes: minutes.span(), contribution: contribution.span(), owed: owed.span(), ..held }
}

fn heart_holder(held: Held) -> u8 {
    let first = *held.sites.at(0);
    if first.is_heart && !shares(@held, first).is_empty() {
        first.aspect
    } else {
        0
    }
}

fn share_of(amounts: Span<u128>, share: u32, paid: bool) -> u128 {
    if paid && share < amounts.len() {
        *amounts.at(share)
    } else {
        0
    }
}

fn shares(held: @Held, site: Site) -> Span<DeepShare> {
    let mut shares = array![];
    for index in site.first..site.last {
        let troops = *held.counts.at(index);
        if troops != 0 {
            shares.append(DeepShare { home: *held.guards.at(index).home, troops });
        }
    }
    shares.span()
}

fn charge_altar(game_id: u32, source: u8, amount: u32, boundary: u64, ref payouts: Payouts) {
    let threshold = payouts.altar_threshold;
    let charge = crate::deep::altar_charge(payouts.altars.get(source.into()), amount, threshold);
    let settled = if charge == threshold {
        bridge(game_id).settle_altar(game_id, source, charge, boundary, payouts.race.heights())
    } else {
        charge
    };
    payouts.altars.insert(source.into(), settled);
}

fn write_payouts(game_id: u32, ref payouts: Payouts, held: Held, boundary: u64, context: ExecutionContext) {
    for index in 0..held.guards.len() {
        payouts.race.contribute((*held.guards.at(index)).home, *held.contribution.at(index));
    }
    payouts.race.flush();
    let heights = payouts.race.heights();
    for aspect in 1_u8..5 {
        let charge = payouts.altars.get(aspect.into());
        if charge != crate::state::read().banes.altar_bars.read((game_id, aspect)) {
            bridge(game_id).settle_altar(game_id, aspect, charge, boundary, heights);
        }
    }
    record_altar_minutes(game_id, held);
    grant_resources(game_id, held, boundary, context);
    settle_garrisons(held);
}

fn record_altar_minutes(game_id: u32, held: Held) {
    for index in 0..held.guards.len() {
        let minutes = *held.minutes.at(index);
        if minutes != 0 {
            let home = ResourceKey { game_id, entity_id: (*held.guards.at(index)).home };
            crate::logic::achievements::add(home, crate::achievements::ALTAR_GUARD, minutes);
        }
    }
}

fn grant_resources(game_id: u32, held: Held, boundary: u64, context: ExecutionContext) {
    let mut owed: Felt252Dict<u128> = Default::default();
    let mut grants = array![];
    for site in held.sites {
        if !pays_resources(*site.kind) {
            continue;
        }
        let resource = if crate::deep::is_core(*site.kind) {
            crate::resources::ESSENCE
        } else {
            crate::resources::LABOR
        };
        for index in *site.first..*site.last {
            let amount = *held.owed.at(index);
            if amount == 0 {
                continue;
            }
            let home = (*held.guards.at(index)).home;
            let key: felt252 = home.into() * 256 + resource.into();
            if owed.get(key) == 0 {
                grants.append((home, resource));
            }
            owed.insert(key, owed.get(key) + amount);
        }
    }
    let resources = IResourceOperationsLibraryDispatcher {
        class_hash: crate::logic::release::class_of(game_id, crate::slots::RESOURCES),
    };
    let historical = ExecutionContext { timestamp: boundary - 1, ..context };
    for (home, resource) in grants.span() {
        let home = ResourceKey { game_id, entity_id: *home };
        let amount = owed.get(home.entity_id.into() * 256 + (*resource).into());
        resources.grant_resource(home, *resource, amount, boundary, crate::commands::resource_context(historical));
        crate::logic::achievements::add(home, crate::achievements::MINER, amount);
    }
}

fn settle_garrisons(held: Held) {
    for index in 0..held.guards.len() {
        let guard = *held.guards.at(index);
        let mut row = crate::logic::guards::guard(guard.key);
        let count = *held.counts.at(index);
        if row.troops.count == count {
            continue;
        }
        row.troops.count = count;
        if count == 0 {
            row.troops.stamina.reset();
            row.troops.boosts = Default::default();
            row.oaths = 0;
        }
        crate::logic::guards::GuardState::save(guard.key, row);
        crate::logic::deep_garrisons::record(guard.key, guard.home);
    }
}

fn roll_over(game_id: u32, context: ExecutionContext) -> bool {
    crate::deep::IDeepSitesDispatcherTrait::rollover_deep(
        crate::logic::deep_sites::dispatcher(game_id), game_id, crate::commands::action_context(context),
    )
}

fn bridge(game_id: u32) -> crate::deep::IDeepBanesLibraryDispatcher {
    let state = crate::state::read();
    crate::deep::IDeepBanesLibraryDispatcher {
        class_hash: crate::logic::release::release_class(state.game_releases.read(game_id), crate::slots::BRIDGE),
    }
}

fn save_cursor(game_id: u32, tick: u64) {
    crate::state::write().deep.paid_tick.write(game_id, Some(tick));
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet {
                version: 1, model: 'DeepTick', keys: array![game_id.into()].span(), values: array![tick.into()].span(),
            },
        ),
    );
}
