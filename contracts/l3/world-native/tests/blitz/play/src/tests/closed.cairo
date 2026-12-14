use super::play_fixture::encode;

#[test]
fn a_blitz_game_refuses_a_command_of_the_season_alone() {
    let (deployment, game_id) = super::fixture::blitz_game();
    let quest = crate::quests::ClaimDailyQuest { home: 1, day: 0 };
    super::assert_entry_refusal(
        deployment, game_id, 1, encode(super::Command::ClaimDailyQuest(quest)), "command disabled",
    );
}

#[test]
fn a_blitz_game_refuses_what_its_roster_and_map_leave_no_use_for() {
    let (deployment, game_id) = super::fixture::blitz_game();
    let season = crate::realms::SettleSeason { selected_realm: Option::None, order: None };
    let portal = crate::commands::ToggleAlternate { explorer_id: 1, spire_direction: 0 };
    let relic = crate::relics::ApplyRelic {
        entity_id: 1, kind: crate::army_relics::RelicKind::Blade, expected_rank: 1,
    };
    let building = crate::buildings::CreateBuilding {
        structure_id: 1, directions: array![0].span(), category: 37, use_simple: true,
    };
    let place = crate::buildings::ChangeBuilding {
        structure_id: 1, coord: crate::troops::Coord { alt: false, x: 11, y: 10 },
    };
    let refill = crate::production::RefillProduction {
        structure_id: 1, resource_types: array![26].span(), amounts: array![1].span(),
    };
    let sent = crate::resources::ResourceTransfer {
        from_entity_id: 1,
        to_entity_id: 2,
        resources: array![crate::resources::ResourceAmount { resource_type: 3, amount: 1 }].span(),
    };
    let arrival = crate::arrivals::OffloadArrival { entity_id: 1, day: 0, slot: 0, resource_count: 1 };
    let closed = array![
        super::Command::ReceiveVillageArmy(1), super::Command::ApplyRelic(relic), super::Command::ProvisionRealm(1),
        super::Command::ProvisionAndUpgradeRealm(1), super::Command::SettleSeason(season),
        super::Command::ToggleAlternate(portal), super::Command::CreateBuilding(building),
        super::Command::PauseBuildingProduction(place), super::Command::ResumeBuildingProduction(place),
        super::Command::BurnResourceForResourceProduction(refill), super::Command::SendResources(sent),
        super::Command::OffloadArrival(arrival),
    ];
    for command in closed {
        super::assert_entry_refusal(deployment, game_id, 1, encode(command), "command disabled");
    }
}
