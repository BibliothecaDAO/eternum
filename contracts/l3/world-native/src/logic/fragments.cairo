use starknet::ContractAddress;
use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePointerReadAccess};
use crate::fragments::{
    BuyItem, FragmentCredit, GiftSealBought, OfferRepeat, PackCredit, SealCredit, ShopItemKind, ShopPackId, SpendGlory,
    UseItem, is_season_item, item_kind_id, item_price, offer, offered_items, pack_id_index, pack_of,
    quest_boost_seconds,
};
use crate::stamina::{StaminaSourceTrait, StaminaTrait};

pub fn balance(game_id: u32, account: ContractAddress) -> u128 {
    crate::state::read().entry.fragments.read((game_id, account))
}

pub fn item_count(game_id: u32, account: ContractAddress, kind: ShopItemKind) -> u16 {
    crate::state::read().entry.account_items.read((game_id, account, item_kind_id(kind)))
}

pub fn is_pack_claimed(game_id: u32, account: ContractAddress, pack: ShopPackId) -> bool {
    crate::state::read().entry.pack_claimed.read((game_id, account, pack_id_index(pack)))
}

pub fn is_account_pack_claimed(account: ContractAddress, pack: ShopPackId) -> bool {
    crate::state::read().entry.account_packs.read((account, pack_id_index(pack)))
}

pub fn quest_boost_expires_at(game_id: u32, account: ContractAddress) -> u64 {
    crate::state::read().entry.quest_boosts.read((game_id, account))
}

pub fn add(game_id: u32, account: ContractAddress, amount: u128) {
    write(game_id, account, balance(game_id, account) + amount);
}

pub fn credit(game_id: u32, credit: FragmentCredit) {
    assert!(credit.id != 0 && credit.amount != 0, "empty fragment credit");
    assert!(credit.account != 0.try_into().unwrap(), "invalid fragment account");
    let receipt = (credit.account, credit.amount);
    if let Some(previous) = crate::state::read().entry.fragment_credits.read((game_id, credit.id)) {
        assert!(previous == receipt, "fragment credit differs");
        return;
    }
    crate::game::assert_not_ended(crate::logic::game::game(game_id), starknet::get_block_timestamp());
    crate::state::write().entry.fragment_credits.write((game_id, credit.id), Some(receipt));
    emit('FragmentCredit', array![game_id.into(), credit.id], array![credit.account.into(), credit.amount.into()]);
    add(game_id, credit.account, credit.amount);
}

pub fn credit_pack(game_id: u32, credit: PackCredit) {
    credit_offer(game_id, credit, None);
}

pub fn credit_boon_pack(game_id: u32, credit: PackCredit, day: u64) {
    credit_offer(game_id, credit, Some(day));
}

fn credit_offer(game_id: u32, credit: PackCredit, boon_day: Option<u64>) {
    assert!(credit.id != 0, "empty pack credit");
    assert!(credit.account != 0.try_into().unwrap(), "invalid pack account");
    let pack = pack_of(credit.pack_id);
    let repeat = offer(pack).repeat;
    assert!((repeat == OfferRepeat::Boon) == boon_day.is_some(), "only a Boon pack names a day");
    let receipt = (credit.account, credit.pack_id);
    if let Some(previous) = crate::state::read().entry.pack_credits.read((game_id, credit.id)) {
        assert!(previous == receipt && is_same_boon(game_id, credit, boon_day), "pack credit differs");
        return;
    }
    let timestamp = starknet::get_block_timestamp();
    crate::game::assert_not_ended(crate::logic::game::game(game_id), timestamp);
    crate::state::write().entry.pack_credits.write((game_id, credit.id), Some(receipt));
    emit('PackCredit', array![game_id.into(), credit.id], array![credit.account.into(), credit.pack_id.into()]);
    claim_offer(game_id, credit, pack, repeat, boon_day);
    grant_pack_contents(game_id, credit.account, pack, timestamp);
}

fn is_same_boon(game_id: u32, credit: PackCredit, boon_day: Option<u64>) -> bool {
    match boon_day {
        Some(day) => boon_pack_payment(game_id, credit.account, credit.pack_id, day) == credit.id,
        None => true,
    }
}

fn boon_pack_payment(game_id: u32, account: ContractAddress, pack_id: u8, day: u64) -> felt252 {
    crate::state::read().entry.boon_packs.read((game_id, account, pack_id, day))
}

fn claim_offer(game_id: u32, credit: PackCredit, pack: ShopPackId, repeat: OfferRepeat, boon_day: Option<u64>) {
    let account = credit.account;
    match repeat {
        OfferRepeat::Always => {},
        OfferRepeat::Season => {
            assert!(!is_pack_claimed(game_id, account, pack), "pack already claimed");
            write_pack_claimed(game_id, account, pack);
        },
        OfferRepeat::Account => {
            assert!(!is_account_pack_claimed(account, pack), "pack already claimed");
            write_account_pack_claimed(account, pack);
        },
        OfferRepeat::Boon => {
            let day = boon_day.unwrap();
            assert!(boon_pack_payment(game_id, account, credit.pack_id, day) == 0, "pack already claimed");
            write_boon_pack_claimed(game_id, credit, day);
        },
    }
}

pub fn credit_seal(game_id: u32, credit: SealCredit) {
    assert!(credit.id != 0, "empty seal credit");
    assert!(credit.account != 0.try_into().unwrap(), "invalid seal account");
    if let Some(previous) = crate::state::read().entry.seal_credits.read((game_id, credit.id)) {
        assert!(previous == credit.account, "seal credit differs");
        return;
    }
    assert!(crate::state::read().entry.seals.read((game_id, credit.account)).is_none(), "seal already held");
    crate::game::assert_not_ended(crate::logic::game::game(game_id), starknet::get_block_timestamp());
    crate::state::write().entry.seal_credits.write((game_id, credit.id), Some(credit.account));
    crate::logic::entry::grant_seal(game_id, credit.account);
}

pub fn buy_seal(game_id: u32, actor: ContractAddress, context: crate::commands::ActionContext) {
    crate::game::assert_not_ended(crate::commands::execution_context(game_id, context).game.unbox(), context.timestamp);
    assert!(crate::state::read().entry.seals.read((game_id, actor)).is_none(), "seal already held");
    spend(game_id, actor, crate::fragments::SEAL_FRAGMENTS.into());
    crate::logic::entry::grant_seal(game_id, actor);
}

pub fn buy_gift_seal(game_id: u32, actor: ContractAddress, context: crate::commands::ActionContext) {
    crate::game::assert_not_ended(crate::commands::execution_context(game_id, context).game.unbox(), context.timestamp);
    spend(game_id, actor, crate::fragments::SEAL_FRAGMENTS.into());
    let id = crate::state::read().entry.gift_seal_count.read(game_id) + 1;
    let state = crate::state::write();
    state.entry.gift_seal_count.write(game_id, id);
    state.entry.gift_seal_buyers.write((game_id, id), actor);
    emit('GiftSealPurchase', array![game_id.into(), id.into()], array![actor.into()]);
    crate::logic::stories::emit_account_story(
        game_id, actor, crate::ownership::Story::GiftSealBought(GiftSealBought { id }), context.timestamp,
    );
}

pub fn buy_item(game_id: u32, actor: ContractAddress, command: BuyItem, context: crate::commands::ActionContext) {
    let execution = crate::commands::execution_context(game_id, context);
    crate::game::assert_playing(execution.game.unbox(), context.timestamp);
    assert!(command.quantity >= 1, "invalid item quantity");
    assert!(
        !is_season_item(command.item_kind) || game_id == crate::state::read().entry.current_season.read(),
        "swords and shields are sold in the season's shop",
    );
    let cost: u128 = item_price(command.item_kind) * command.quantity.into();
    let next = checked_item_sum(item_count(game_id, actor, command.item_kind), command.quantity);
    spend(game_id, actor, cost);
    write_item_count(game_id, actor, command.item_kind, next);
}

pub fn spend_glory(game_id: u32, actor: ContractAddress, command: SpendGlory, context: crate::commands::ActionContext) {
    let execution = crate::commands::execution_context(game_id, context);
    crate::game::assert_playing(execution.game.unbox(), context.timestamp);
    assert!(command.amount >= 1, "invalid glory amount");
    let home = crate::resources::ResourceKey { game_id, entity_id: command.home };
    assert!(crate::logic::structures::owner(home) == actor, "glory is spent by its home's owner");
    crate::logic::race::spend_glory(home, command.amount * crate::rules::RESOURCE_PRECISION);
    add(game_id, actor, command.amount);
}

fn grant_pack_contents(game_id: u32, account: ContractAddress, pack: ShopPackId, timestamp: u64) {
    let contents = offer(pack);
    if contents.fragments != 0 {
        add(game_id, account, contents.fragments.into());
    }
    for (kind, count) in offered_items(contents) {
        add_items(item_game(game_id, kind), account, kind, count);
    }
    if contents.quest_boost_days != 0 {
        extend_quest_boost(game_id, account, quest_boost_seconds(pack), timestamp);
    }
    if contents.archer_skin {
        crate::logic::skins::give_archer_skin(account);
    }
}

fn item_game(game_id: u32, kind: ShopItemKind) -> u32 {
    if !is_season_item(kind) {
        return game_id;
    }
    let season = crate::state::read().entry.current_season.read();
    assert!(season != 0, "no Blitz season is open");
    season
}

fn extend_quest_boost(game_id: u32, account: ContractAddress, seconds: u64, timestamp: u64) {
    let start = core::cmp::max(timestamp, crate::logic::game::game(game_id).start_main_at);
    let base = core::cmp::max(quest_boost_expires_at(game_id, account), start);
    write_quest_boost(game_id, account, base + seconds);
}

pub fn use_item(game_id: u32, actor: ContractAddress, command: UseItem, context: crate::commands::ActionContext) {
    let execution = crate::commands::execution_context(game_id, context);
    crate::game::assert_playing(execution.game.unbox(), context.timestamp);
    let key = crate::troops::ExplorerKey { game_id, explorer_id: command.explorer_id };
    let army = crate::logic::troops::command_explorer(key, Some(actor), context.timestamp, execution);
    assert!(army.troops.count != 0, "explorer is dead");
    assert!(crate::logic::expeditions::depth_at(game_id, army.coord) < 3, "no item is used in the Deep");
    match command.item_kind {
        ShopItemKind::StaminaRefill => apply_stamina_refill(game_id, actor, key, army, execution),
        ShopItemKind::FillRelics => apply_fill_relics(game_id, actor, key, context.timestamp),
        ShopItemKind::OathReroll => panic!("use reroll_oath to spend an oath reroll"),
        ShopItemKind::Sword | ShopItemKind::Shield => panic!("a match spends swords and shields at its end"),
    }
}

pub fn try_consume_item(game_id: u32, account: ContractAddress, kind: ShopItemKind) -> bool {
    let held = item_count(game_id, account, kind);
    if held == 0 {
        return false;
    }
    write_item_count(game_id, account, kind, held - 1);
    true
}

fn consume_item(game_id: u32, account: ContractAddress, kind: ShopItemKind) {
    assert!(try_consume_item(game_id, account, kind), "not enough items");
}

fn apply_stamina_refill(
    game_id: u32,
    actor: ContractAddress,
    key: crate::troops::ExplorerKey,
    army: crate::troops::ExplorerTroops,
    execution: crate::commands::ExecutionContext,
) {
    let maximum = crate::logic::progression::stamina_max(
        key, army.troops.category, army.troops.tier, execution.rules.unbox().troop_stamina_config,
    );
    let mut stamina = army.troops.stamina.inline();
    assert!(stamina.amount < maximum, "stamina is already full");
    let record = crate::troops::ExplorerRecordTrait::into_record(
        crate::logic::troops::explorer(key).expect('missing explorer'),
    );
    let gain = crate::fragments::stamina_refill_gain(maximum, crate::logic::slot_rows::take_refill(key, record));
    assert!(gain != 0, "no refill left today");
    consume_item(game_id, actor, ShopItemKind::StaminaRefill);
    stamina.amount += gain;
    stamina.clamp(maximum);
    crate::logic::army_slot_storage::persist(
        key, record, crate::troops::Troops { stamina: crate::troops::StaminaSource::Inline(stamina), ..army.troops },
    );
}

fn apply_fill_relics(game_id: u32, actor: ContractAddress, key: crate::troops::ExplorerKey, timestamp: u64) {
    let mut loadout = crate::logic::army_relics::read(key);
    let mut filled: u8 = 0;
    for kind in crate::army_relics::RELIC_KINDS.span() {
        let kind = *kind;
        if crate::army_relics::rank_of(loadout, kind) != 0 {
            continue;
        }
        let active =
            match crate::logic::army_relics::effect(
                crate::army_relics::ArmyRelicEffectKey { game_id, explorer_id: key.explorer_id, kind },
            ) {
            Some(value) => timestamp < value.expires_at,
            None => false,
        };
        if active {
            continue;
        }
        crate::army_relics::set_rank(ref loadout, kind, 1);
        filled += 1;
    }
    assert!(filled > 0, "no empty relic slots");
    consume_item(game_id, actor, ShopItemKind::FillRelics);
    crate::logic::army_relics::write(key, loadout);
}

fn add_items(game_id: u32, account: ContractAddress, kind: ShopItemKind, quantity: u8) {
    let next = checked_item_sum(item_count(game_id, account, kind), quantity);
    write_item_count(game_id, account, kind, next);
}

fn checked_item_sum(current: u16, added: u8) -> u16 {
    let sum: u32 = current.into() + added.into();
    assert!(sum <= 65535_u32, "item count overflow");
    sum.try_into().unwrap()
}

fn write_item_count(game_id: u32, account: ContractAddress, kind: ShopItemKind, count: u16) {
    let kind_id = item_kind_id(kind);
    crate::state::write().entry.account_items.write((game_id, account, kind_id), count);
    emit('AccountItem', array![game_id.into(), account.into(), kind_id.into()], array![count.into()]);
}

fn write_pack_claimed(game_id: u32, account: ContractAddress, pack: ShopPackId) {
    let pack_index = pack_id_index(pack);
    crate::state::write().entry.pack_claimed.write((game_id, account, pack_index), true);
    emit('PackClaimed', array![game_id.into(), account.into(), pack_index.into()], array![1]);
}

fn write_account_pack_claimed(account: ContractAddress, pack: ShopPackId) {
    let pack_index = pack_id_index(pack);
    crate::state::write().entry.account_packs.write((account, pack_index), true);
    emit('AccountPackClaimed', array![account.into(), pack_index.into()], array![1]);
}

fn write_boon_pack_claimed(game_id: u32, credit: PackCredit, day: u64) {
    crate::state::write().entry.boon_packs.write((game_id, credit.account, credit.pack_id, day), credit.id);
    emit(
        'BoonPackClaimed',
        array![game_id.into(), credit.account.into(), credit.pack_id.into(), day.into()],
        array![1],
    );
}

fn write_quest_boost(game_id: u32, account: ContractAddress, expires_at: u64) {
    crate::state::write().entry.quest_boosts.write((game_id, account), expires_at);
    emit('QuestBoost', array![game_id.into(), account.into()], array![expires_at.into()]);
}

pub fn spend(game_id: u32, account: ContractAddress, amount: u128) {
    let available = balance(game_id, account);
    assert!(available >= amount, "not enough fragments");
    write(game_id, account, available - amount);
}

fn write(game_id: u32, account: ContractAddress, value: u128) {
    crate::state::write().entry.fragments.write((game_id, account), value);
    emit('Fragments', array![game_id.into(), account.into()], array![value.into()]);
}

fn emit(model: felt252, keys: Array<felt252>, values: Array<felt252>) {
    crate::logic::map::MapState::emit(
        crate::logic::map::MapState::Event::RowSet(
            crate::events::RowSet { version: 1, model, keys: keys.span(), values: values.span() },
        ),
    );
}
