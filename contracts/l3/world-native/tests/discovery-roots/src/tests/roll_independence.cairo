pub use world_test_support::tests::roll_independence::*;

const NO_GAME: u32 = 99;
const FRESH_WORLD_ROOTS: u64 = 2;

fn typed_commands() -> Array<Command> {
    array![
        Command::BuySeal(()), Command::BuyGiftSeal(()),
        Command::BuyItem(
            crate::fragments::BuyItem { item_kind: crate::fragments::ShopItemKind::StaminaRefill, quantity: 1 },
        ),
        Command::UseItem(
            crate::fragments::UseItem { item_kind: crate::fragments::ShopItemKind::StaminaRefill, explorer_id: 999999 },
        ),
        Command::ChooseOath(
            crate::oaths::ChooseOath { explorer_id: 999999, expected_pick: 571, oath: None, replace: None },
        ),
        Command::RerollOath(crate::oaths::RerollOath { explorer_id: 999999, expected_pick: 571, index: 0 }),
        Command::ClaimDailyQuest(crate::quests::ClaimDailyQuest { home: 999999, day: 0 }),
        Command::CreateExplorer(
            crate::commands::CreateExplorer {
                slot: 0, structure_id: 999999, category: 0, tier: 0, amount: 1, direction: 0,
            },
        ),
        Command::Explore(crate::commands::Explore { explorer_id: 999999, direction: 0 }),
        Command::Battle(
            crate::combat_actions::AttackExplorer {
                attacker_id: 999999,
                defender_id: 999999,
                steal_resources: array![crate::resources::ResourceAmount { resource_type: 1, amount: 1 }].span(),
            },
        ),
        Command::Move(crate::commands::Move { explorer_id: 999999, directions: array![0_u8].span() }),
        Command::ToggleAlternate(crate::commands::ToggleAlternate { explorer_id: 999999, spire_direction: 0 }),
        Command::LevelUp(999999), Command::ProvisionRealm(999999),
        Command::SettleSeason(crate::realms::SettleSeason { selected_realm: None, order: None }),
        Command::SettleVillage(crate::village::SettleVillage { pass_id: 1, connected_realm_entity_id: 999999 }),
        Command::ReceiveVillageArmy(999999),
        Command::BurnStructureResources(
            crate::resources::ResourceBurn {
                entity_id: 999999,
                resources: array![crate::resources::ResourceAmount { resource_type: 1, amount: 1 }].span(),
            },
        ),
        Command::TransferExplorerResources(
            crate::resources::ResourceTransfer {
                from_entity_id: 999999,
                to_entity_id: 999999,
                resources: array![crate::resources::ResourceAmount { resource_type: 1, amount: 1 }].span(),
            },
        ),
        Command::OffloadArrival(
            crate::arrivals::OffloadArrival { entity_id: 999999, day: 0, slot: 0, resource_count: 1 },
        ),
        Command::SendResources(
            crate::resources::ResourceTransfer {
                from_entity_id: 999999,
                to_entity_id: 999999,
                resources: array![crate::resources::ResourceAmount { resource_type: 1, amount: 1 }].span(),
            },
        ),
        Command::TransferExplorerResourcesToStructure(
            crate::resources::ResourceTransfer {
                from_entity_id: 999999,
                to_entity_id: 999999,
                resources: array![crate::resources::ResourceAmount { resource_type: 1, amount: 1 }].span(),
            },
        ),
        Command::BurnResourceForResourceProduction(
            crate::production::RefillProduction {
                structure_id: 999999, resource_types: array![1_u8].span(), amounts: array![1_u128].span(),
            },
        ),
        Command::CreateBuilding(
            crate::buildings::CreateBuilding {
                structure_id: 999999, directions: array![0_u8].span(), category: 0, use_simple: false, facing: 0,
            },
        ),
        Command::DestroyBuilding(
            crate::buildings::ChangeBuilding {
                structure_id: 999999, coord: crate::troops::Coord { alt: false, x: 2000000, y: 2000000 },
            },
        ),
        Command::PauseBuildingProduction(
            crate::buildings::ChangeBuilding {
                structure_id: 999999, coord: crate::troops::Coord { alt: false, x: 2000000, y: 2000000 },
            },
        ),
        Command::ResumeBuildingProduction(
            crate::buildings::ChangeBuilding {
                structure_id: 999999, coord: crate::troops::Coord { alt: false, x: 2000000, y: 2000000 },
            },
        ),
        Command::BattleGuard(crate::commands::Battle { attacker_id: 999999, defender_id: 999999 }),
        Command::ApplyRelic(
            crate::relics::ApplyRelic {
                entity_id: 999999, kind: crate::army_relics::RelicKind::Blade, expected_rank: 1,
            },
        ),
        Command::CreateGuild(crate::guilds::CreateGuild { owned_structure_id: 999999, public: false, name: 'route' }),
        Command::JoinGuild(crate::guilds::JoinGuild { owned_structure_id: 999999, guild_id: 999.try_into().unwrap() }),
        Command::LeaveGuild,
        Command::SetGuildWhitelist(
            crate::guilds::SetWhitelist { player: 999.try_into().unwrap(), owned_structure_id: 999999, allowed: false },
        ),
        Command::RemoveGuildMember(999.try_into().unwrap()), Command::MarkGameSettled,
        Command::ManageTroops(
            crate::troop_management::ManageTroops::RecruitGuard(
                crate::troop_management::RecruitGuard {
                    guard: crate::troop_management::GuardSlot { structure_id: 999999, slot: 0 },
                    category: crate::troops::TroopType::Knight,
                    tier: crate::troops::TroopTier::T1,
                    amount: 1,
                },
            ),
        ),
        Command::GuardAttack(
            crate::combat_actions::GuardAttack {
                guard: crate::troop_management::GuardSlot { structure_id: 999999, slot: 0 }, explorer_id: 999999,
            },
        ),
        Command::ProvisionAndUpgradeRealm(999999),
        Command::SetEntityName(crate::names::SetEntityName { entity_id: 999999, name: 'route' }),
        Command::EnterDepth(crate::commands::EnterDepth { explorer_id: 999999, depth: 0 }),
        Command::Research(crate::research::Research { structure_id: 999999, row: 0, troop: 0 }),
        Command::InteractSite(
            crate::relics::InteractSite {
                explorer_id: 999999, coord: crate::troops::Coord { alt: false, x: 2000000, y: 2000000 },
            },
        ),
        Command::SetRealmSkin(crate::names::SetRealmSkin { entity_id: 999999, family: crate::names::BASE_REALM_SKIN }),
        Command::HousePet(crate::pets::HousePet { structure_id: 999999, pet_id: 571, pasture: None }),
        Command::CatchFish(
            crate::fishing::CatchFish { structure_id: 999999, pond: crate::troops::Coord { alt: false, x: 11, y: 10 } },
        ),
        Command::KeepFish(
            crate::fishing::KeepFish {
                structure_id: 999999, pond: crate::troops::Coord { alt: false, x: 11, y: 10 }, room: 0,
            },
        ),
    ]
}

#[test_case(name: "route_00_roots_00_07", 0, 0)]
#[test_case(name: "route_00_roots_08_15", 0, 8)]
#[test_case(name: "route_00_roots_16_23", 0, 16)]
#[test_case(name: "route_00_roots_24_31", 0, 24)]
#[test_case(name: "route_01_roots_00_07", 1, 0)]
#[test_case(name: "route_01_roots_08_15", 1, 8)]
#[test_case(name: "route_01_roots_16_23", 1, 16)]
#[test_case(name: "route_01_roots_24_31", 1, 24)]
#[test_case(name: "route_02_roots_00_07", 2, 0)]
#[test_case(name: "route_02_roots_08_15", 2, 8)]
#[test_case(name: "route_02_roots_16_23", 2, 16)]
#[test_case(name: "route_02_roots_24_31", 2, 24)]
#[test_case(name: "route_03_roots_00_07", 3, 0)]
#[test_case(name: "route_03_roots_08_15", 3, 8)]
#[test_case(name: "route_03_roots_16_23", 3, 16)]
#[test_case(name: "route_03_roots_24_31", 3, 24)]
#[test_case(name: "route_04_roots_00_07", 4, 0)]
#[test_case(name: "route_04_roots_08_15", 4, 8)]
#[test_case(name: "route_04_roots_16_23", 4, 16)]
#[test_case(name: "route_04_roots_24_31", 4, 24)]
#[test_case(name: "route_05_roots_00_07", 5, 0)]
#[test_case(name: "route_05_roots_08_15", 5, 8)]
#[test_case(name: "route_05_roots_16_23", 5, 16)]
#[test_case(name: "route_05_roots_24_31", 5, 24)]
#[test_case(name: "route_06_roots_00_07", 6, 0)]
#[test_case(name: "route_06_roots_08_15", 6, 8)]
#[test_case(name: "route_06_roots_16_23", 6, 16)]
#[test_case(name: "route_06_roots_24_31", 6, 24)]
#[test_case(name: "route_07_roots_00_07", 7, 0)]
#[test_case(name: "route_07_roots_08_15", 7, 8)]
#[test_case(name: "route_07_roots_16_23", 7, 16)]
#[test_case(name: "route_07_roots_24_31", 7, 24)]
#[test_case(name: "route_08_roots_00_07", 8, 0)]
#[test_case(name: "route_08_roots_08_15", 8, 8)]
#[test_case(name: "route_08_roots_16_23", 8, 16)]
#[test_case(name: "route_08_roots_24_31", 8, 24)]
#[test_case(name: "route_09_roots_00_07", 9, 0)]
#[test_case(name: "route_09_roots_08_15", 9, 8)]
#[test_case(name: "route_09_roots_16_23", 9, 16)]
#[test_case(name: "route_09_roots_24_31", 9, 24)]
#[test_case(name: "route_10_roots_00_07", 10, 0)]
#[test_case(name: "route_10_roots_08_15", 10, 8)]
#[test_case(name: "route_10_roots_16_23", 10, 16)]
#[test_case(name: "route_10_roots_24_31", 10, 24)]
#[test_case(name: "route_11_roots_00_07", 11, 0)]
#[test_case(name: "route_11_roots_08_15", 11, 8)]
#[test_case(name: "route_11_roots_16_23", 11, 16)]
#[test_case(name: "route_11_roots_24_31", 11, 24)]
#[test_case(name: "route_12_roots_00_07", 12, 0)]
#[test_case(name: "route_12_roots_08_15", 12, 8)]
#[test_case(name: "route_12_roots_16_23", 12, 16)]
#[test_case(name: "route_12_roots_24_31", 12, 24)]
#[test_case(name: "route_13_roots_00_07", 13, 0)]
#[test_case(name: "route_13_roots_08_15", 13, 8)]
#[test_case(name: "route_13_roots_16_23", 13, 16)]
#[test_case(name: "route_13_roots_24_31", 13, 24)]
#[test_case(name: "route_14_roots_00_07", 14, 0)]
#[test_case(name: "route_14_roots_08_15", 14, 8)]
#[test_case(name: "route_14_roots_16_23", 14, 16)]
#[test_case(name: "route_14_roots_24_31", 14, 24)]
#[test_case(name: "route_15_roots_00_07", 15, 0)]
#[test_case(name: "route_15_roots_08_15", 15, 8)]
#[test_case(name: "route_15_roots_16_23", 15, 16)]
#[test_case(name: "route_15_roots_24_31", 15, 24)]
#[test_case(name: "route_16_roots_00_07", 16, 0)]
#[test_case(name: "route_16_roots_08_15", 16, 8)]
#[test_case(name: "route_16_roots_16_23", 16, 16)]
#[test_case(name: "route_16_roots_24_31", 16, 24)]
#[test_case(name: "route_17_roots_00_07", 17, 0)]
#[test_case(name: "route_17_roots_08_15", 17, 8)]
#[test_case(name: "route_17_roots_16_23", 17, 16)]
#[test_case(name: "route_17_roots_24_31", 17, 24)]
#[test_case(name: "route_18_roots_00_07", 18, 0)]
#[test_case(name: "route_18_roots_08_15", 18, 8)]
#[test_case(name: "route_18_roots_16_23", 18, 16)]
#[test_case(name: "route_18_roots_24_31", 18, 24)]
#[test_case(name: "route_19_roots_00_07", 19, 0)]
#[test_case(name: "route_19_roots_08_15", 19, 8)]
#[test_case(name: "route_19_roots_16_23", 19, 16)]
#[test_case(name: "route_19_roots_24_31", 19, 24)]
#[test_case(name: "route_20_roots_00_07", 20, 0)]
#[test_case(name: "route_20_roots_08_15", 20, 8)]
#[test_case(name: "route_20_roots_16_23", 20, 16)]
#[test_case(name: "route_20_roots_24_31", 20, 24)]
#[test_case(name: "route_21_roots_00_07", 21, 0)]
#[test_case(name: "route_21_roots_08_15", 21, 8)]
#[test_case(name: "route_21_roots_16_23", 21, 16)]
#[test_case(name: "route_21_roots_24_31", 21, 24)]
#[test_case(name: "route_22_roots_00_07", 22, 0)]
#[test_case(name: "route_22_roots_08_15", 22, 8)]
#[test_case(name: "route_22_roots_16_23", 22, 16)]
#[test_case(name: "route_22_roots_24_31", 22, 24)]
#[test_case(name: "route_23_roots_00_07", 23, 0)]
#[test_case(name: "route_23_roots_08_15", 23, 8)]
#[test_case(name: "route_23_roots_16_23", 23, 16)]
#[test_case(name: "route_23_roots_24_31", 23, 24)]
#[test_case(name: "route_24_roots_00_07", 24, 0)]
#[test_case(name: "route_24_roots_08_15", 24, 8)]
#[test_case(name: "route_24_roots_16_23", 24, 16)]
#[test_case(name: "route_24_roots_24_31", 24, 24)]
#[test_case(name: "route_25_roots_00_07", 25, 0)]
#[test_case(name: "route_25_roots_08_15", 25, 8)]
#[test_case(name: "route_25_roots_16_23", 25, 16)]
#[test_case(name: "route_25_roots_24_31", 25, 24)]
#[test_case(name: "route_26_roots_00_07", 26, 0)]
#[test_case(name: "route_26_roots_08_15", 26, 8)]
#[test_case(name: "route_26_roots_16_23", 26, 16)]
#[test_case(name: "route_26_roots_24_31", 26, 24)]
#[test_case(name: "route_27_roots_00_07", 27, 0)]
#[test_case(name: "route_27_roots_08_15", 27, 8)]
#[test_case(name: "route_27_roots_16_23", 27, 16)]
#[test_case(name: "route_27_roots_24_31", 27, 24)]
#[test_case(name: "route_28_roots_00_07", 28, 0)]
#[test_case(name: "route_28_roots_08_15", 28, 8)]
#[test_case(name: "route_28_roots_16_23", 28, 16)]
#[test_case(name: "route_28_roots_24_31", 28, 24)]
#[test_case(name: "route_29_roots_00_07", 29, 0)]
#[test_case(name: "route_29_roots_08_15", 29, 8)]
#[test_case(name: "route_29_roots_16_23", 29, 16)]
#[test_case(name: "route_29_roots_24_31", 29, 24)]
#[test_case(name: "route_30_roots_00_07", 30, 0)]
#[test_case(name: "route_30_roots_08_15", 30, 8)]
#[test_case(name: "route_30_roots_16_23", 30, 16)]
#[test_case(name: "route_30_roots_24_31", 30, 24)]
#[test_case(name: "route_31_roots_00_07", 31, 0)]
#[test_case(name: "route_31_roots_08_15", 31, 8)]
#[test_case(name: "route_31_roots_16_23", 31, 16)]
#[test_case(name: "route_31_roots_24_31", 31, 24)]
#[test_case(name: "route_32_roots_00_07", 32, 0)]
#[test_case(name: "route_32_roots_08_15", 32, 8)]
#[test_case(name: "route_32_roots_16_23", 32, 16)]
#[test_case(name: "route_32_roots_24_31", 32, 24)]
#[test_case(name: "route_33_roots_00_07", 33, 0)]
#[test_case(name: "route_33_roots_08_15", 33, 8)]
#[test_case(name: "route_33_roots_16_23", 33, 16)]
#[test_case(name: "route_33_roots_24_31", 33, 24)]
#[test_case(name: "route_34_roots_00_07", 34, 0)]
#[test_case(name: "route_34_roots_08_15", 34, 8)]
#[test_case(name: "route_34_roots_16_23", 34, 16)]
#[test_case(name: "route_34_roots_24_31", 34, 24)]
#[test_case(name: "route_35_roots_00_07", 35, 0)]
#[test_case(name: "route_35_roots_08_15", 35, 8)]
#[test_case(name: "route_35_roots_16_23", 35, 16)]
#[test_case(name: "route_35_roots_24_31", 35, 24)]
#[test_case(name: "route_36_roots_00_07", 36, 0)]
#[test_case(name: "route_36_roots_08_15", 36, 8)]
#[test_case(name: "route_36_roots_16_23", 36, 16)]
#[test_case(name: "route_36_roots_24_31", 36, 24)]
#[test_case(name: "route_37_roots_00_07", 37, 0)]
#[test_case(name: "route_37_roots_08_15", 37, 8)]
#[test_case(name: "route_37_roots_16_23", 37, 16)]
#[test_case(name: "route_37_roots_24_31", 37, 24)]
#[test_case(name: "route_38_roots_00_07", 38, 0)]
#[test_case(name: "route_38_roots_08_15", 38, 8)]
#[test_case(name: "route_38_roots_16_23", 38, 16)]
#[test_case(name: "route_38_roots_24_31", 38, 24)]
#[test_case(name: "route_39_roots_00_07", 39, 0)]
#[test_case(name: "route_39_roots_08_15", 39, 8)]
#[test_case(name: "route_39_roots_16_23", 39, 16)]
#[test_case(name: "route_39_roots_24_31", 39, 24)]
#[test_case(name: "route_40_roots_00_07", 40, 0)]
#[test_case(name: "route_40_roots_08_15", 40, 8)]
#[test_case(name: "route_40_roots_16_23", 40, 16)]
#[test_case(name: "route_40_roots_24_31", 40, 24)]
#[test_case(name: "route_41_roots_00_07", 41, 0)]
#[test_case(name: "route_41_roots_08_15", 41, 8)]
#[test_case(name: "route_41_roots_16_23", 41, 16)]
#[test_case(name: "route_41_roots_24_31", 41, 24)]
#[test_case(name: "route_42_roots_00_07", 42, 0)]
#[test_case(name: "route_42_roots_08_15", 42, 8)]
#[test_case(name: "route_42_roots_16_23", 42, 16)]
#[test_case(name: "route_42_roots_24_31", 42, 24)]
#[test_case(name: "route_43_roots_00_07", 43, 0)]
#[test_case(name: "route_43_roots_08_15", 43, 8)]
#[test_case(name: "route_43_roots_16_23", 43, 16)]
#[test_case(name: "route_43_roots_24_31", 43, 24)]
#[test_case(name: "route_44_roots_00_07", 44, 0)]
#[test_case(name: "route_44_roots_08_15", 44, 8)]
#[test_case(name: "route_44_roots_16_23", 44, 16)]
#[test_case(name: "route_44_roots_24_31", 44, 24)]
#[test_case(name: "route_45_roots_00_07", 45, 0)]
#[test_case(name: "route_45_roots_08_15", 45, 8)]
#[test_case(name: "route_45_roots_16_23", 45, 16)]
#[test_case(name: "route_45_roots_24_31", 45, 24)]
#[feature("safe_dispatcher")]
fn all_typed_entry_refusals_are_root_independent(index: u32, start: u64) {
    let commands = typed_commands();
    assert_eq!(commands.len(), routes());
    let command = *commands.at(index);
    assert_route(command, index);
    let mut expected = None;
    assert!(start + 8 <= ROOTS);
    let d = fresh_world();
    for sample in 0_u64..9 {
        let root = if sample == 0 {
            0
        } else {
            start + sample - 1
        };
        let before = play_fixture::gameplay_snapshot(d.games);
        let release = play_fixture::pins(d.games, 1);
        play_fixture::caller(d.games, d.actor, play_fixture::FIXTURE_START);
        let mut spy = snforge_std::spy_events();
        let error = IPlayFixtureSafeDispatcher { contract_address: d.games }
            .play_with_root(NO_GAME, release, play_fixture::encode(command), root.into())
            .unwrap_err();
        if let Some(previous) = expected {
            assert_eq!(error.span(), previous);
        }
        expected = Some(error.span());
        assert_eq!(play_fixture::gameplay_snapshot(d.games), before);
        assert!(spy.get_events().emitted_by(d.games).events.is_empty());
    }
}

#[test_case(name: "route_00_roots_00_07", 0, 0)]
#[test_case(name: "route_00_roots_08_15", 0, 8)]
#[test_case(name: "route_00_roots_16_23", 0, 16)]
#[test_case(name: "route_00_roots_24_31", 0, 24)]
#[test_case(name: "route_01_roots_00_07", 1, 0)]
#[test_case(name: "route_01_roots_08_15", 1, 8)]
#[test_case(name: "route_01_roots_16_23", 1, 16)]
#[test_case(name: "route_01_roots_24_31", 1, 24)]
#[test_case(name: "route_02_roots_00_07", 2, 0)]
#[test_case(name: "route_02_roots_08_15", 2, 8)]
#[test_case(name: "route_02_roots_16_23", 2, 16)]
#[test_case(name: "route_02_roots_24_31", 2, 24)]
#[test_case(name: "route_03_roots_00_07", 3, 0)]
#[test_case(name: "route_03_roots_08_15", 3, 8)]
#[test_case(name: "route_03_roots_16_23", 3, 16)]
#[test_case(name: "route_03_roots_24_31", 3, 24)]
#[test_case(name: "route_04_roots_00_07", 4, 0)]
#[test_case(name: "route_04_roots_08_15", 4, 8)]
#[test_case(name: "route_04_roots_16_23", 4, 16)]
#[test_case(name: "route_04_roots_24_31", 4, 24)]
#[test_case(name: "route_05_roots_00_07", 5, 0)]
#[test_case(name: "route_05_roots_08_15", 5, 8)]
#[test_case(name: "route_05_roots_16_23", 5, 16)]
#[test_case(name: "route_05_roots_24_31", 5, 24)]
#[test_case(name: "route_06_roots_00_07", 6, 0)]
#[test_case(name: "route_06_roots_08_15", 6, 8)]
#[test_case(name: "route_06_roots_16_23", 6, 16)]
#[test_case(name: "route_06_roots_24_31", 6, 24)]
#[test_case(name: "route_07_roots_00_07", 7, 0)]
#[test_case(name: "route_07_roots_08_15", 7, 8)]
#[test_case(name: "route_07_roots_16_23", 7, 16)]
#[test_case(name: "route_07_roots_24_31", 7, 24)]
#[test_case(name: "route_08_roots_00_07", 8, 0)]
#[test_case(name: "route_08_roots_08_15", 8, 8)]
#[test_case(name: "route_08_roots_16_23", 8, 16)]
#[test_case(name: "route_08_roots_24_31", 8, 24)]
#[test_case(name: "route_09_roots_00_07", 9, 0)]
#[test_case(name: "route_09_roots_08_15", 9, 8)]
#[test_case(name: "route_09_roots_16_23", 9, 16)]
#[test_case(name: "route_09_roots_24_31", 9, 24)]
#[test_case(name: "route_10_roots_00_07", 10, 0)]
#[test_case(name: "route_10_roots_08_15", 10, 8)]
#[test_case(name: "route_10_roots_16_23", 10, 16)]
#[test_case(name: "route_10_roots_24_31", 10, 24)]
#[test_case(name: "route_11_roots_00_07", 11, 0)]
#[test_case(name: "route_11_roots_08_15", 11, 8)]
#[test_case(name: "route_11_roots_16_23", 11, 16)]
#[test_case(name: "route_11_roots_24_31", 11, 24)]
#[test_case(name: "route_12_roots_00_07", 12, 0)]
#[test_case(name: "route_12_roots_08_15", 12, 8)]
#[test_case(name: "route_12_roots_16_23", 12, 16)]
#[test_case(name: "route_12_roots_24_31", 12, 24)]
#[test_case(name: "route_13_roots_00_07", 13, 0)]
#[test_case(name: "route_13_roots_08_15", 13, 8)]
#[test_case(name: "route_13_roots_16_23", 13, 16)]
#[test_case(name: "route_13_roots_24_31", 13, 24)]
#[test_case(name: "route_14_roots_00_07", 14, 0)]
#[test_case(name: "route_14_roots_08_15", 14, 8)]
#[test_case(name: "route_14_roots_16_23", 14, 16)]
#[test_case(name: "route_14_roots_24_31", 14, 24)]
#[test_case(name: "route_15_roots_00_07", 15, 0)]
#[test_case(name: "route_15_roots_08_15", 15, 8)]
#[test_case(name: "route_15_roots_16_23", 15, 16)]
#[test_case(name: "route_15_roots_24_31", 15, 24)]
#[test_case(name: "route_16_roots_00_07", 16, 0)]
#[test_case(name: "route_16_roots_08_15", 16, 8)]
#[test_case(name: "route_16_roots_16_23", 16, 16)]
#[test_case(name: "route_16_roots_24_31", 16, 24)]
#[test_case(name: "route_17_roots_00_07", 17, 0)]
#[test_case(name: "route_17_roots_08_15", 17, 8)]
#[test_case(name: "route_17_roots_16_23", 17, 16)]
#[test_case(name: "route_17_roots_24_31", 17, 24)]
#[test_case(name: "route_18_roots_00_07", 18, 0)]
#[test_case(name: "route_18_roots_08_15", 18, 8)]
#[test_case(name: "route_18_roots_16_23", 18, 16)]
#[test_case(name: "route_18_roots_24_31", 18, 24)]
#[test_case(name: "route_19_roots_00_07", 19, 0)]
#[test_case(name: "route_19_roots_08_15", 19, 8)]
#[test_case(name: "route_19_roots_16_23", 19, 16)]
#[test_case(name: "route_19_roots_24_31", 19, 24)]
#[test_case(name: "route_20_roots_00_07", 20, 0)]
#[test_case(name: "route_20_roots_08_15", 20, 8)]
#[test_case(name: "route_20_roots_16_23", 20, 16)]
#[test_case(name: "route_20_roots_24_31", 20, 24)]
#[test_case(name: "route_21_roots_00_07", 21, 0)]
#[test_case(name: "route_21_roots_08_15", 21, 8)]
#[test_case(name: "route_21_roots_16_23", 21, 16)]
#[test_case(name: "route_21_roots_24_31", 21, 24)]
#[test_case(name: "route_22_roots_00_07", 22, 0)]
#[test_case(name: "route_22_roots_08_15", 22, 8)]
#[test_case(name: "route_22_roots_16_23", 22, 16)]
#[test_case(name: "route_22_roots_24_31", 22, 24)]
#[test_case(name: "route_23_roots_00_07", 23, 0)]
#[test_case(name: "route_23_roots_08_15", 23, 8)]
#[test_case(name: "route_23_roots_16_23", 23, 16)]
#[test_case(name: "route_23_roots_24_31", 23, 24)]
#[test_case(name: "route_24_roots_00_07", 24, 0)]
#[test_case(name: "route_24_roots_08_15", 24, 8)]
#[test_case(name: "route_24_roots_16_23", 24, 16)]
#[test_case(name: "route_24_roots_24_31", 24, 24)]
#[test_case(name: "route_25_roots_00_07", 25, 0)]
#[test_case(name: "route_25_roots_08_15", 25, 8)]
#[test_case(name: "route_25_roots_16_23", 25, 16)]
#[test_case(name: "route_25_roots_24_31", 25, 24)]
#[test_case(name: "route_26_roots_00_07", 26, 0)]
#[test_case(name: "route_26_roots_08_15", 26, 8)]
#[test_case(name: "route_26_roots_16_23", 26, 16)]
#[test_case(name: "route_26_roots_24_31", 26, 24)]
#[test_case(name: "route_27_roots_00_07", 27, 0)]
#[test_case(name: "route_27_roots_08_15", 27, 8)]
#[test_case(name: "route_27_roots_16_23", 27, 16)]
#[test_case(name: "route_27_roots_24_31", 27, 24)]
#[test_case(name: "route_28_roots_00_07", 28, 0)]
#[test_case(name: "route_28_roots_08_15", 28, 8)]
#[test_case(name: "route_28_roots_16_23", 28, 16)]
#[test_case(name: "route_28_roots_24_31", 28, 24)]
#[test_case(name: "route_29_roots_00_07", 29, 0)]
#[test_case(name: "route_29_roots_08_15", 29, 8)]
#[test_case(name: "route_29_roots_16_23", 29, 16)]
#[test_case(name: "route_29_roots_24_31", 29, 24)]
#[test_case(name: "route_30_roots_00_07", 30, 0)]
#[test_case(name: "route_30_roots_08_15", 30, 8)]
#[test_case(name: "route_30_roots_16_23", 30, 16)]
#[test_case(name: "route_30_roots_24_31", 30, 24)]
#[test_case(name: "route_31_roots_00_07", 31, 0)]
#[test_case(name: "route_31_roots_08_15", 31, 8)]
#[test_case(name: "route_31_roots_16_23", 31, 16)]
#[test_case(name: "route_31_roots_24_31", 31, 24)]
#[test_case(name: "route_32_roots_00_07", 32, 0)]
#[test_case(name: "route_32_roots_08_15", 32, 8)]
#[test_case(name: "route_32_roots_16_23", 32, 16)]
#[test_case(name: "route_32_roots_24_31", 32, 24)]
#[test_case(name: "route_33_roots_00_07", 33, 0)]
#[test_case(name: "route_33_roots_08_15", 33, 8)]
#[test_case(name: "route_33_roots_16_23", 33, 16)]
#[test_case(name: "route_33_roots_24_31", 33, 24)]
#[test_case(name: "route_34_roots_00_07", 34, 0)]
#[test_case(name: "route_34_roots_08_15", 34, 8)]
#[test_case(name: "route_34_roots_16_23", 34, 16)]
#[test_case(name: "route_34_roots_24_31", 34, 24)]
#[test_case(name: "route_35_roots_00_07", 35, 0)]
#[test_case(name: "route_35_roots_08_15", 35, 8)]
#[test_case(name: "route_35_roots_16_23", 35, 16)]
#[test_case(name: "route_35_roots_24_31", 35, 24)]
#[test_case(name: "route_36_roots_00_07", 36, 0)]
#[test_case(name: "route_36_roots_08_15", 36, 8)]
#[test_case(name: "route_36_roots_16_23", 36, 16)]
#[test_case(name: "route_36_roots_24_31", 36, 24)]
#[test_case(name: "route_37_roots_00_07", 37, 0)]
#[test_case(name: "route_37_roots_08_15", 37, 8)]
#[test_case(name: "route_37_roots_16_23", 37, 16)]
#[test_case(name: "route_37_roots_24_31", 37, 24)]
#[test_case(name: "route_38_roots_00_07", 38, 0)]
#[test_case(name: "route_38_roots_08_15", 38, 8)]
#[test_case(name: "route_38_roots_16_23", 38, 16)]
#[test_case(name: "route_38_roots_24_31", 38, 24)]
#[test_case(name: "route_39_roots_00_07", 39, 0)]
#[test_case(name: "route_39_roots_08_15", 39, 8)]
#[test_case(name: "route_39_roots_16_23", 39, 16)]
#[test_case(name: "route_39_roots_24_31", 39, 24)]
#[test_case(name: "route_40_roots_00_07", 40, 0)]
#[test_case(name: "route_40_roots_08_15", 40, 8)]
#[test_case(name: "route_40_roots_16_23", 40, 16)]
#[test_case(name: "route_40_roots_24_31", 40, 24)]
#[test_case(name: "route_41_roots_00_07", 41, 0)]
#[test_case(name: "route_41_roots_08_15", 41, 8)]
#[test_case(name: "route_41_roots_16_23", 41, 16)]
#[test_case(name: "route_41_roots_24_31", 41, 24)]
#[test_case(name: "route_42_roots_00_07", 42, 0)]
#[test_case(name: "route_42_roots_08_15", 42, 8)]
#[test_case(name: "route_42_roots_16_23", 42, 16)]
#[test_case(name: "route_42_roots_24_31", 42, 24)]
#[test_case(name: "route_43_roots_00_07", 43, 0)]
#[test_case(name: "route_43_roots_08_15", 43, 8)]
#[test_case(name: "route_43_roots_16_23", 43, 16)]
#[test_case(name: "route_43_roots_24_31", 43, 24)]
#[test_case(name: "route_44_roots_00_07", 44, 0)]
#[test_case(name: "route_44_roots_08_15", 44, 8)]
#[test_case(name: "route_44_roots_16_23", 44, 16)]
#[test_case(name: "route_44_roots_24_31", 44, 24)]
#[test_case(name: "route_45_roots_00_07", 45, 0)]
#[test_case(name: "route_45_roots_08_15", 45, 8)]
#[test_case(name: "route_45_roots_16_23", 45, 16)]
#[test_case(name: "route_45_roots_24_31", 45, 24)]
fn all_real_domain_verdicts_are_root_independent(index: u32, start: u64) {
    let commands = typed_commands();
    assert_eq!(commands.len(), routes());
    let command = *commands.at(index);
    assert_route(command, index);
    assert!(start + 8 <= ROOTS);
    let d = fresh_world();
    let action = TestAction { game_id: 1, actor: d.actor, command };
    let expected = verdict(d.games, action, 0, play_fixture::FIXTURE_START);
    assert_ne!(expected, Verdict::Applied, "route {} applies, so its roots need fresh worlds", index);
    let refused = match @expected {
        Verdict::Refused(_) => true,
        _ => false,
    };
    assert_eq!(refused, !release_enables(index), "route {}", index);
    let settled = play_fixture::gameplay_snapshot(d.games);
    for root in start..start + 8 {
        assert_eq!(
            verdict(d.games, action, root.into(), play_fixture::FIXTURE_START),
            expected,
            "route {} root {}",
            index,
            root,
        );
        assert_eq!(play_fixture::gameplay_snapshot(d.games), settled);
    }
}

#[test_case(name: "case_0_roots_00_01", 0, 0)]
#[test_case(name: "case_0_roots_02_03", 0, 2)]
#[test_case(name: "case_0_roots_04_05", 0, 4)]
#[test_case(name: "case_0_roots_06_07", 0, 6)]
#[test_case(name: "case_0_roots_08_09", 0, 8)]
#[test_case(name: "case_0_roots_10_11", 0, 10)]
#[test_case(name: "case_0_roots_12_13", 0, 12)]
#[test_case(name: "case_0_roots_14_15", 0, 14)]
#[test_case(name: "case_0_roots_16_17", 0, 16)]
#[test_case(name: "case_0_roots_18_19", 0, 18)]
#[test_case(name: "case_0_roots_20_21", 0, 20)]
#[test_case(name: "case_0_roots_22_23", 0, 22)]
#[test_case(name: "case_0_roots_24_25", 0, 24)]
#[test_case(name: "case_0_roots_26_27", 0, 26)]
#[test_case(name: "case_0_roots_28_29", 0, 28)]
#[test_case(name: "case_0_roots_30_31", 0, 30)]
#[test_case(name: "case_1_roots_00_01", 1, 0)]
#[test_case(name: "case_1_roots_02_03", 1, 2)]
#[test_case(name: "case_1_roots_04_05", 1, 4)]
#[test_case(name: "case_1_roots_06_07", 1, 6)]
#[test_case(name: "case_1_roots_08_09", 1, 8)]
#[test_case(name: "case_1_roots_10_11", 1, 10)]
#[test_case(name: "case_1_roots_12_13", 1, 12)]
#[test_case(name: "case_1_roots_14_15", 1, 14)]
#[test_case(name: "case_1_roots_16_17", 1, 16)]
#[test_case(name: "case_1_roots_18_19", 1, 18)]
#[test_case(name: "case_1_roots_20_21", 1, 20)]
#[test_case(name: "case_1_roots_22_23", 1, 22)]
#[test_case(name: "case_1_roots_24_25", 1, 24)]
#[test_case(name: "case_1_roots_26_27", 1, 26)]
#[test_case(name: "case_1_roots_28_29", 1, 28)]
#[test_case(name: "case_1_roots_30_31", 1, 30)]
#[test_case(name: "case_3_roots_00_01", 3, 0)]
#[test_case(name: "case_3_roots_02_03", 3, 2)]
#[test_case(name: "case_3_roots_04_05", 3, 4)]
#[test_case(name: "case_3_roots_06_07", 3, 6)]
#[test_case(name: "case_3_roots_08_09", 3, 8)]
#[test_case(name: "case_3_roots_10_11", 3, 10)]
#[test_case(name: "case_3_roots_12_13", 3, 12)]
#[test_case(name: "case_3_roots_14_15", 3, 14)]
#[test_case(name: "case_3_roots_16_17", 3, 16)]
#[test_case(name: "case_3_roots_18_19", 3, 18)]
#[test_case(name: "case_3_roots_20_21", 3, 20)]
#[test_case(name: "case_3_roots_22_23", 3, 22)]
#[test_case(name: "case_3_roots_24_25", 3, 24)]
#[test_case(name: "case_3_roots_26_27", 3, 26)]
#[test_case(name: "case_3_roots_28_29", 3, 28)]
#[test_case(name: "case_3_roots_30_31", 3, 30)]
fn successful_real_draw_paths_stay_applied_across_32_roots(case: u8, start: u64) {
    assert!(start + FRESH_WORLD_ROOTS <= ROOTS);
    for root in start..start + FRESH_WORLD_ROOTS {
        let (d, action, timestamp) = draw_case(case);
        assert_eq!(verdict(d.games, action, root.into(), timestamp), Verdict::Applied, "case {} root {}", case, root);
    }
}

#[test_case(name: "capacity_full_roots_00_01", 0, 0)]
#[test_case(name: "capacity_full_roots_02_03", 0, 2)]
#[test_case(name: "capacity_full_roots_04_05", 0, 4)]
#[test_case(name: "capacity_full_roots_06_07", 0, 6)]
#[test_case(name: "capacity_full_roots_08_09", 0, 8)]
#[test_case(name: "capacity_full_roots_10_11", 0, 10)]
#[test_case(name: "capacity_full_roots_12_13", 0, 12)]
#[test_case(name: "capacity_full_roots_14_15", 0, 14)]
#[test_case(name: "capacity_full_roots_16_17", 0, 16)]
#[test_case(name: "capacity_full_roots_18_19", 0, 18)]
#[test_case(name: "capacity_full_roots_20_21", 0, 20)]
#[test_case(name: "capacity_full_roots_22_23", 0, 22)]
#[test_case(name: "capacity_full_roots_24_25", 0, 24)]
#[test_case(name: "capacity_full_roots_26_27", 0, 26)]
#[test_case(name: "capacity_full_roots_28_29", 0, 28)]
#[test_case(name: "capacity_full_roots_30_31", 0, 30)]
#[test_case(name: "capacity_fractional_roots_00_01", crate::rules::RESOURCE_PRECISION - 1, 0)]
#[test_case(name: "capacity_fractional_roots_02_03", crate::rules::RESOURCE_PRECISION - 1, 2)]
#[test_case(name: "capacity_fractional_roots_04_05", crate::rules::RESOURCE_PRECISION - 1, 4)]
#[test_case(name: "capacity_fractional_roots_06_07", crate::rules::RESOURCE_PRECISION - 1, 6)]
#[test_case(name: "capacity_fractional_roots_08_09", crate::rules::RESOURCE_PRECISION - 1, 8)]
#[test_case(name: "capacity_fractional_roots_10_11", crate::rules::RESOURCE_PRECISION - 1, 10)]
#[test_case(name: "capacity_fractional_roots_12_13", crate::rules::RESOURCE_PRECISION - 1, 12)]
#[test_case(name: "capacity_fractional_roots_14_15", crate::rules::RESOURCE_PRECISION - 1, 14)]
#[test_case(name: "capacity_fractional_roots_16_17", crate::rules::RESOURCE_PRECISION - 1, 16)]
#[test_case(name: "capacity_fractional_roots_18_19", crate::rules::RESOURCE_PRECISION - 1, 18)]
#[test_case(name: "capacity_fractional_roots_20_21", crate::rules::RESOURCE_PRECISION - 1, 20)]
#[test_case(name: "capacity_fractional_roots_22_23", crate::rules::RESOURCE_PRECISION - 1, 22)]
#[test_case(name: "capacity_fractional_roots_24_25", crate::rules::RESOURCE_PRECISION - 1, 24)]
#[test_case(name: "capacity_fractional_roots_26_27", crate::rules::RESOURCE_PRECISION - 1, 26)]
#[test_case(name: "capacity_fractional_roots_28_29", crate::rules::RESOURCE_PRECISION - 1, 28)]
#[test_case(name: "capacity_fractional_roots_30_31", crate::rules::RESOURCE_PRECISION - 1, 30)]
fn real_movement_reward_stays_applied_at_full_and_fractional_stores(capacity: u128, start: u64) {
    assert!(start + FRESH_WORLD_ROOTS <= ROOTS);
    for root in start..start + FRESH_WORLD_ROOTS {
        let (d, action, timestamp) = explorer_case(true);
        snforge_std::interact_with_state(
            d.games,
            || {
                let explorer = crate::logic::troops::explorer(
                    crate::troops::ExplorerKey {
                        game_id: action.game_id,
                        explorer_id: match action.command {
                            Command::Explore(value) => value.explorer_id,
                            _ => panic!("explore fixture required"),
                        },
                    },
                )
                    .unwrap();
                let key = crate::resources::ResourceKey { game_id: action.game_id, entity_id: explorer.owner };
                let mut weight = 0;
                for resource_type in 1_u8..59 {
                    weight += crate::logic::resources::balance(key, resource_type)
                        * crate::logic::resources::rule(resource_type).unit_weight;
                }
                // The fixture normally has unlimited capacity and does not track weight. Reconstruct it before
                // switching to finite stores so spending real wheat and fish cannot underflow the held weight.
                crate::state::write()
                    .resources
                    .weights
                    .write(
                        (action.game_id, explorer.owner),
                        crate::resources::Weight { capacity: weight + capacity, weight },
                    );
            },
        );
        assert!(play_fixture::play(d.games, action, root.into(), timestamp), "capacity {} root {}", capacity, root);
    }
}
