use snforge_std::{interact_with_state, spy_events};
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use world_test_support::tests::Deployment;
use world_test_support::tests::play_fixture::FIXTURE_START;
use world_test_support::tests::resource_commands::{execute_in_game, grant, size_army};
use crate::commands::Command;
use crate::resources::ResourceKey;
use crate::rules::RESOURCE_PRECISION;
use crate::troops::ExplorerKey;
use super::army_activity::{army, player};
use super::deep_sites::{
    applied, beside, claim, deployed, descend, garrison, garrisoned, holder, poison_under, ring_of, seize, site, slot,
    withdraw,
};

fn finish_height() -> u32 {
    crate::balance::race::RACE_RULES.stage_height * crate::race::STAGE_COUNT.into()
}

fn stop_passive_labor(d: Deployment, home: ResourceKey) {
    interact_with_state(
        d.games,
        || {
            let productions = crate::state::write().resources.productions;
            let key = (home.game_id, home.entity_id, crate::resources::LABOR);
            productions.write(key, crate::resources::Production { production_rate: 0, ..productions.read(key) });
        },
    );
}

fn step(key: ExplorerKey) -> Command {
    Command::Move(crate::commands::Move { explorer_id: key.explorer_id, directions: array![0].span() })
}

#[test]
fn a_late_rejected_move_pays_all_sites_at_the_win_then_stops_before_later_ticks() {
    let (d, game_id) = setup(98);
    let rules = crate::logic::deep_rules::rules();
    let mut guards = array![];
    let mut homes = array![];
    let mut rings = array![];
    let kinds = array![
        crate::rules::DEEP_FOUNDATION, crate::rules::DEEP_ALTAR_TRAVELLER, crate::rules::DEEP_CORE,
        crate::rules::DEEP_MINE,
    ];
    for kind in kinds {
        let member = player(d, 9800 + kind.into());
        let key = deployed(member, game_id, 1, 1500);
        let target = site(d, game_id, kind);
        homes.append(ResourceKey { game_id, entity_id: army(d, key).owner });
        guards.append(seize(member, key, target, 0));
        rings.append(ring_of(d, target));
    }
    let visitor = player(d, 9899);
    let walker = deployed(visitor, game_id, 1, 10);
    let homes = homes.span();
    let (archive, altar, core, mine) = (*homes.at(0), *homes.at(1), *homes.at(2), *homes.at(3));
    stop_passive_labor(d, mine);
    let before = balance(d, mine, crate::resources::LABOR);
    let essence_before = balance(d, core, crate::resources::ESSENCE);
    let context = crate::tests::context(d.games, game_id);
    let interval = context.rules.unbox().tick_config.armies_tick_in_seconds;
    let finish = (FIXTURE_START / interval + 3) * interval;
    interact_with_state(
        d.games,
        || crate::state::write()
            .season
            .aspect_heights
            .write((game_id, 1), finish_height() - 3 * rules.building_pay.center),
    );
    for now in array![finish + interval * 3, finish + interval * 4] {
        let mut events = spy_events();
        assert!(!execute_in_game(visitor, game_id, step(walker), now));
        assert_eq!(world_test_support::tests::play_fixture::rejection(ref events, d.games).reason, "game ended");
        assert_eq!(balance(d, mine, crate::resources::LABOR) - before, 3 * *rings.at(3).pay);
        assert_eq!(balance(d, core, crate::resources::ESSENCE) - essence_before, 3 * *rings.at(2).pay);
        for index in 0..guards.len() {
            assert_eq!(garrisoned(d, *guards.at(index)), 1500 * RESOURCE_PRECISION - 3 * *rings.at(index).poison);
        }
        interact_with_state(
            d.games,
            || {
                assert_eq!(crate::logic::game::game(game_id).end_at, finish);
                assert_eq!(crate::logic::game::game(game_id).scheduled_end_at, context.game.unbox().scheduled_end_at);
                assert_eq!(crate::state::read().deep.paid_tick.read(game_id), Some(finish / interval));
                assert_eq!(
                    crate::logic::race::hyperstructure(crate::race::AspectKey { game_id, aspect: 1 }).height,
                    finish_height(),
                );
                let built = 3 * rules.building_pay.center;
                let stage = crate::glory::stage_glory(
                    crate::logic::glory::rules(), built, crate::logic::race::rules().stage_height,
                );
                assert_eq!(
                    crate::logic::race::member(archive).glory,
                    Into::<u32, u128>::into(built) * RESOURCE_PRECISION + stage,
                );
                assert_eq!(
                    crate::logic::race::member(altar).glory,
                    Into::<u32, u128>::into(3 * rules.building_pay.ring) * RESOURCE_PRECISION,
                );
                assert_eq!(crate::state::read().banes.altar_bars.read((game_id, 1)), 3 * rules.building_pay.ring);
            },
        );
    }
}

#[test]
fn delayed_altar_ticks_pay_the_firing_glory_preserve_the_prepared_world_day_and_issue_for_the_following_day() {
    let (d, game_id) = setup(5);
    let key = deployed(d, game_id, 1, 400);
    let home = ResourceKey { game_id, entity_id: army(d, key).owner };
    seize(d, key, site(d, game_id, crate::rules::DEEP_ALTAR_TRAVELLER), 0);
    let pay = interact_with_state(
        d.games,
        || {
            let rules = crate::logic::deep_rules::rules();
            let pay = rules.building_pay.ring;
            let threshold = rules.altar_threshold;
            crate::state::write().banes.altar_bars.write((game_id, 1), threshold - pay);
            pay
        },
    );
    let glory: u128 = (pay + crate::balance::glory::GLORY_RULES.altar_fire).into() * RESOURCE_PRECISION;
    let tomorrow = world_test_support::tests::registrar::day_start(d, game_id, 1);
    super::banes::given_world_bane(d, game_id, 1, crate::banes::ASH_FALL);
    applied(
        d,
        game_id,
        Command::SetEntityName(crate::names::SetEntityName { entity_id: home.entity_id, name: 'late altar' }),
        tomorrow,
    );
    interact_with_state(
        d.games,
        || {
            assert_eq!(crate::logic::race::member(home).glory, glory);
            assert_eq!(crate::state::read().banes.first_team_day.read(game_id), Some(1));
            assert_eq!(crate::logic::banes::kind(game_id, 1), Some(crate::banes::ASH_FALL));
            assert_eq!(crate::logic::banes::quest_kind(home, 1), crate::quests::CULL);
            assert_eq!(
                crate::logic::banes::read_effects(home, tomorrow, tomorrow + 1).windows,
                array![crate::banes::BaneWindow { kind: crate::banes::ASH_FALL, start: tomorrow, end: tomorrow + 1 }]
                    .span(),
            );
            assert!(crate::logic::deep_banes::bane(crate::deep::TeamBaneKey { game_id, aspect: 2, day: 1 }).is_none());
            let bane = crate::logic::deep_banes::bane(crate::deep::TeamBaneKey { game_id, aspect: 2, day: 2 }).unwrap();
            assert_eq!((bane.source, bane.issued_day), (1, 1));
            assert_eq!(crate::state::read().banes.altar_bars.read((game_id, 1)), 0);
        },
    );
    let next = world_test_support::tests::registrar::day_start(d, game_id, 2);
    applied(
        d,
        game_id,
        Command::SetEntityName(crate::names::SetEntityName { entity_id: home.entity_id, name: 'after altar' }),
        next,
    );
    interact_with_state(
        d.games,
        || {
            assert_eq!(crate::state::read().banes.world_days.read((game_id, 2)), Some(0));
            assert_eq!(crate::logic::banes::kind(game_id, 1), Some(crate::banes::ASH_FALL));
            assert_eq!(crate::logic::race::member(home).glory, glory);
        },
    );
}

fn setup(seed: felt252) -> (Deployment, u32) {
    super::aspects::setup_aspects(seed)
}

fn balance(d: Deployment, home: ResourceKey, resource: u8) -> u128 {
    interact_with_state(d.games, || crate::logic::resources::balance(home, resource))
}

pub fn advance(d: Deployment, key: ExplorerKey, direction: u8, now: u64) {
    applied(
        d,
        key.game_id,
        Command::Move(crate::commands::Move { explorer_id: key.explorer_id, directions: array![direction].span() }),
        now,
    );
}

#[test]
fn a_foundation_pays_four_allies_glory_by_post_loss_slot_troops_and_repeated_commands_do_not_pay_again() {
    let (d, game_id) = setup(95);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let mut guards = array![];
    let mut homes = array![];
    let rules = crate::logic::deep_rules::rules();
    let poison = ring_of(d, target).poison / RESOURCE_PRECISION;
    for index in 0_u8..4 {
        let member = player(d, 9500 + index.into());
        let key = deployed(member, game_id, 1, (Into::<u8, u128>::into(index) + 1) * 200 + poison);
        homes.append(ResourceKey { game_id, entity_id: army(d, key).owner });
        guards.append(seize(member, key, target, index));
    }
    let (homes, guards) = (homes.span(), guards.span());
    let visitor = player(d, 9599);
    let mover = deployed(visitor, game_id, 2, 1000);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 1) * interval;
    advance(visitor, mover, 3, boundary);
    advance(visitor, mover, 0, boundary + 1);
    let pay = interact_with_state(
        d.games,
        || Into::<u32, u128>::into(rules.building_pay.center) * RESOURCE_PRECISION
            + crate::glory::stage_glory(
                crate::logic::glory::rules(), rules.building_pay.center, crate::logic::race::rules().stage_height,
            ),
    );
    for index in 0_u32..4 {
        assert_eq!(
            interact_with_state(d.games, || crate::logic::race::member(*homes.at(index)).glory),
            (Into::<u32, u128>::into(index) + 1) * pay / 10,
        );
        assert_eq!(garrisoned(d, *guards.at(index)), (Into::<u32, u128>::into(index) + 1) * 200 * RESOURCE_PRECISION);
    }
    assert_eq!(
        interact_with_state(d.games, || crate::state::read().deep.paid_tick.read(game_id)), Some(boundary / interval),
    );
}

#[test]
fn a_late_move_pays_every_tick_the_guard_survives_but_not_the_one_that_kills_it() {
    let (d, game_id) = setup(96);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let rules = ring_of(d, target);
    let guard = deployed(d, game_id, 1, 500);
    let home = ResourceKey { game_id, entity_id: army(d, guard).owner };
    let held = seize(d, guard, target, 0);
    stop_passive_labor(d, home);
    let labor_before = balance(d, home, crate::resources::LABOR);
    let visitor = player(d, 9699);
    let mover = deployed(visitor, game_id, 2, 1000);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 3) * interval;
    advance(visitor, mover, 0, boundary);
    assert_eq!((holder(d, held), garrisoned(d, held)), (0, 0));
    assert_eq!(balance(d, home, crate::resources::LABOR) - labor_before, 2 * rules.pay);
    advance(visitor, mover, 3, boundary + interval);
    assert_eq!(balance(d, home, crate::resources::LABOR) - labor_before, 2 * rules.pay);
    assert_eq!(
        interact_with_state(d.games, || crate::state::read().deep.paid_tick.read(game_id)),
        Some(boundary / interval + 1),
    );
}


#[test]
fn a_second_command_in_the_same_tick_does_not_pay_the_garrison_twice() {
    let (d, game_id) = setup(97);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let rules = ring_of(d, target);
    let guard = deployed(d, game_id, 1, 1500);
    let home = ResourceKey { game_id, entity_id: army(d, guard).owner };
    let held = seize(d, guard, target, 0);
    stop_passive_labor(d, home);
    let labor_before = balance(d, home, crate::resources::LABOR);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 1) * interval;
    let touch = Command::SetEntityName(crate::names::SetEntityName { entity_id: home.entity_id, name: 'twice' });
    for now in array![boundary, boundary + 1] {
        applied(d, game_id, touch, now);
        assert_eq!(holder(d, held), home.entity_id);
        assert_eq!(garrisoned(d, held), 1500 * RESOURCE_PRECISION - rules.poison);
        assert_eq!(balance(d, home, crate::resources::LABOR) - labor_before, rules.pay);
        assert_eq!(
            interact_with_state(d.games, || crate::state::read().deep.paid_tick.read(game_id)),
            Some(boundary / interval),
        );
    }
}

#[test]
fn two_allies_garrisoning_a_mine_share_its_labor_by_their_troops() {
    let (d, game_id) = setup(98);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let rules = ring_of(d, target);
    let owner = deployed(d, game_id, 1, 1500);
    let ally_player = player(d, 9801);
    let ally = deployed(ally_player, game_id, 1, 500);
    let homes = array![
        ResourceKey { game_id, entity_id: army(d, owner).owner },
        ResourceKey { game_id, entity_id: army(d, ally).owner },
    ];
    let held = array![seize(d, owner, target, 0), seize(ally_player, ally, target, 1)];
    let mut before = array![];
    for home in homes.span() {
        stop_passive_labor(d, *home);
        before.append(balance(d, *home, crate::resources::LABOR));
    }
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 1) * interval;
    applied(
        d,
        game_id,
        Command::SetEntityName(crate::names::SetEntityName { entity_id: (*homes.at(0)).entity_id, name: 'share' }),
        boundary,
    );
    let mut shares = array![];
    for index in 0..2_u32 {
        shares
            .append(
                crate::deep::DeepShare { home: (*homes.at(index)).entity_id, troops: garrisoned(d, *held.at(index)) },
            );
    }
    let expected = crate::race::split_payment(rules.pay, shares.span());
    for index in 0..2_u32 {
        assert_eq!(balance(d, *homes.at(index), crate::resources::LABOR) - *before.at(index), *expected.at(index));
    }
    assert!(*expected.at(1) > 0 && *expected.at(0) > *expected.at(1), "the larger garrison earns more");
}

pub fn waiting_oath(d: Deployment, key: ExplorerKey, offered: u8) -> crate::oaths::ChooseOath {
    let pick = Into::<u8, u16>::into(offered)
        - 1
        + (Into::<u8, u16>::into(crate::oaths::FOX) - 1) * 16
        + (Into::<u8, u16>::into(crate::oaths::RAGE) - 1) * 256;
    interact_with_state(
        d.games,
        || {
            let progress = crate::logic::progression::require(key);
            crate::logic::progression::write(key, crate::progression::ArmyProgress { oath_pick: pick, ..progress });
        },
    );
    crate::oaths::ChooseOath { explorer_id: key.explorer_id, expected_pick: pick, oath: Some(offered), replace: None }
}

#[test]
fn choosing_and_replacing_vitriol_settles_field_ticks_under_the_previous_oath() {
    let (d, game_id) = setup(103);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let base = ring_of(d, target).poison;
    let loss = crate::oaths::deep_loss_per_tick(crate::oaths::bit(crate::oaths::VITRIOL), base);
    let initial = 1500 * RESOURCE_PRECISION;
    let key = deployed(d, game_id, 1, 1500);
    interact_with_state(
        d.games,
        || {
            let progress = crate::logic::progression::require(key);
            crate::logic::progression::write(key, crate::progression::ArmyProgress { oath_slots: 2, ..progress });
        },
    );
    beside(d, key, target, 0);
    let choice = waiting_oath(d, key, crate::oaths::VITRIOL);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 1) * interval;
    applied(d, game_id, Command::ChooseOath(choice), boundary);
    assert_eq!(army(d, key).troops.count, initial - base);
    advance(d, key, 0, boundary + interval);
    assert_eq!(army(d, key).troops.count, initial - base - loss);
    advance(d, key, 3, boundary + interval);
    assert_eq!(army(d, key).troops.count, initial - base - loss);
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, key, crate::oaths::GIANTS)), boundary + interval);
    assert_eq!(army(d, key).troops.count, initial - base - loss);
    let replacement = waiting_oath(d, key, crate::oaths::POWER);
    applied(
        d,
        game_id,
        Command::ChooseOath(
            crate::oaths::ChooseOath {
                oath: Some(crate::oaths::FOX), replace: Some(crate::oaths::VITRIOL), ..replacement,
            },
        ),
        boundary + 2 * interval,
    );
    assert_eq!(army(d, key).troops.count, initial - base - 2 * loss);
    advance(d, key, 0, boundary + 3 * interval);
    assert_eq!(army(d, key).troops.count, initial - 2 * base - 2 * loss);
}

#[test]
fn a_vitriol_army_garrisons_with_its_oath_and_loses_a_hundred_fewer_troops_per_tick() {
    let (d, game_id) = setup(104);
    let key = deployed(d, game_id, 1, 1000);
    let choice = waiting_oath(d, key, crate::oaths::VITRIOL);
    applied(d, game_id, Command::ChooseOath(choice), FIXTURE_START);
    let home = army(d, key).owner;
    let mine = site(d, game_id, crate::rules::DEEP_MINE);
    let held = seize(d, key, mine, 0);
    let plain = ring_of(d, mine).poison;
    let loss = plain - 100 * RESOURCE_PRECISION;
    assert_eq!(guard_oaths(d, held), crate::oaths::bit(crate::oaths::VITRIOL));
    let before = garrisoned(d, held);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 2) * interval;
    let touch = Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'Vitriol' });
    applied(d, game_id, touch, boundary);
    assert_eq!(garrisoned(d, held), before - 2 * loss);
    applied(d, game_id, touch, boundary);
    assert_eq!(garrisoned(d, held), before - 2 * loss);
    let altar = site(d, game_id, crate::rules::DEEP_ALTAR_TRAVELLER);
    assert_eq!(super::deep_sites::beast(d, altar), ring_of(d, altar).guard);
}

#[test]
fn deep_transfer_seats_a_loadout_only_with_the_whole_army_and_never_copies_it_back() {
    use crate::army_relics::{ArmyRelicEffectKey, RelicKind};

    let (d, game_id) = setup(110);
    let donor = deployed(d, game_id, 1, 400);
    let home = army(d, donor).owner;
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let held = slot(target, 0);
    let vitriol = crate::oaths::bit(crate::oaths::VITRIOL);
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, donor, crate::oaths::VITRIOL)), FIXTURE_START);
    claim(d, donor, target, 0);
    let blade = ArmyRelicEffectKey { game_id, explorer_id: donor.explorer_id, kind: RelicKind::Blade };
    gift_relic(d, donor, RelicKind::Blade, 2, true);
    let antidote = ArmyRelicEffectKey { kind: RelicKind::Antidote, ..blade };
    gift_relic(d, donor, RelicKind::Antidote, 3, true);

    applied(d, game_id, garrison(d, donor, held, RESOURCE_PRECISION), FIXTURE_START);
    let bare = guard_at(d, held);
    assert_eq!(bare.oaths, 0);
    assert_eq!(bare.troops.boosts, Default::default());
    assert_eq!(bare.antidote, Default::default());
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(blade)).is_some());
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(antidote)).is_some());

    applied(d, game_id, withdraw(d, held, donor, RESOURCE_PRECISION), FIXTURE_START);
    let all = army(d, donor).troops.count;
    applied(d, game_id, garrison(d, donor, held, all), FIXTURE_START);
    let seated = guard_at(d, held);
    assert_eq!(seated.oaths, vitriol);
    assert_eq!(seated.troops.boosts.incr_damage_dealt_percent_num, 2000);
    assert_eq!(seated.troops.boosts.incr_damage_dealt_end_at, (FIXTURE_START + 3600).try_into().unwrap());
    assert_eq!(seated.antidote.rank, 3);
    assert_eq!(seated.antidote.expires_at, FIXTURE_START + 5400);
    assert!(interact_with_state(d.games, || crate::logic::troops::explorer(donor)).is_none());
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(blade)).is_none());
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(antidote)).is_none());

    let receiver = other_army(d, game_id, home);
    beside(d, receiver, target, 0);
    applied(d, game_id, withdraw(d, held, receiver, RESOURCE_PRECISION), FIXTURE_START);
    assert_eq!(guard_oaths(d, held), vitriol);
    assert_eq!(guard_at(d, held).troops.boosts, seated.troops.boosts);
    assert_eq!(guard_at(d, held).antidote, seated.antidote);
    applied(d, game_id, withdraw(d, held, receiver, all - RESOURCE_PRECISION), FIXTURE_START);
    assert_eq!(guard_oaths(d, held), 0);
    assert_eq!(guard_at(d, held).troops.boosts, Default::default());
    assert_eq!(guard_at(d, held).antidote, Default::default());
    assert_eq!(interact_with_state(d.games, || crate::logic::progression::require(receiver).oaths), 0);
    let receiver_blade = ArmyRelicEffectKey { explorer_id: receiver.explorer_id, ..blade };
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(receiver_blade)).is_none());
}

#[test]
fn field_transfers_keep_the_receivers_loadout_and_end_only_the_whole_source() {
    use crate::army_relics::{ArmyRelicEffectKey, RelicKind};

    let (d, game_id) = setup(111);
    let source = deployed(d, game_id, 1, 400);
    let target = other_army(d, game_id, army(d, source).owner);
    let site = site(d, game_id, crate::rules::DEEP_MINE);
    beside(d, source, site, 0);
    beside(d, target, site, 1);
    assert!(crate::geometry::adjacent(army(d, source).coord, army(d, target).coord));
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, source, crate::oaths::POWER)), FIXTURE_START);
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, target, crate::oaths::VITRIOL)), FIXTURE_START);
    gift_relic(d, source, RelicKind::Ward, 3, true);
    gift_relic(d, target, RelicKind::Blade, 2, true);
    let ward = ArmyRelicEffectKey { game_id, explorer_id: source.explorer_id, kind: RelicKind::Ward };
    let blade = ArmyRelicEffectKey { game_id, explorer_id: target.explorer_id, kind: RelicKind::Blade };
    let before = army(d, target).troops.count;
    super::deep_sites::transfer(d, game_id, source.explorer_id, target.explorer_id, 1);
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(ward)).is_some());
    assert_eq!(army(d, target).troops.count, before + RESOURCE_PRECISION);
    super::deep_sites::transfer(d, game_id, source.explorer_id, target.explorer_id, 399);
    assert_eq!(army(d, target).troops.count, before + 400 * RESOURCE_PRECISION);
    interact_with_state(
        d.games,
        || {
            assert!(crate::logic::troops::explorer(source).is_none());
            assert!(crate::logic::army_relics::effect(ward).is_none());
            assert!(
                crate::logic::army_relics::effect(ArmyRelicEffectKey { explorer_id: target.explorer_id, ..ward })
                    .is_none(),
            );
            assert_eq!(crate::logic::army_relics::effect(blade).unwrap().rank, 2);
            assert_eq!(crate::logic::progression::require(target).oaths, crate::oaths::bit(crate::oaths::VITRIOL));
        },
    );
}

pub fn gift_relic(d: Deployment, army: ExplorerKey, kind: crate::army_relics::RelicKind, rank: u8, activate: bool) {
    world_test_support::tests::registrar::carry_relic(d, army, kind, rank);
    if activate {
        interact_with_state(d.games, || crate::logic::army_relics::activate(army, kind, rank, FIXTURE_START, 1800));
    }
}

fn guard_at(d: Deployment, held: crate::guards::GuardKey) -> crate::guards::Guard {
    interact_with_state(d.games, || crate::logic::guards::guard(held))
}

pub fn guard_oaths(d: Deployment, held: crate::guards::GuardKey) -> u16 {
    interact_with_state(d.games, || crate::logic::guards::guard(held).oaths)
}

#[test]
fn mixed_garrison_slots_lose_their_own_rates_and_split_pay_by_surviving_troops() {
    let (d, game_id) = setup(107);
    let target = site(d, game_id, crate::rules::DEEP_FOUNDATION);
    let vitriol = deployed(d, game_id, 1, 900);
    let vitriol_home = ResourceKey { game_id, entity_id: army(d, vitriol).owner };
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, vitriol, crate::oaths::VITRIOL)), FIXTURE_START);
    let first = seize(d, vitriol, target, 0);
    let ally = player(d, 10799);
    let plain = deployed(ally, game_id, 1, 1000);
    let plain_home = ResourceKey { game_id, entity_id: army(d, plain).owner };
    let second = seize(ally, plain, target, 1);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 2) * interval;
    let touch = Command::SetEntityName(
        crate::names::SetEntityName { entity_id: vitriol_home.entity_id, name: 'Mixed slots' },
    );
    applied(d, game_id, touch, boundary);
    assert_eq!(garrisoned(d, first), 300 * RESOURCE_PRECISION);
    assert_eq!(garrisoned(d, second), 200 * RESOURCE_PRECISION);
    interact_with_state(
        d.games,
        || {
            let center = crate::logic::deep_rules::rules().building_pay.center;
            let pay = Into::<u32, u128>::into(center) * RESOURCE_PRECISION
                + crate::glory::stage_glory(
                    crate::logic::glory::rules(), center, crate::logic::race::rules().stage_height,
                );
            let reduced = crate::logic::race::member(vitriol_home);
            let ordinary = crate::logic::race::member(plain_home);
            assert_eq!(reduced.glory, pay / 2 + pay * 3 / 5);
            assert_eq!(ordinary.glory, pay / 2 + pay * 2 / 5);
        },
    );
}

#[test]
fn garrison_vitriol_loss_floors_at_zero_below_the_reduction() {
    let vitriol = crate::oaths::bit(crate::oaths::VITRIOL);
    let loss = crate::army_relics::deep_loss_for_army(vitriol, 40 * RESOURCE_PRECISION, 0);
    assert_eq!(loss, 0);
    assert_eq!(crate::deep::troops_after_ticks(100 * RESOURCE_PRECISION, 1, 4, loss), 100 * RESOURCE_PRECISION);
}

#[test]
fn poison_clears_a_slot_oath_and_a_same_tick_refill_uses_the_new_army_oaths() {
    let (d, game_id) = setup(108);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let first = deployed(d, game_id, 1, 100);
    let home = army(d, first).owner;
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, first, crate::oaths::VITRIOL)), FIXTURE_START);
    let held = seize(d, first, target, 0);
    let replacement = other_army(d, game_id, home);
    beside(d, replacement, target, 0);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 1) * interval;
    let touch = Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'Refill' });
    applied(d, game_id, touch, boundary);
    assert_eq!((holder(d, held), garrisoned(d, held), guard_oaths(d, held)), (0, 0, 0));
    applied(d, game_id, garrison(d, replacement, held, 500 * RESOURCE_PRECISION), boundary);
    assert_eq!((holder(d, held), garrisoned(d, held), guard_oaths(d, held)), (home, 500 * RESOURCE_PRECISION, 0));
    applied(d, game_id, touch, boundary + interval);
    assert_eq!(garrisoned(d, held), 300 * RESOURCE_PRECISION);
}

#[test]
fn a_reinforcement_keeps_the_slots_loadout_and_a_whole_donor_loses_its_own() {
    use crate::army_relics::{ArmyRelicEffectKey, RelicKind};

    let (d, game_id) = setup(109);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let first = deployed(d, game_id, 1, 250);
    let home = army(d, first).owner;
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, first, crate::oaths::VITRIOL)), FIXTURE_START);
    let held = seize(d, first, target, 0);
    let reinforcement = other_army(d, game_id, home);
    size_army(d, reinforcement, 500);
    beside(d, reinforcement, target, 0);
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, reinforcement, crate::oaths::POWER)), FIXTURE_START);
    gift_relic(d, reinforcement, RelicKind::Ward, 3, true);
    gift_relic(d, reinforcement, RelicKind::Antidote, 3, false);
    let ward = ArmyRelicEffectKey { game_id, explorer_id: reinforcement.explorer_id, kind: RelicKind::Ward };
    let original = guard_at(d, held);
    applied(d, game_id, garrison(d, reinforcement, held, RESOURCE_PRECISION), FIXTURE_START);
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(ward)).is_some());
    assert_eq!(guard_at(d, held).troops.boosts, original.troops.boosts);
    let remaining = army(d, reinforcement).troops.count;
    applied(d, game_id, garrison(d, reinforcement, held, remaining), FIXTURE_START);
    let reinforced = guard_at(d, held);
    assert_eq!(reinforced.troops.count, 750 * RESOURCE_PRECISION);
    assert_eq!(reinforced.oaths, original.oaths);
    assert_eq!(reinforced.troops.boosts, original.troops.boosts);
    assert_eq!(reinforced.antidote, original.antidote);
    assert!(interact_with_state(d.games, || crate::logic::army_relics::effect(ward)).is_none());
    assert_eq!(interact_with_state(d.games, || crate::logic::army_relics::read(reinforcement)), Default::default());
    assert!(
        !world_test_support::tests::resource_commands::execute_in_game(
            d,
            game_id,
            Command::ApplyRelic(
                crate::relics::ApplyRelic { entity_id: target.entity_id, kind: RelicKind::Antidote, expected_rank: 3 },
            ),
            FIXTURE_START,
        ),
    );
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let boundary = (FIXTURE_START / interval + 1) * interval;
    let touch = Command::SetEntityName(crate::names::SetEntityName { entity_id: home, name: 'Reinforce' });
    applied(d, game_id, touch, boundary);
    assert_eq!(garrisoned(d, held), 650 * RESOURCE_PRECISION);
}

pub fn other_army(d: Deployment, game_id: u32, home: u64) -> ExplorerKey {
    let explorer_id = super::army_activity::slot_army(
        d, crate::troops::RealmSlotKey { game_id, structure_id: home, slot: 1 },
    );
    let key = ExplorerKey { game_id, explorer_id };
    descend(d, key, FIXTURE_START);
    key
}

#[test]
fn antidote_stacks_additively_with_vitriol_until_expiry_then_resumes_oath_drain() {
    let (d, game_id) = setup(106);
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    let base = ring_of(d, target).poison;
    let vitriol = crate::oaths::bit(crate::oaths::VITRIOL);
    let vitriol_loss = crate::oaths::deep_loss_per_tick(vitriol, base);
    let antidote_loss = crate::army_relics::deep_loss_for_army(vitriol, base, 3);
    assert_eq!(antidote_loss, 40 * RESOURCE_PRECISION);
    assert_eq!(crate::army_relics::deep_loss_for_army(vitriol, base, 5), 0);
    let initial = 1500 * RESOURCE_PRECISION;
    let key = deployed(d, game_id, 1, 1500);
    beside(d, key, target, 0);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let start = (FIXTURE_START / interval + 1) * interval;
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, key, crate::oaths::VITRIOL)), start);
    let after_first = army(d, key).troops.count;
    assert_eq!(after_first, initial - base);
    world_test_support::tests::registrar::carry_relic(d, key, crate::army_relics::RelicKind::Antidote, 3);
    interact_with_state(
        d.games,
        || {
            crate::logic::army_relics::activate(
                key, crate::army_relics::RelicKind::Antidote, 3, start, (interval * 2 / 3).try_into().unwrap(),
            );
        },
    );
    advance(d, key, 0, start + 3 * interval);
    assert_eq!(army(d, key).troops.count, after_first - 2 * antidote_loss - vitriol_loss);
}

#[test]
fn an_army_in_the_deep_switches_on_a_rank_five_antidote_and_loses_a_hundred_less_for_75_ticks() {
    use crate::army_relics::RelicKind;

    let (d, game_id) = setup(114);
    let key = deployed(d, game_id, 1, 1500);
    let base = poison_under(d, key);
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let start = (FIXTURE_START / interval + 1) * interval;
    let count = 10000;
    let troops = count * RESOURCE_PRECISION;
    size_army(d, key, count);
    let food = crate::balance::rules::TROOP_STAMINA_CONFIG;
    let step_wheat = core::cmp::max(food.stamina_explore_wheat_cost, food.stamina_travel_wheat_cost);
    grant(
        d,
        ResourceKey { game_id, entity_id: army(d, key).owner },
        crate::resources::WHEAT,
        2 * count * step_wheat.into(),
    );
    world_test_support::tests::registrar::carry_relic(d, key, RelicKind::Antidote, 5);
    applied(
        d,
        game_id,
        Command::ApplyRelic(
            crate::relics::ApplyRelic { entity_id: key.explorer_id, kind: RelicKind::Antidote, expected_rank: 5 },
        ),
        start,
    );
    let entered = troops - base;
    assert_eq!(army(d, key).troops.count, entered);
    let covered = Into::<u32, u64>::into(crate::balance::rules::RELIC_SECONDS_PER_RANK) * 5 / interval;
    assert_eq!(covered, 75);
    let eased = base - 5 * crate::rules::RELIC_ANTIDOTE_TROOPS_PER_RANK.into() * RESOURCE_PRECISION;
    assert_eq!(base - eased, 100 * RESOURCE_PRECISION);
    advance(d, key, 0, start + covered * interval);
    let after_relic = entered - covered.into() * eased;
    assert_eq!(army(d, key).troops.count, after_relic);
    advance(d, key, 3, start + (covered + 1) * interval);
    assert_eq!(army(d, key).troops.count, after_relic - base);
}

#[test]
fn a_same_day_deep_army_killed_by_poison_frees_its_slot_at_zero_for_same_day_redeployment() {
    let (d, game_id) = setup(105);
    let dead_key = deployed(d, game_id, 1, 10);
    let home = army(d, dead_key).owner;
    let slot_zero = crate::troops::RealmSlotKey { game_id, structure_id: home, slot: 0 };
    let slot_one = crate::troops::RealmSlotKey { game_id, structure_id: home, slot: 1 };
    let survivor_id = super::army_activity::slot_army(d, slot_one);
    let survivor_key = ExplorerKey { game_id, explorer_id: survivor_id };
    super::deep_sites::descend(d, survivor_key, FIXTURE_START);
    assert!(
        execute_in_game(
            d,
            game_id,
            world_test_support::tests::building_commands::create(
                ResourceKey { game_id, entity_id: home }, crate::research::BARRACKS,
            ),
            FIXTURE_START,
        ),
    );
    let interval = crate::tests::context(d.games, game_id).rules.unbox().tick_config.armies_tick_in_seconds;
    let after_poison = (FIXTURE_START / interval + 2) * interval;
    let expected_stamina = interact_with_state(
        d.games,
        || {
            let slot = crate::logic::slot_rows::read(slot_zero).unwrap();
            assert_eq!(slot.explorer_id, dead_key.explorer_id);
            slot.stamina
        },
    );
    let mut events = spy_events();
    assert!(!execute_in_game(d, game_id, super::army_activity::muster(home, 1, 2, 1), after_poison));
    assert_eq!(world_test_support::tests::play_fixture::rejection(ref events, d.games).reason, "army slot occupied");
    applied(d, game_id, super::army_activity::muster(home, 0, 2, 1), after_poison);
    interact_with_state(
        d.games,
        || {
            assert!(crate::logic::troops::explorer(dead_key).is_none());
            assert!(crate::state::read().deep.army_ticks.read((game_id, dead_key.explorer_id)).is_none());
            let reused = crate::logic::slot_rows::read(slot_zero).unwrap();
            assert!(reused.explorer_id != 0 && reused.explorer_id != dead_key.explorer_id);
            assert_eq!(reused.stamina.amount, 0);
            assert_eq!(reused.stamina.settled_at, expected_stamina.settled_at);
            assert_eq!(reused.stamina.remainder, 0);
            let survivor_slot = crate::logic::slot_rows::read(slot_one).unwrap();
            assert_eq!(survivor_slot.explorer_id, survivor_id);
            assert!(crate::logic::troops::explorer(survivor_key).is_some());
        },
    );
}

#[test]
fn a_held_bare_deep_slot_never_inherits_a_whole_reinforcing_armys_loadout() {
    use crate::army_relics::{ArmyRelicEffectKey, RelicKind};

    let (d, game_id) = setup(114);
    let plain = deployed(d, game_id, 1, 400);
    let home = army(d, plain).owner;
    let target = site(d, game_id, crate::rules::DEEP_MINE);
    claim(d, plain, target, 0);
    let held = slot(target, 0);
    applied(d, game_id, garrison(d, plain, held, RESOURCE_PRECISION), FIXTURE_START);
    assert_eq!(garrisoned(d, held), RESOURCE_PRECISION);

    let donor = other_army(d, game_id, home);
    beside(d, donor, target, 1);
    applied(d, game_id, Command::ChooseOath(waiting_oath(d, donor, crate::oaths::VITRIOL)), FIXTURE_START);
    gift_relic(d, donor, RelicKind::Blade, 4, true);
    gift_relic(d, donor, RelicKind::Antidote, 3, true);
    let amount = army(d, donor).troops.count;
    applied(d, game_id, garrison(d, donor, held, amount), FIXTURE_START);

    let reinforced = guard_at(d, held);
    assert_eq!(reinforced.troops.count, amount + RESOURCE_PRECISION);
    assert_eq!(reinforced.oaths, 0);
    assert_eq!(reinforced.troops.boosts, Default::default());
    assert_eq!(reinforced.antidote, Default::default());
    interact_with_state(
        d.games,
        || {
            assert!(crate::logic::troops::explorer(donor).is_none());
            assert!(crate::logic::progression::read(donor).is_none());
            for kind in array![RelicKind::Blade, RelicKind::Antidote] {
                let key = ArmyRelicEffectKey { game_id, explorer_id: donor.explorer_id, kind };
                assert!(crate::logic::army_relics::effect(key).is_none());
            }
        },
    );
}
