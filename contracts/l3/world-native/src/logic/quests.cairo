use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess};
use crate::quests::{QuestBonus, QuestProgress};
use crate::resources::ResourceKey;

const SEAL_DRIP_BIT: u8 = 1;
const WELCOME_DRIP_BIT: u8 = 2;
const SECONDS_PER_DAY: u64 = 86400;

pub fn read(home: ResourceKey, day: u64) -> QuestProgress {
    let (progress, completed_level) = crate::state::read().quests.progress.read((home.game_id, home.entity_id, day));
    QuestProgress { progress, completed_level }
}

pub fn upgrade_day(home: ResourceKey) -> Option<u64> {
    crate::state::read().quests.upgrade_days.read((home.game_id, home.entity_id))
}

#[cfg(feature: "blitz")]
fn reward(_bonus: QuestBonus, _level: u8) -> (u128, u128) {
    panic!("daily quests are disabled")
}

#[cfg(not(feature: "blitz"))]
fn reward(bonus: QuestBonus, level: u8) -> (u128, u128) {
    let percent = match bonus {
        QuestBonus::Nothing => 100,
        QuestBonus::Realm => crate::quests::REALM_BONUS_PERCENT.into(),
        QuestBonus::Highest => crate::balance::quests::BONUS_PERCENT,
    };
    crate::quests::reward(crate::balance::quests::LABOR_AMOUNT, crate::balance::quests::ESSENCE_AMOUNT, percent, level)
}

pub fn quest_bonus(home: ResourceKey, owner: starknet::ContractAddress, timestamp: u64) -> QuestBonus {
    let state = crate::state::read();
    if state.entry.seals.read((home.game_id, owner)).is_some()
        || timestamp < state.entry.quest_boosts.read((home.game_id, owner)) {
        return QuestBonus::Highest;
    }
    match settled_realm(home, owner) {
        Some(metadata) => if metadata.has_wonder {
            QuestBonus::Highest
        } else {
            QuestBonus::Realm
        },
        None => QuestBonus::Nothing,
    }
}

pub fn grant_daily_fragment_drip(game_id: u32, actor: starknet::ContractAddress, day: u64, timestamp: u64) {
    let state = crate::state::read();
    let paid = state.entry.quest_drip_grants.read((game_id, actor, day));
    let mut next = paid;
    let mut amount: u128 = 0;
    if (paid & SEAL_DRIP_BIT) == 0 && state.entry.seals.read((game_id, actor)).is_some() {
        next = next | SEAL_DRIP_BIT;
        amount += crate::fragments::SEAL_DAILY_QUEST_FRAGMENTS.into();
    }
    let welcome_claims = state.entry.welcome_drip_claims.read((game_id, actor));
    let max_welcome_claims: u8 = (crate::fragments::WELCOME_PACK_BOOST_SECONDS.into() / SECONDS_PER_DAY)
        .try_into()
        .unwrap();
    let mut claimed_welcome = false;
    if (paid & WELCOME_DRIP_BIT) == 0
        && timestamp < state.entry.quest_boosts.read((game_id, actor))
        && welcome_claims < max_welcome_claims {
        next = next | WELCOME_DRIP_BIT;
        amount += crate::fragments::WELCOME_PACK_DAILY_QUEST_FRAGMENTS.into();
        claimed_welcome = true;
    }
    if next != paid {
        let mut writable = crate::state::write();
        writable.entry.quest_drip_grants.write((game_id, actor, day), next);
        if claimed_welcome {
            writable.entry.welcome_drip_claims.write((game_id, actor), welcome_claims + 1);
        }
        crate::logic::fragments::add(game_id, actor, amount);
    }
}

fn settled_realm(home: ResourceKey, owner: starknet::ContractAddress) -> Option<crate::structures::StructureMetadata> {
    let state = crate::state::read();
    let source = state.settlements.entitlements.read((home.game_id, owner))?;
    let metadata = state.structures.structures.entry((home.game_id, home.entity_id)).metadata.read();
    let realm_id: u32 = metadata.realm_id.into();
    let settled = source.pass_kind == crate::settlement::HELD_REALM_KIND
        && source.realm_id == realm_id.into()
        && state.settlements.held_realm_homes.read((home.game_id, realm_id)) == home.entity_id;
    if settled {
        Some(metadata)
    } else {
        None
    }
}

#[starknet::component]
pub mod QuestState {
    use starknet::storage::{StorageMapReadAccess, StorageMapWriteAccess, StoragePathEntry, StoragePointerReadAccess};
    use crate::quests::{ClaimDailyQuest, QuestProgress};
    use crate::resources::{IResourceOperationsDispatcherTrait, IResourceOperationsLibraryDispatcher, ResourceKey};
    #[storage]
    #[allow(starknet::colliding_storage_paths)]
    pub struct Storage {
        #[flat]
        pub data: crate::state::Storage,
    }
    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        RowSet: crate::events::RowSet,
    }

    #[embeddable_as(ProgressImpl)]
    pub impl Progress<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::quests::IQuestProgress<ComponentState<TContractState>> {
        fn record_quest_progress(
            ref self: ComponentState<TContractState>, home: ResourceKey, kind: u8, amount: u128, timestamp: u64,
        ) {
            if amount == 0 {
                return;
            }
            let game = crate::logic::game::game(home.game_id);
            let day = crate::days::day_of(game, crate::clock::day_unit_seconds(game), timestamp).index;
            if kind == crate::quests::UPGRADE {
                self.write_upgrade_day(home, day);
                return;
            }
            let selected = crate::logic::banes::quest_kind(home, day);
            if selected != kind {
                return;
            }
            let mut progress = super::read(home, day);
            if progress.completed_level != 0 {
                return;
            }
            assert!(crate::logic::structures::exists(home), "missing structure");
            let base = self.data.structures.structures.entry((home.game_id, home.entity_id)).base.read();
            assert!(base.category == crate::taxonomy::REALM_CATEGORY, "quest requires a Realm");
            let level = base.level + 1;
            assert!(level >= 1 && level <= 4, "invalid Realm level");
            progress.progress += amount;
            if progress.progress >= crate::logic::banes::target(kind, level) {
                progress.completed_level = level;
            }
            self.write_progress(home, day, progress);
            if progress.completed_level != 0 {
                crate::logic::banes::complete(home, day, timestamp);
            }
        }
    }

    #[embeddable_as(DailyQuestImpl)]
    pub impl DailyQuest<
        TContractState, +HasComponent<TContractState>, +Drop<TContractState>,
    > of crate::quests::IDailyQuest<ComponentState<TContractState>> {
        fn claim_daily_quest(
            ref self: ComponentState<TContractState>,
            game_id: u32,
            actor: starknet::ContractAddress,
            command: ClaimDailyQuest,
            context: crate::commands::ActionContext,
        ) {
            let context = crate::commands::execution_context(game_id, context);
            crate::game::assert_playing(context.game.unbox(), context.timestamp);
            let home = ResourceKey { game_id, entity_id: command.home };
            assert!(crate::logic::structures::exists(home), "missing structure");
            let realm = self.data.structures.structures.entry((game_id, command.home));
            assert!(
                realm.owner.read() == actor && realm.base.read().category == crate::taxonomy::REALM_CATEGORY,
                "quest requires an owned Realm",
            );
            let day = crate::days::day_of(
                context.game.unbox(), crate::clock::day_unit_seconds(context.game.unbox()), context.timestamp,
            )
                .index;
            assert!(command.day == day, "incorrect quest day");
            self.complete_upgrade(home, day, realm.base.read().level + 1);
            let progress = super::read(home, day);
            assert!(progress.completed_level != 0, "daily quest is unfinished");
            let key = (game_id, command.home, day);
            if self.data.entry.home_labor_grants.read(key).is_none() {
                let grant = self.grant_reward(home, actor, progress.completed_level, context);
                crate::logic::entry::record_labor_grant(day, grant);
                super::grant_daily_fragment_drip(game_id, actor, day, context.timestamp);
            }
            if crate::logic::banes::won(home, day) && self.data.banes.bonus_grants.read(key).is_none() {
                let grant = self.grant_reward(home, actor, progress.completed_level, context);
                self.record_bane_grant(day, grant);
            }
        }
    }

    #[generate_trait]
    pub impl InternalImpl<TContractState, +HasComponent<TContractState>> of InternalTrait<TContractState> {
        fn record_bane_grant(ref self: ComponentState<TContractState>, day: u64, grant: crate::entry::LaborGrant) {
            self.data.banes.bonus_grants.write((grant.game_id, grant.home, day), Some((grant.amount, grant.essence)));
            self
                .emit(
                    crate::events::RowSet {
                        version: 1,
                        model: 'BaneGrant',
                        keys: array![grant.game_id.into(), grant.home.into(), day.into()].span(),
                        values: array![grant.account.into(), grant.amount.into(), grant.essence.into()].span(),
                    },
                );
        }

        fn grant_reward(
            ref self: ComponentState<TContractState>,
            home: ResourceKey,
            actor: starknet::ContractAddress,
            level: u8,
            context: crate::commands::ExecutionContext,
        ) -> crate::entry::LaborGrant {
            let (labor, essence) = super::reward(super::quest_bonus(home, actor, context.timestamp), level);
            let resources = IResourceOperationsLibraryDispatcher {
                class_hash: crate::logic::release::class_of(home.game_id, crate::slots::RESOURCES),
            };
            let resource_context = crate::commands::resource_context(context);
            let amount = resources
                .grant_resource(
                    home,
                    crate::resources::LABOR,
                    labor * crate::rules::RESOURCE_PRECISION,
                    context.timestamp,
                    resource_context,
                );
            let essence = resources
                .grant_resource(
                    home,
                    crate::resources::ESSENCE,
                    essence * crate::rules::RESOURCE_PRECISION,
                    context.timestamp,
                    resource_context,
                );
            crate::entry::LaborGrant { game_id: home.game_id, account: actor, home: home.entity_id, amount, essence }
        }

        fn complete_upgrade(ref self: ComponentState<TContractState>, home: ResourceKey, day: u64, level: u8) {
            if crate::logic::banes::quest_kind(home, day) != crate::quests::UPGRADE
                || super::read(home, day).completed_level != 0 {
                return;
            }
            let upgraded = super::upgrade_day(home);
            assert!(
                upgraded.is_some() && crate::quests::upgraded_lately(upgraded.unwrap(), day),
                "daily quest is unfinished",
            );
            self.write_progress(home, day, QuestProgress { progress: 1, completed_level: level });
        }

        fn write_upgrade_day(ref self: ComponentState<TContractState>, home: ResourceKey, day: u64) {
            if super::upgrade_day(home) == Some(day) {
                return;
            }
            self.data.quests.upgrade_days.write((home.game_id, home.entity_id), Some(day));
            self
                .emit(
                    crate::events::RowSet {
                        version: 1,
                        model: 'QuestUpgrade',
                        keys: array![home.game_id.into(), home.entity_id.into()].span(),
                        values: array![day.into()].span(),
                    },
                );
        }

        fn write_progress(
            ref self: ComponentState<TContractState>, home: ResourceKey, day: u64, progress: QuestProgress,
        ) {
            self
                .data
                .quests
                .progress
                .write((home.game_id, home.entity_id, day), (progress.progress, progress.completed_level));
            self
                .emit(
                    crate::events::RowSet {
                        version: 1,
                        model: 'QuestProgress',
                        keys: array![home.game_id.into(), home.entity_id.into(), day.into()].span(),
                        values: array![progress.progress.into(), progress.completed_level.into()].span(),
                    },
                );
            if progress.completed_level != 0 {
                crate::logic::achievements::quest_done(home);
            }
        }
    }
}
