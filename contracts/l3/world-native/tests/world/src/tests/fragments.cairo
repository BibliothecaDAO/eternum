use snforge_std::EventSpyTrait;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::army_relics::RelicKind;
use crate::fragments::{
    BuyItem, FragmentCredit, ITEM_PRICE_FILL_RELICS, ITEM_PRICE_OATH_REROLL, ITEM_PRICE_STAMINA_REFILL, PackCredit,
    SEAL_FRAGMENTS, SealCredit, ShopItemKind, ShopPackId, SpendGlory, UseItem, item_kind_id, offer, pack_id_index,
    quest_boost_seconds,
};
use crate::stamina::StaminaSourceTrait;
use crate::troops::{ExplorerRecordTrait, StaminaSource};
use super::entry::IHomeGrantsSafeDispatcherTrait;
use super::play_fixture::FIXTURE_START;

#[feature("safe_dispatcher")]
fn credit(d: super::Deployment, game_id: u32, credit: FragmentCredit) -> bool {
    snforge_std::start_cheat_caller_address(d.games, super::authority());
    let credited = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .credit_fragments(game_id, credit)
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    credited
}

#[feature("safe_dispatcher")]
fn credit_pack(d: super::Deployment, game_id: u32, credit: PackCredit) -> bool {
    snforge_std::start_cheat_caller_address(d.games, super::authority());
    let credited = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .credit_pack(game_id, credit)
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    credited
}

#[feature("safe_dispatcher")]
fn credit_seal(d: super::Deployment, game_id: u32, credit: SealCredit) -> bool {
    snforge_std::start_cheat_caller_address(d.games, super::authority());
    let credited = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .credit_seal(game_id, credit)
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    credited
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_ledger_operator_credits_a_direct_seal_once_per_receipt_and_refuses_an_already_held_seal() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    let receipt = SealCredit { id: 'seal-1', account: d.actor };
    snforge_std::start_cheat_caller_address(d.games, d.actor);
    assert!(
        super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }.credit_seal(game_id, receipt).is_err(),
    );
    snforge_std::stop_cheat_caller_address(d.games);
    assert!(credit_seal(d, game_id, receipt));
    assert!(credit_seal(d, game_id, receipt));
    assert!(!credit_seal(d, game_id, SealCredit { id: 'seal-1', account: super::authority() }));
    assert!(!credit_seal(d, game_id, SealCredit { id: 'seal-2', account: d.actor }));
}

fn deep_paid_to(d: super::Deployment, game_id: u32, tick: u64) {
    snforge_std::interact_with_state(d.games, || crate::state::write().deep.paid_tick.write(game_id, Some(tick)));
}

#[test]
fn credits_land_while_the_deep_is_behind_the_clock_and_leave_its_cursor_where_it_was() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    let interval = snforge_std::interact_with_state(
        d.games, || crate::clock::armies_tick_seconds(crate::logic::game::game(game_id)),
    );
    let now = (FIXTURE_START / interval + 3) * interval;
    let behind = now / interval - 2;
    snforge_std::start_cheat_block_timestamp(d.games, now);
    deep_paid_to(d, game_id, behind);
    assert!(credit(d, game_id, friend(d, 'behind', 100)));
    assert!(
        credit_pack(
            d, game_id, PackCredit { id: 'behind', account: d.actor, pack_id: pack_id_index(ShopPackId::Refills10) },
        ),
    );
    assert!(credit_seal(d, game_id, SealCredit { id: 'behind', account: d.actor }));
    assert_eq!(balance(d, game_id), 100);
    assert_eq!(
        held_items(d, game_id, ShopItemKind::StaminaRefill), packed(ShopPackId::Refills10, ShopItemKind::StaminaRefill),
    );
    snforge_std::interact_with_state(
        d.games,
        || {
            assert!(crate::state::read().entry.seals.read((game_id, d.actor)).is_some());
            assert_eq!(crate::state::read().deep.paid_tick.read(game_id), Some(behind));
        },
    );
}

fn friend(d: super::Deployment, id: felt252, amount: u128) -> FragmentCredit {
    FragmentCredit { id, account: d.actor, amount }
}

fn earn(d: super::Deployment, game_id: u32, amount: u128) {
    snforge_std::interact_with_state(d.games, || crate::logic::fragments::add(game_id, d.actor, amount));
}

fn balance(d: super::Deployment, game_id: u32) -> u128 {
    snforge_std::interact_with_state(d.games, || crate::logic::fragments::balance(game_id, d.actor))
}

fn held_items(d: super::Deployment, game_id: u32, kind: ShopItemKind) -> u16 {
    snforge_std::interact_with_state(d.games, || crate::logic::fragments::item_count(game_id, d.actor, kind))
}

fn packed(pack: ShopPackId, kind: ShopItemKind) -> u16 {
    (*offer(pack).item_counts.span().at(item_kind_id(kind).into())).into()
}

fn pack_credit(d: super::Deployment, id: felt252, pack: ShopPackId) -> PackCredit {
    PackCredit { id, account: d.actor, pack_id: pack_id_index(pack) }
}

#[feature("safe_dispatcher")]
fn credit_boon_pack(d: super::Deployment, game_id: u32, credit: PackCredit, day: u64) -> bool {
    snforge_std::start_cheat_caller_address(d.games, super::authority());
    let credited = super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
        .credit_boon_pack(game_id, credit, day)
        .is_ok();
    snforge_std::stop_cheat_caller_address(d.games);
    credited
}

fn shop_game() -> (super::Deployment, u32) {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 10);
    (d, game_id)
}

fn later_game(d: super::Deployment) -> u32 {
    super::play_fixture::create_game(d.games, super::play_fixture::fixture_params('later'))
}

fn wears_the_gift(d: super::Deployment) -> bool {
    snforge_std::interact_with_state(d.games, || crate::logic::skins::holds(d.actor, crate::names::GIFT_ARCHER_SKIN))
}

fn assert_holds(d: super::Deployment, game_id: u32, pack: ShopPackId, times: u16) {
    assert_eq!(balance(d, game_id), offer(pack).fragments.into() * times.into());
    for kind in array![
        ShopItemKind::StaminaRefill, ShopItemKind::OathReroll, ShopItemKind::FillRelics, ShopItemKind::Sword,
        ShopItemKind::Shield,
    ] {
        assert_eq!(held_items(d, game_id, kind), packed(pack, kind) * times);
    }
}

fn set_stamina(d: super::Deployment, key: crate::troops::ExplorerKey, deficit: u64) -> u64 {
    set_stamina_at(d, key, deficit, FIXTURE_START + 10)
}

fn set_stamina_at(d: super::Deployment, key: crate::troops::ExplorerKey, deficit: u64, at: u64) -> u64 {
    snforge_std::interact_with_state(
        d.games,
        || {
            let original = crate::logic::troops::explorer(key).unwrap();
            let mut army = crate::logic::army_slot_storage::resolve(key, original, None);
            let rules = crate::commands::load_context(key.game_id, 0, at).rules.unbox();
            let maximum = crate::logic::progression::stamina_max(
                key, army.troops.category, army.troops.tier, rules.troop_stamina_config,
            );
            let mut bar = army.troops.stamina.inline();
            bar.amount = maximum - deficit;
            bar.settled_at = at.try_into().unwrap();
            bar.remainder = 0;
            army.troops.stamina = StaminaSource::Inline(bar);
            crate::logic::army_slot_storage::persist(key, original.into_record(), army.troops);
            maximum
        },
    )
}

fn stamina(d: super::Deployment, key: crate::troops::ExplorerKey) -> u64 {
    snforge_std::interact_with_state(
        d.games,
        || {
            crate::logic::army_slot_storage::resolve(key, crate::logic::troops::explorer(key).unwrap(), None)
                .troops
                .stamina
                .inline()
                .amount
        },
    )
}

fn action(game_id: u32) -> crate::commands::ActionContext {
    crate::commands::action_context(crate::commands::load_context(game_id, 987654321, FIXTURE_START + 10))
}

fn buy_seal(d: super::Deployment, game_id: u32) {
    snforge_std::interact_with_state(d.games, || crate::logic::fragments::buy_seal(game_id, d.actor, action(game_id)));
}

fn buy_gift_seal(d: super::Deployment, game_id: u32) {
    snforge_std::interact_with_state(
        d.games, || crate::logic::fragments::buy_gift_seal(game_id, d.actor, action(game_id)),
    );
}

const GLORY: u128 = crate::rules::RESOURCE_PRECISION;

fn glory_home(won: u128) -> (super::Deployment, u32, crate::resources::ResourceKey) {
    let d = super::registrar::setup();
    let (game_id, home, _) = super::registrar::expedition_home(d);
    snforge_std::interact_with_state(
        d.games, || crate::state::write().season.race_members.write((game_id, home.entity_id), (won, 0)),
    );
    (d, game_id, home)
}

fn spend_glory(
    d: super::Deployment, home: crate::resources::ResourceKey, actor: starknet::ContractAddress, amount: u128,
) {
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::fragments::spend_glory(
            home.game_id, actor, SpendGlory { home: home.entity_id, amount }, action(home.game_id),
        ),
    );
}

fn glory(d: super::Deployment, home: crate::resources::ResourceKey) -> (u128, u128) {
    snforge_std::interact_with_state(
        d.games, || (crate::logic::race::member(home).glory, crate::logic::race::glory_spent(home).spent),
    )
}

#[test]
fn glory_turns_into_as_many_fragments_and_leaves_the_glory_won_on_the_board() {
    let (d, game_id, home) = glory_home(250 * GLORY + 5);
    spend_glory(d, home, d.actor, 100);
    assert_eq!(balance(d, game_id), 100);
    assert_eq!(glory(d, home), (250 * GLORY + 5, 100 * GLORY));
    spend_glory(d, home, d.actor, 150);
    assert_eq!(balance(d, game_id), 250);
    assert_eq!(glory(d, home), (250 * GLORY + 5, 250 * GLORY));
}

#[test]
#[should_panic(expected: "not enough glory")]
fn glory_past_what_the_home_holds_is_refused() {
    let (d, _, home) = glory_home(100 * GLORY - 1);
    spend_glory(d, home, d.actor, 100);
}

#[test]
#[should_panic(expected: "glory is spent by its home's owner")]
fn only_the_home_owner_spends_its_glory() {
    let (d, _, home) = glory_home(100 * GLORY);
    spend_glory(d, home, super::authority(), 1);
}

#[test]
#[should_panic(expected: "invalid glory amount")]
fn spending_no_glory_is_refused() {
    let (d, _, home) = glory_home(100 * GLORY);
    spend_glory(d, home, d.actor, 0);
}

fn buy_item(d: super::Deployment, game_id: u32, item_kind: ShopItemKind, quantity: u8) {
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::fragments::buy_item(game_id, d.actor, BuyItem { item_kind, quantity }, action(game_id)),
    );
}

fn use_item(d: super::Deployment, key: crate::troops::ExplorerKey, item_kind: ShopItemKind) {
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::fragments::use_item(
            key.game_id, d.actor, UseItem { item_kind, explorer_id: key.explorer_id }, action(key.game_id),
        ),
    );
}

fn reroll_offer() -> u16 {
    Into::<u8, u16>::into(crate::oaths::POWER - 1)
        + Into::<u8, u16>::into(crate::oaths::FOX - 1) * 16
        + Into::<u8, u16>::into(crate::oaths::SKILL - 1) * 256
}

fn open_pick(d: super::Deployment, key: crate::troops::ExplorerKey, pick: u16) {
    snforge_std::interact_with_state(
        d.games,
        || {
            let mut progress = crate::logic::progression::require(key);
            progress.oath_pick = pick;
            crate::logic::progression::write(key, progress);
        },
    );
}

#[test]
fn season_one_s_release_enables_every_fragment_spend_and_disabled_mask_refuses_them() {
    for command in array![
        crate::commands::Command::BuySeal(()), crate::commands::Command::BuyGiftSeal(()),
        crate::commands::Command::BuyItem(BuyItem { item_kind: ShopItemKind::StaminaRefill, quantity: 1 }),
        crate::commands::Command::UseItem(UseItem { item_kind: ShopItemKind::StaminaRefill, explorer_id: 1 }),
        crate::commands::Command::RerollOath(crate::oaths::RerollOath { explorer_id: 1, expected_pick: 1, index: 0 }),
    ] {
        let mut data = array![];
        command.serialize(ref data);
        let (index, _, _) = crate::commands::validated_command(data.span()).expect('valid command');
        assert!(crate::rules::command_enabled(crate::balance::rules::SWITCHES.command_mask, index.into()));
        assert!(!crate::rules::command_enabled(0, index.into()));
    }
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_ledger_operator_credits_a_friend_s_fragments_once_for_each_credit_id() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    snforge_std::start_cheat_caller_address(d.games, d.actor);
    assert!(
        super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
            .credit_fragments(game_id, friend(d, 'friend-1', 100))
            .is_err(),
    );
    snforge_std::stop_cheat_caller_address(d.games);
    assert!(credit(d, game_id, friend(d, 'friend-1', 100)));
    assert!(credit(d, game_id, friend(d, 'friend-1', 100)));
    assert!(!credit(d, game_id, friend(d, 'friend-1', 1000)));
    assert!(!credit(d, game_id, friend(d, 'friend-2', 0)));
    assert!(credit(d, game_id, friend(d, 'friends-10', 1000)));
    assert_eq!(balance(d, game_id), 1100);
}

fn refusal(d: super::Deployment, game_id: u32, command: crate::commands::Command, at: u64) -> ByteArray {
    let mut events = snforge_std::spy_events();
    assert!(!super::resource_commands::execute_in_game(d, game_id, command, at));
    super::play_fixture::rejection(ref events, d.games).reason
}

#[test]
fn seals_sell_from_the_game_s_creation_until_its_end_while_items_wait_for_the_start() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    let game = snforge_std::interact_with_state(d.games, || crate::logic::game::game(game_id));
    earn(d, game_id, SEAL_FRAGMENTS.into() * 3 + ITEM_PRICE_STAMINA_REFILL.into());
    let before = game.start_main_at - 60;
    let refill = crate::commands::Command::BuyItem(BuyItem { item_kind: ShopItemKind::StaminaRefill, quantity: 1 });
    assert_eq!(refusal(d, game_id, refill, before), "game not started");
    assert!(super::resource_commands::execute_in_game(d, game_id, crate::commands::Command::BuySeal(()), before));
    assert!(super::resource_commands::execute_in_game(d, game_id, crate::commands::Command::BuyGiftSeal(()), before));
    assert!(
        super::resource_commands::execute_in_game(
            d, game_id, crate::commands::Command::BuyGiftSeal(()), game.start_main_at + 10,
        ),
    );
    for command in array![crate::commands::Command::BuySeal(()), crate::commands::Command::BuyGiftSeal(())] {
        assert_eq!(refusal(d, game_id, command, game.end_at), "game ended");
    }
    assert_eq!(balance(d, game_id), ITEM_PRICE_STAMINA_REFILL.into());
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::state::read().entry.gift_seal_count.read(game_id)), 2,
    );
}

#[test]
fn a_seal_costs_one_thousand_fragments() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 1001);
    buy_seal(d, game_id);
    assert_eq!(balance(d, game_id), 1);
    assert!(
        snforge_std::interact_with_state(
            d.games, || crate::state::read().entry.seals.read((game_id, d.actor)).is_some(),
        ),
    );
}

#[test]
#[should_panic(expected: "not enough fragments")]
fn a_seal_is_refused_below_one_thousand_fragments() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 999);
    buy_seal(d, game_id);
}

#[test]
#[should_panic(expected: "seal already held")]
fn a_seal_is_bought_once() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 2000);
    buy_seal(d, game_id);
    buy_seal(d, game_id);
}

#[test]
fn buying_items_charges_single_config_prices_and_accumulates_inventory() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    let total: u128 = ITEM_PRICE_STAMINA_REFILL.into() * 2
        + ITEM_PRICE_OATH_REROLL.into() * 3
        + ITEM_PRICE_FILL_RELICS.into();
    earn(d, game_id, total + 10);
    buy_item(d, game_id, ShopItemKind::StaminaRefill, 2);
    buy_item(d, game_id, ShopItemKind::OathReroll, 3);
    buy_item(d, game_id, ShopItemKind::FillRelics, 1);
    assert_eq!(balance(d, game_id), 10);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 2);
    assert_eq!(held_items(d, game_id, ShopItemKind::OathReroll), 3);
    assert_eq!(held_items(d, game_id, ShopItemKind::FillRelics), 1);
}

#[test]
fn only_swords_and_shields_are_season_items() {
    assert!(!crate::fragments::is_season_item(ShopItemKind::StaminaRefill));
    assert!(!crate::fragments::is_season_item(ShopItemKind::OathReroll));
    assert!(!crate::fragments::is_season_item(ShopItemKind::FillRelics));
    assert!(crate::fragments::is_season_item(ShopItemKind::Sword));
    assert!(crate::fragments::is_season_item(ShopItemKind::Shield));
}

#[test]
fn swords_and_shields_sell_in_the_season_game_only() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 1000);
    snforge_std::interact_with_state(
        d.games,
        || starknet::storage::StoragePointerWriteAccess::write(crate::state::write().entry.current_season, game_id),
    );
    buy_item(d, game_id, ShopItemKind::Sword, 1);
    buy_item(d, game_id, ShopItemKind::Shield, 2);
    assert_eq!(held_items(d, game_id, ShopItemKind::Sword), 1);
    assert_eq!(held_items(d, game_id, ShopItemKind::Shield), 2);
}

#[test]
#[should_panic(expected: "swords and shields are sold in the season's shop")]
fn a_sword_is_refused_outside_the_season_game() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 1000);
    buy_item(d, game_id, ShopItemKind::Sword, 1);
}

#[test]
#[should_panic(expected: "invalid item quantity")]
fn buying_zero_items_is_refused() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 500);
    buy_item(d, game_id, ShopItemKind::StaminaRefill, 0);
}

#[test]
#[should_panic(expected: "not enough fragments")]
fn buying_items_without_enough_fragments_is_refused() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_STAMINA_REFILL.into() - 1);
    buy_item(d, game_id, ShopItemKind::StaminaRefill, 1);
}

#[test]
fn packs_grant_expected_bundles_and_welcome_grants_fragments_and_five_day_boost_once() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 10);
    let mut spy = snforge_std::spy_events();
    assert!(
        credit_pack(
            d, game_id, PackCredit { id: 'p-welcome', account: d.actor, pack_id: pack_id_index(ShopPackId::Welcome) },
        ),
    );
    let mut fragment_rows = array![];
    for (_, event) in spy.get_events().events {
        if *event.keys.at(event.keys.len() - 1) == 'Fragments' {
            fragment_rows.append(event.data.span());
        }
    }
    assert_eq!(
        fragment_rows.span(),
        array![array![2, game_id.into(), d.actor.into(), 1, offer(ShopPackId::Welcome).fragments.into()].span()].span(),
    );
    assert!(
        snforge_std::interact_with_state(
            d.games, || crate::logic::fragments::is_pack_claimed(game_id, d.actor, ShopPackId::Welcome),
        ),
    );
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::fragments::quest_boost_expires_at(game_id, d.actor)),
        FIXTURE_START + 10 + quest_boost_seconds(ShopPackId::Welcome),
    );
    assert!(
        credit_pack(
            d,
            game_id,
            PackCredit { id: 'p-expedition', account: d.actor, pack_id: pack_id_index(ShopPackId::Expedition) },
        ),
    );
    assert!(
        credit_pack(
            d,
            game_id,
            PackCredit { id: 'p-refills10', account: d.actor, pack_id: pack_id_index(ShopPackId::Refills10) },
        ),
    );
    assert!(
        credit_pack(
            d,
            game_id,
            PackCredit { id: 'p-rerolls10', account: d.actor, pack_id: pack_id_index(ShopPackId::Rerolls10) },
        ),
    );
    assert!(
        credit_pack(
            d,
            game_id,
            PackCredit { id: 'p-fill10', account: d.actor, pack_id: pack_id_index(ShopPackId::FillRelics10) },
        ),
    );
    assert_eq!(balance(d, game_id), offer(ShopPackId::Welcome).fragments.into());
    assert_eq!(
        held_items(d, game_id, ShopItemKind::StaminaRefill),
        packed(ShopPackId::Welcome, ShopItemKind::StaminaRefill)
            + packed(ShopPackId::Expedition, ShopItemKind::StaminaRefill)
            + packed(ShopPackId::Refills10, ShopItemKind::StaminaRefill),
    );
    assert_eq!(
        held_items(d, game_id, ShopItemKind::OathReroll),
        packed(ShopPackId::Welcome, ShopItemKind::OathReroll)
            + packed(ShopPackId::Expedition, ShopItemKind::OathReroll)
            + packed(ShopPackId::Rerolls10, ShopItemKind::OathReroll),
    );
    assert_eq!(
        held_items(d, game_id, ShopItemKind::FillRelics),
        packed(ShopPackId::Expedition, ShopItemKind::FillRelics)
            + packed(ShopPackId::FillRelics10, ShopItemKind::FillRelics),
    );
}

#[test]
fn the_welcome_pack_bought_first_brings_the_gift_beside_it() {
    let (d, game_id) = shop_game();
    assert!(credit_pack(d, game_id, pack_credit(d, 'paid', ShopPackId::Welcome)));
    assert!(!wears_the_gift(d));
    assert!(credit_pack(d, game_id, pack_credit(d, 'gift', ShopPackId::FirstPurchaseGift)));
    assert_eq!(balance(d, game_id), 700);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 1);
    assert_eq!(held_items(d, game_id, ShopItemKind::OathReroll), 1);
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::fragments::quest_boost_expires_at(game_id, d.actor)),
        FIXTURE_START + 10 + 5 * 86400,
    );
    assert!(wears_the_gift(d));
}

#[test]
fn a_first_payment_of_one_dollar_brings_the_gift_once_however_often_it_is_sent() {
    let (d, game_id) = shop_game();
    let gift = pack_credit(d, 'one-dollar-gift', ShopPackId::FirstPurchaseGift);
    let dollar: u128 = 100;
    let paid: u128 = dollar + offer(ShopPackId::FirstPurchaseGift).fragments.into();
    for _ in 0..2_u8 {
        assert!(credit(d, game_id, friend(d, 'one-dollar', dollar)));
        assert!(credit_pack(d, game_id, gift));
        assert_eq!(balance(d, game_id), paid);
    }
    assert!(wears_the_gift(d));
    assert!(credit(d, game_id, friend(d, 'second-dollar', dollar)));
    assert!(!credit_pack(d, game_id, pack_credit(d, 'second-gift', ShopPackId::FirstPurchaseGift)));
    assert_eq!(balance(d, game_id), paid + dollar);
}

#[test]
fn a_later_game_refuses_the_gift_an_account_already_had_and_sells_it_the_welcome_pack_again() {
    let (d, game_id) = shop_game();
    assert!(credit_pack(d, game_id, pack_credit(d, 'gift', ShopPackId::FirstPurchaseGift)));
    assert!(credit_pack(d, game_id, pack_credit(d, 'welcome', ShopPackId::Welcome)));
    let later = later_game(d);
    assert!(!credit_pack(d, later, pack_credit(d, 'gift', ShopPackId::FirstPurchaseGift)));
    assert!(!credit_pack(d, later, pack_credit(d, 'gift-2', ShopPackId::FirstPurchaseGift)));
    assert_eq!(balance(d, later), 0);
    assert!(credit_pack(d, later, pack_credit(d, 'welcome-2', ShopPackId::Welcome)));
    assert_holds(d, later, ShopPackId::Welcome, 1);
}

#[test]
fn a_season_offer_sells_once_a_game_and_gives_its_row() {
    for pack in array![ShopPackId::City, ShopPackId::Kingdom, ShopPackId::Empire, ShopPackId::Boss] {
        let (d, game_id) = shop_game();
        assert!(credit_pack(d, game_id, pack_credit(d, 'first', pack)));
        assert!(credit_pack(d, game_id, pack_credit(d, 'first', pack)));
        assert!(!credit_pack(d, game_id, pack_credit(d, 'second', pack)));
        assert_holds(d, game_id, pack, 1);
        let later = later_game(d);
        assert!(credit_pack(d, later, pack_credit(d, 'later', pack)));
        assert_holds(d, later, pack, 1);
    }
}

#[test]
#[feature("safe_dispatcher")]
fn each_boon_day_sells_one_boon_pack() {
    let (d, game_id) = shop_game();
    let first = pack_credit(d, 'boon-1', ShopPackId::Boon);
    let second = pack_credit(d, 'boon-2', ShopPackId::Boon);
    snforge_std::start_cheat_caller_address(d.games, d.actor);
    assert!(
        super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }
            .credit_boon_pack(game_id, first, 4)
            .is_err(),
    );
    snforge_std::stop_cheat_caller_address(d.games);
    assert!(credit_boon_pack(d, game_id, first, 4));
    assert!(credit_boon_pack(d, game_id, first, 4));
    assert!(!credit_boon_pack(d, game_id, second, 4));
    assert_holds(d, game_id, ShopPackId::Boon, 1);
    assert!(!credit_boon_pack(d, game_id, first, 5));
    assert!(credit_boon_pack(d, game_id, second, 5));
    assert!(!credit_boon_pack(d, game_id, first, 5));
    assert_holds(d, game_id, ShopPackId::Boon, 2);
}

#[test]
fn only_a_boon_pack_names_a_day() {
    let (d, game_id) = shop_game();
    assert!(!credit_pack(d, game_id, pack_credit(d, 'dayless', ShopPackId::Boon)));
    assert!(!credit_boon_pack(d, game_id, pack_credit(d, 'dated', ShopPackId::Welcome), 4));
    assert_eq!(balance(d, game_id), 0);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 0);
}

#[test]
fn a_swords_and_shields_pack_bought_in_any_game_fills_the_season_game_s_shop() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 10);
    let pack = PackCredit { id: 'gear', account: d.actor, pack_id: pack_id_index(ShopPackId::SwordsShields5) };
    assert!(!credit_pack(d, game_id, pack));
    let season = game_id + 1;
    snforge_std::interact_with_state(
        d.games,
        || starknet::storage::StoragePointerWriteAccess::write(crate::state::write().entry.current_season, season),
    );
    assert!(credit_pack(d, game_id, pack));
    assert_eq!(held_items(d, season, ShopItemKind::Sword), packed(ShopPackId::SwordsShields5, ShopItemKind::Sword));
    assert_eq!(held_items(d, season, ShopItemKind::Shield), packed(ShopPackId::SwordsShields5, ShopItemKind::Shield));
    assert_eq!(held_items(d, game_id, ShopItemKind::Sword), 0);
}

#[test]
fn a_pack_number_the_release_does_not_know_is_refused_and_credits_nothing() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 10);
    assert!(!credit_pack(d, game_id, PackCredit { id: 'unknown', account: d.actor, pack_id: 255 }));
    assert!(
        credit_pack(
            d, game_id, PackCredit { id: 'unknown', account: d.actor, pack_id: pack_id_index(ShopPackId::Refills10) },
        ),
    );
    assert_eq!(
        held_items(d, game_id, ShopItemKind::StaminaRefill), packed(ShopPackId::Refills10, ShopItemKind::StaminaRefill),
    );
}

#[test]
fn a_welcome_pack_bought_before_the_main_phase_boosts_five_days_from_its_start() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    let start = snforge_std::interact_with_state(d.games, || crate::logic::game::game(game_id).start_main_at);
    snforge_std::start_cheat_block_timestamp(d.games, start - 100);
    assert!(
        credit_pack(
            d, game_id, PackCredit { id: 'early', account: d.actor, pack_id: pack_id_index(ShopPackId::Welcome) },
        ),
    );
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::fragments::quest_boost_expires_at(game_id, d.actor)),
        start + quest_boost_seconds(ShopPackId::Welcome),
    );
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_ledger_operator_credits_packs_idempotently_and_enforces_welcome_once_only() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    super::entry::set_operator(d, super::authority());
    let welcome = PackCredit { id: 'pack-1', account: d.actor, pack_id: pack_id_index(ShopPackId::Welcome) };
    snforge_std::start_cheat_caller_address(d.games, d.actor);
    assert!(
        super::entry::IHomeGrantsSafeDispatcher { contract_address: d.games }.credit_pack(game_id, welcome).is_err(),
    );
    snforge_std::stop_cheat_caller_address(d.games);
    snforge_std::start_cheat_block_timestamp(d.games, FIXTURE_START + 50);
    assert!(credit_pack(d, game_id, welcome));
    assert!(credit_pack(d, game_id, welcome));
    assert!(
        !credit_pack(
            d, game_id, PackCredit { id: 'pack-1', account: d.actor, pack_id: pack_id_index(ShopPackId::Expedition) },
        ),
    );
    assert!(
        !credit_pack(
            d, game_id, PackCredit { id: 'pack-2', account: d.actor, pack_id: pack_id_index(ShopPackId::Welcome) },
        ),
    );
    assert!(
        credit_pack(
            d, game_id, PackCredit { id: 'pack-3', account: d.actor, pack_id: pack_id_index(ShopPackId::FillRelics10) },
        ),
    );
    assert_eq!(balance(d, game_id), offer(ShopPackId::Welcome).fragments.into());
    assert_eq!(
        held_items(d, game_id, ShopItemKind::StaminaRefill), packed(ShopPackId::Welcome, ShopItemKind::StaminaRefill),
    );
    assert_eq!(held_items(d, game_id, ShopItemKind::OathReroll), packed(ShopPackId::Welcome, ShopItemKind::OathReroll));
    assert_eq!(
        held_items(d, game_id, ShopItemKind::FillRelics), packed(ShopPackId::FillRelics10, ShopItemKind::FillRelics),
    );
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::fragments::quest_boost_expires_at(game_id, d.actor)),
        FIXTURE_START + 50 + quest_boost_seconds(ShopPackId::Welcome),
    );
}

#[test]
fn stamina_refill_item_fills_bar_and_consumes_one_item() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_STAMINA_REFILL.into() * 2);
    buy_item(d, game_id, ShopItemKind::StaminaRefill, 2);
    let maximum = set_stamina(d, key, 45);
    use_item(d, key, ShopItemKind::StaminaRefill);
    assert_eq!(stamina(d, key), maximum);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 1);
}

#[test]
#[should_panic(expected: "stamina is already full")]
fn stamina_refill_item_refuses_a_full_bar() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_STAMINA_REFILL.into());
    buy_item(d, game_id, ShopItemKind::StaminaRefill, 1);
    set_stamina(d, key, 0);
    use_item(d, key, ShopItemKind::StaminaRefill);
}

#[test]
#[should_panic(expected: "not enough items")]
fn using_an_unheld_item_is_refused() {
    let (d, _, key) = super::registrar::setup_frontier_relics();
    set_stamina(d, key, 10);
    use_item(d, key, ShopItemKind::StaminaRefill);
}

#[test]
#[should_panic(expected: "no item is used in the Deep")]
fn stamina_refill_item_is_refused_in_the_deep() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_STAMINA_REFILL.into());
    buy_item(d, game_id, ShopItemKind::StaminaRefill, 1);
    set_stamina(d, key, 20);
    super::progression::place_army_at_depth(d, key, 3);
    use_item(d, key, ShopItemKind::StaminaRefill);
}

const REFILL_AT: u64 = FIXTURE_START + 240;

fn refill(key: crate::troops::ExplorerKey) -> crate::commands::Command {
    crate::commands::Command::UseItem(UseItem { item_kind: ShopItemKind::StaminaRefill, explorer_id: key.explorer_id })
}

fn drained(d: super::Deployment, key: crate::troops::ExplorerKey, at: u64) -> u64 {
    let maximum = set_stamina_at(d, key, 0, at);
    set_stamina_at(d, key, maximum, at)
}

fn refilled_from_empty(d: super::Deployment, key: crate::troops::ExplorerKey, at: u64) -> u64 {
    drained(d, key, at);
    super::resource_commands::assert_executes(d, key.game_id, refill(key), at);
    stamina(d, key)
}

fn assert_refill_fills(d: super::Deployment, key: crate::troops::ExplorerKey, at: u64) {
    let maximum = drained(d, key, at);
    assert_eq!(refilled_from_empty(d, key, at), maximum);
}

fn refused_refill(d: super::Deployment, key: crate::troops::ExplorerKey, at: u64) -> ByteArray {
    drained(d, key, at);
    refusal(d, key.game_id, refill(key), at)
}

fn hold_refills(d: super::Deployment, game_id: u32, quantity: u8) {
    earn(d, game_id, ITEM_PRICE_STAMINA_REFILL.into() * quantity.into());
    buy_item(d, game_id, ShopItemKind::StaminaRefill, quantity);
}

fn home_of(d: super::Deployment, key: crate::troops::ExplorerKey) -> crate::resources::ResourceKey {
    let owner = snforge_std::interact_with_state(d.games, || crate::logic::troops::explorer(key).unwrap().owner);
    crate::resources::ResourceKey { game_id: key.game_id, entity_id: owner }
}

fn muster_in_slot(
    d: super::Deployment, home: crate::resources::ResourceKey, day: u64, at: u64,
) -> crate::troops::ExplorerKey {
    let category = super::registrar::held_troop(d, home);
    super::resource_commands::fund_troops(
        d, home, crate::troops::troop_resource(category, 0), crate::rules::RESOURCE_PRECISION,
    );
    super::resource_commands::assert_executes(
        d, home.game_id, super::registrar::muster_command(home, category.into(), 0, 0), at,
    );
    let slot = crate::troops::RealmSlotKey { game_id: home.game_id, structure_id: home.entity_id, slot: 0 };
    let explorer_id = snforge_std::interact_with_state(
        d.games, || crate::logic::slot_rows::read(slot).unwrap().explorer_id,
    );
    crate::troops::ExplorerKey { game_id: home.game_id, explorer_id }
}

fn assert_five_refills_fade(d: super::Deployment, key: crate::troops::ExplorerKey) {
    hold_refills(d, key.game_id, 5);
    let maximum = drained(d, key, REFILL_AT);
    let decay: u64 = crate::fragments::STAMINA_REFILL_DECAY_PERCENT.into();
    let mut kept: u64 = 1;
    let mut whole: u64 = 1;
    for _ in 0_u8..5 {
        assert_eq!(refilled_from_empty(d, key, REFILL_AT), maximum * kept / whole);
        kept *= 100 - decay;
        whole *= 100;
    }
    assert_eq!(held_items(d, key.game_id, ShopItemKind::StaminaRefill), 0);
}

#[test]
fn five_refills_of_one_army_in_a_day_each_give_a_fifth_less_than_the_one_before() {
    let (d, _, key) = super::registrar::setup_frontier_relics();
    assert_five_refills_fade(d, key);
}

#[test]
fn five_refills_fade_by_the_same_share_on_a_longer_bar() {
    let (d, _, key) = super::registrar::setup_frontier_relics();
    let base = drained(d, key, REFILL_AT);
    snforge_std::interact_with_state(
        d.games,
        || {
            let progress = crate::logic::progression::require(key);
            crate::logic::progression::write(
                key, crate::progression::ArmyProgress { oaths: crate::oaths::bit(crate::oaths::TITANS), ..progress },
            );
        },
    );
    assert_eq!(drained(d, key, REFILL_AT), base + crate::oaths::TITANS_STAMINA.into());
    assert_five_refills_fade(d, key);
}

#[test]
fn a_refill_larger_than_the_room_left_stops_at_the_full_bar() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    hold_refills(d, game_id, 2);
    assert_refill_fills(d, key, REFILL_AT);
    let maximum = set_stamina_at(d, key, 1, REFILL_AT);
    super::resource_commands::assert_executes(d, game_id, refill(key), REFILL_AT);
    assert_eq!(stamina(d, key), maximum);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 0);
}

#[test]
fn a_refill_that_would_add_nothing_is_refused_and_keeps_the_item() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    hold_refills(d, game_id, 1);
    let maximum = drained(d, key, REFILL_AT);
    let mut used = 0_u8;
    while crate::fragments::stamina_refill_gain(maximum, used) != 0 {
        used += 1;
    }
    let refills = used;
    snforge_std::interact_with_state(
        d.games,
        || {
            let record = crate::logic::troops::explorer(key).unwrap().into_record();
            for _ in 0..refills {
                crate::logic::slot_rows::take_refill(key, record);
            }
        },
    );
    assert_eq!(refused_refill(d, key, REFILL_AT), "no refill left today");
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 1);
}

#[test]
fn the_next_game_day_restores_a_full_bar_again() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    hold_refills(d, game_id, 2);
    assert_refill_fills(d, key, REFILL_AT);
    let tomorrow = super::registrar::day_start(d, game_id, 1);
    let fresh = muster_in_slot(d, home_of(d, key), 1, tomorrow);
    assert_refill_fills(d, fresh, tomorrow);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 0);
}

#[test]
fn a_disbanded_and_redeployed_army_keeps_its_refill_count_while_another_army_starts_at_a_full_bar() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    let (_, other) = super::registrar::expedition_armies(d, home_of(d, key));
    hold_refills(d, game_id, 3);
    assert_refill_fills(d, key, REFILL_AT);
    super::resource_commands::assert_executes(
        d,
        game_id,
        crate::commands::Command::ManageTroops(crate::troop_management::ManageTroops::RemoveExplorer(key.explorer_id)),
        REFILL_AT,
    );
    let redeployed = muster_in_slot(d, home_of(d, other), 0, REFILL_AT);
    assert!(redeployed.explorer_id != key.explorer_id);
    let maximum = drained(d, redeployed, REFILL_AT);
    assert_eq!(refilled_from_empty(d, redeployed, REFILL_AT), crate::fragments::stamina_refill_gain(maximum, 1));
    assert_refill_fills(d, other, REFILL_AT);
    assert_eq!(held_items(d, game_id, ShopItemKind::StaminaRefill), 0);
}

#[test]
fn fill_relics_item_fills_only_empty_non_active_slots_to_tier_one() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_FILL_RELICS.into());
    buy_item(d, game_id, ShopItemKind::FillRelics, 1);
    snforge_std::interact_with_state(
        d.games,
        || {
            let mut loadout = crate::logic::army_relics::read(key);
            crate::army_relics::set_rank(ref loadout, RelicKind::Blade, 3);
            crate::logic::army_relics::write(key, loadout);
            let relics = crate::state::write().relics;
            relics
                .army_relic_effects
                .write(
                    (game_id, key.explorer_id, crate::army_relics::kind_id(RelicKind::Ward)),
                    Some((2, FIXTURE_START + 1000)),
                );
            relics
                .army_relic_effects
                .write(
                    (game_id, key.explorer_id, crate::army_relics::kind_id(RelicKind::StaminaRegen)),
                    Some((2, FIXTURE_START + 10)),
                );
        },
    );
    use_item(d, key, ShopItemKind::FillRelics);
    let loadout = snforge_std::interact_with_state(d.games, || crate::logic::army_relics::read(key));
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Blade), 3);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Ward), 0);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::StaminaRegen), 1);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Antidote), 1);
    assert_eq!(held_items(d, game_id, ShopItemKind::FillRelics), 0);
}

#[test]
#[should_panic(expected: "no empty relic slots")]
fn fill_relics_gives_an_empty_army_the_four_kinds_at_rank_one_and_refuses_a_second_fill() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_FILL_RELICS.into() * 2);
    buy_item(d, game_id, ShopItemKind::FillRelics, 2);
    use_item(d, key, ShopItemKind::FillRelics);
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::army_relics::read(key)),
        crate::army_relics::ArmyRelics { blade: 1, ward: 1, plunder: 0, stamina_regen: 1, antidote: 1 },
    );
    use_item(d, key, ShopItemKind::FillRelics);
}

#[test]
#[should_panic(expected: "no item is used in the Deep")]
fn fill_relics_item_is_refused_in_the_deep() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_FILL_RELICS.into());
    buy_item(d, game_id, ShopItemKind::FillRelics, 1);
    super::progression::place_army_at_depth(d, key, 3);
    use_item(d, key, ShopItemKind::FillRelics);
}

#[test]
fn reroll_oath_prefers_held_item_before_fragments_and_use_item_requires_oath_answer() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    let offer = reroll_offer();
    earn(d, game_id, ITEM_PRICE_OATH_REROLL.into() * 2);
    buy_item(d, game_id, ShopItemKind::OathReroll, 1);
    assert_eq!(balance(d, game_id), ITEM_PRICE_OATH_REROLL.into());
    open_pick(d, key, offer);
    assert!(
        snforge_std::interact_with_state(
            d.games,
            || crate::logic::oath_commands::requires_answer(
                game_id,
                crate::commands::Command::UseItem(
                    UseItem { item_kind: ShopItemKind::StaminaRefill, explorer_id: key.explorer_id },
                ),
            ),
        ),
    );
    assert!(
        snforge_std::interact_with_state(
            d.games,
            || crate::logic::oath_commands::requires_answer(
                game_id,
                crate::commands::Command::UseItem(
                    UseItem { item_kind: ShopItemKind::FillRelics, explorer_id: key.explorer_id },
                ),
            ),
        ),
    );
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::oaths::reroll(
            game_id,
            d.actor,
            crate::oaths::RerollOath { explorer_id: key.explorer_id, expected_pick: offer, index: 0 },
            action(game_id),
        ),
    );
    assert_eq!(held_items(d, game_id, ShopItemKind::OathReroll), 0);
    assert_eq!(balance(d, game_id), ITEM_PRICE_OATH_REROLL.into());
    let first = super::progression::read_progress(d, key).oath_pick;
    assert_eq!(first / crate::oaths::REROLLED, 2);

    open_pick(d, key, offer);
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::oaths::reroll(
            game_id,
            d.actor,
            crate::oaths::RerollOath { explorer_id: key.explorer_id, expected_pick: offer, index: 2 },
            action(game_id),
        ),
    );
    assert_eq!(balance(d, game_id), 0);
}

#[test]
fn three_oath_reroll_items_reroll_each_offered_card_once_before_fragments_are_spent() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_OATH_REROLL.into() * 3);
    buy_item(d, game_id, ShopItemKind::OathReroll, 3);
    earn(d, game_id, ITEM_PRICE_OATH_REROLL.into());
    open_pick(d, key, reroll_offer());
    for index in 0_u8..3 {
        let pick = super::progression::read_progress(d, key).oath_pick;
        snforge_std::interact_with_state(
            d.games,
            || crate::logic::oaths::reroll(
                game_id,
                d.actor,
                crate::oaths::RerollOath { explorer_id: key.explorer_id, expected_pick: pick, index },
                action(game_id),
            ),
        );
    }
    assert_eq!(super::progression::read_progress(d, key).oath_pick / crate::oaths::REROLLED, 14);
    assert_eq!(held_items(d, game_id, ShopItemKind::OathReroll), 0);
    assert_eq!(balance(d, game_id), ITEM_PRICE_OATH_REROLL.into());
}

#[test]
fn buy_gift_seal_records_monotonic_persistent_rows_and_emits_story_even_when_holding_seal() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, SEAL_FRAGMENTS.into() * 3);
    buy_seal(d, game_id);
    let mut spy = snforge_std::spy_events();
    buy_gift_seal(d, game_id);
    buy_gift_seal(d, game_id);
    assert_eq!(balance(d, game_id), 0);
    snforge_std::interact_with_state(
        d.games,
        || {
            let state = crate::state::read();
            assert_eq!(state.entry.gift_seal_count.read(game_id), 2);
            assert_eq!(state.entry.gift_seal_buyers.read((game_id, 1)), d.actor);
            assert_eq!(state.entry.gift_seal_buyers.read((game_id, 2)), d.actor);
        },
    );
    let mut purchase_rows = array![];
    let mut stories: u32 = 0;
    for (_, event) in spy.get_events().events {
        let first = *event.keys.at(0);
        let last = *event.keys.at(event.keys.len() - 1);
        if last == 'GiftSealPurchase' {
            purchase_rows.append(event.data.span());
        } else if first == selector!("StoryEvent") {
            stories += 1;
        }
    }
    assert_eq!(
        purchase_rows.span(),
        array![
            array![2, game_id.into(), 1, 1, d.actor.into()].span(),
            array![2, game_id.into(), 2, 1, d.actor.into()].span(),
        ]
            .span(),
    );
    assert_eq!(stories, 2);
}
