use snforge_std::EventSpyTrait;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess};
use crate::army_relics::RelicKind;
use crate::fragments::{
    BuyItem, BuyPack, EXPEDITION_PACK_FILL_RELICS, EXPEDITION_PACK_REFILLS, EXPEDITION_PACK_REROLLS, FragmentCredit,
    ITEM_PRICE_FILL_RELICS, ITEM_PRICE_OATH_REROLL, ITEM_PRICE_STAMINA_REFILL, PACK_PRICE_EXPEDITION,
    PACK_PRICE_REFILLS_10, PACK_PRICE_REROLLS_10, PACK_PRICE_WELCOME, REFILL_PACK_QTY, REROLL_PACK_QTY, SEAL_FRAGMENTS,
    ShopItemKind, ShopPackId, UseItem, WELCOME_PACK_BOOST_SECONDS, WELCOME_PACK_FRAGMENTS,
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

fn set_stamina(d: super::Deployment, key: crate::troops::ExplorerKey, deficit: u64) -> u64 {
    snforge_std::interact_with_state(
        d.games,
        || {
            let original = crate::logic::troops::explorer(key).unwrap();
            let mut army = crate::logic::army_slot_storage::resolve(key, original, None);
            let rules = crate::commands::load_context(key.game_id, 0, FIXTURE_START + 10).rules.unbox();
            let maximum = crate::progression::stamina_max(
                crate::logic::progression::require(key), army.troops.category, rules.troop_stamina_config,
            );
            let mut bar = army.troops.stamina.inline();
            bar.amount = maximum - deficit;
            bar.settled_at = (FIXTURE_START + 10).try_into().unwrap();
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

fn buy_item(d: super::Deployment, game_id: u32, item_kind: ShopItemKind, quantity: u8) {
    snforge_std::interact_with_state(
        d.games,
        || crate::logic::fragments::buy_item(game_id, d.actor, BuyItem { item_kind, quantity }, action(game_id)),
    );
}

fn buy_pack(d: super::Deployment, game_id: u32, pack_id: ShopPackId) {
    snforge_std::interact_with_state(
        d.games, || crate::logic::fragments::buy_pack(game_id, d.actor, BuyPack { pack_id }, action(game_id)),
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
fn season_one_s_playtest_release_refuses_every_fragment_spend_and_spends_nothing() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, 2000);
    set_stamina(d, key, 20);
    for command in array![
        crate::commands::Command::BuySeal(()), crate::commands::Command::BuyGiftSeal(()),
        crate::commands::Command::BuyItem(BuyItem { item_kind: ShopItemKind::StaminaRefill, quantity: 1 }),
        crate::commands::Command::BuyPack(BuyPack { pack_id: ShopPackId::Welcome }),
        crate::commands::Command::UseItem(
            UseItem { item_kind: ShopItemKind::StaminaRefill, explorer_id: key.explorer_id },
        ),
        crate::commands::Command::RerollOath(
            crate::oaths::RerollOath { explorer_id: key.explorer_id, expected_pick: 1, index: 0 },
        ),
    ] {
        super::play_fixture::assert_preflight_rejection(
            d.games, super::play_fixture::TestAction { game_id, actor: d.actor, command }, FIXTURE_START + 10,
        );
    }
    assert_eq!(balance(d, game_id), 2000);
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
fn packs_grant_expected_bundles_and_welcome_sets_seven_day_boost_once() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    let total: u128 = PACK_PRICE_WELCOME.into()
        + PACK_PRICE_EXPEDITION.into()
        + PACK_PRICE_REFILLS_10.into()
        + PACK_PRICE_REROLLS_10.into();
    earn(d, game_id, total);
    buy_pack(d, game_id, ShopPackId::Welcome);
    assert!(
        snforge_std::interact_with_state(
            d.games, || crate::logic::fragments::is_pack_claimed(game_id, d.actor, ShopPackId::Welcome),
        ),
    );
    assert_eq!(
        snforge_std::interact_with_state(d.games, || crate::logic::fragments::quest_boost_expires_at(game_id, d.actor)),
        FIXTURE_START + 10 + WELCOME_PACK_BOOST_SECONDS.into(),
    );
    buy_pack(d, game_id, ShopPackId::Expedition);
    buy_pack(d, game_id, ShopPackId::Refills10);
    buy_pack(d, game_id, ShopPackId::Rerolls10);
    assert_eq!(balance(d, game_id), WELCOME_PACK_FRAGMENTS.into());
    assert_eq!(
        held_items(d, game_id, ShopItemKind::StaminaRefill), EXPEDITION_PACK_REFILLS.into() + REFILL_PACK_QTY.into(),
    );
    assert_eq!(
        held_items(d, game_id, ShopItemKind::OathReroll), EXPEDITION_PACK_REROLLS.into() + REROLL_PACK_QTY.into(),
    );
    assert_eq!(held_items(d, game_id, ShopItemKind::FillRelics), EXPEDITION_PACK_FILL_RELICS.into());
}

#[test]
#[should_panic(expected: "pack already claimed")]
fn welcome_pack_can_only_be_claimed_once() {
    let (d, game_id, _) = super::registrar::setup_frontier_relics();
    earn(d, game_id, PACK_PRICE_WELCOME.into() * 2);
    buy_pack(d, game_id, ShopPackId::Welcome);
    buy_pack(d, game_id, ShopPackId::Welcome);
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
                    (game_id, key.explorer_id, crate::army_relics::kind_id(RelicKind::Plunder)),
                    Some((2, FIXTURE_START + 10)),
                );
        },
    );
    use_item(d, key, ShopItemKind::FillRelics);
    let loadout = snforge_std::interact_with_state(d.games, || crate::logic::army_relics::read(key));
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Blade), 3);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Ward), 0);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Plunder), 1);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::StaminaRegen), 1);
    assert_eq!(crate::army_relics::rank_of(loadout, RelicKind::Antidote), 1);
    assert_eq!(held_items(d, game_id, ShopItemKind::FillRelics), 0);
}

#[test]
#[should_panic(expected: "no empty relic slots")]
fn fill_relics_item_refuses_when_no_slot_is_fillable() {
    let (d, game_id, key) = super::registrar::setup_frontier_relics();
    earn(d, game_id, ITEM_PRICE_FILL_RELICS.into() * 2);
    buy_item(d, game_id, ShopItemKind::FillRelics, 2);
    use_item(d, key, ShopItemKind::FillRelics);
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
    assert_eq!(first / crate::oaths::REROLLED, 1);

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
