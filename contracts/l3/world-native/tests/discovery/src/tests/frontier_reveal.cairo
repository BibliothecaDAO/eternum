pub use world_test_support::tests::frontier_reveal::*;


#[test]
fn an_empty_tile_pays_a_share_of_the_troops_in_labor_whatever_their_tier_or_boosts() {
    let mut troops = Troops {
        count: 1500 * RESOURCE_PRECISION + RESOURCE_PRECISION / 2, tier: TroopTier::T1, ..Default::default(),
    };
    let paid = crate::resources::ResourceAmount { resource_type: LABOR, amount: 15_005_000_000 };
    assert_eq!(reveal_reward(troops, 1), paid);
    troops.boosts.incr_explore_reward_percent_num = 5000;
    troops.boosts.incr_explore_reward_end_at = 100000;
    troops.boosts.incr_damage_dealt_percent_num = 40;
    troops.tier = TroopTier::T3;
    assert_eq!(reveal_reward(troops, 1), paid);
    troops.count = 25000 * RESOURCE_PRECISION;
    assert_eq!(reveal_reward(troops, 1).amount, 250 * RESOURCE_PRECISION);
    troops.count = 999999999;
    assert_eq!(reveal_reward(troops, 1).amount, 9999999);
}

fn guarded_site(category: u8, initial_guard_count: u128) -> ExpeditionSite {
    ExpeditionSite { category, initial_guard_count, alt: false, col: 1, row: 1, clear: None }
}

#[test]
fn a_herd_a_camp_and_a_rift_pay_the_same_share_of_their_guard_in_each_ring() {
    for layer in 0_u8..3 {
        for ring in 1_u8..5 {
            let rule = crate::logic::expedition_rules::ring_rules(layer, ring);
            let guard = Into::<u32, u128>::into(rule.troops) * RESOURCE_PRECISION;
            for (category, resource_type) in array![
                (BEASTS_CATEGORY, crate::resources::WHEAT), (crate::taxonomy::CAMP_CATEGORY, LABOR),
                (RIFT_CATEGORY, ESSENCE),
            ] {
                let paid = site_reward(category, guarded_site(category, guard), false, rule.pay_percent);
                if layer == 0 {
                    let amount = guard / 100 * rule.pay_percent.into();
                    assert!(amount != 0);
                    assert_eq!(paid, Some(crate::resources::ResourceAmount { resource_type, amount }));
                } else {
                    assert_eq!(paid, None);
                }
            }
        }
    }
}

#[test]
fn a_sites_pay_keeps_the_initial_guards_precision_and_an_oathsworn_pays_nothing() {
    let site = guarded_site(BEASTS_CATEGORY, 1001 * RESOURCE_PRECISION + 1);
    assert_eq!(site_reward(BEASTS_CATEGORY, site, false, 75).unwrap().amount, 750_750_000_000);
    let cleared = ExpeditionSite {
        clear: Some(crate::expeditions::SiteClear { explorer_id: 7, home_id: 1, reward: None }), ..site,
    };
    assert_eq!(site_reward(BEASTS_CATEGORY, cleared, false, 75), site_reward(BEASTS_CATEGORY, site, false, 75));
    assert!(site_reward(BEASTS_CATEGORY, site, true, 75).is_none());
}

#[test]
fn no_guarded_site_can_be_a_ruin() {
    assert!(!crate::expeditions::is_site_category(RUIN_CATEGORY));
    for category in array![crate::taxonomy::CAMP_CATEGORY, RIFT_CATEGORY, BEASTS_CATEGORY] {
        assert!(crate::expeditions::is_site_category(category));
    }
}

#[test]
fn site_payout_counts_all_initial_guard_troops_without_tier_weighting() {
    for tier in array![TroopTier::T1, TroopTier::T2, TroopTier::T3] {
        let entity_id = match tier {
            TroopTier::T1 => 1,
            TroopTier::T2 => 2,
            TroopTier::T3 => 3,
        };
        let key = crate::resources::ResourceKey { game_id: 1, entity_id };
        let guards = array![
            Troops { count: 700 * RESOURCE_PRECISION, tier, ..Default::default() },
            Troops { count: 400 * RESOURCE_PRECISION, tier, ..Default::default() },
        ];
        let coord = crate::troops::Coord { alt: false, x: entity_id.try_into().unwrap(), y: 1 };
        let tile = crate::geometry::tile_key(key.game_id, coord);
        crate::logic::map::MapState::occupy(tile, entity_id, crate::taxonomy::CAMP_OCCUPIER, true);
        create_site_structure(key, crate::taxonomy::CAMP_CATEGORY);
        crate::logic::expeditions::create_site(key, guards.span());
        let site = crate::logic::expeditions::expedition_site(key).unwrap();
        assert_eq!(site.initial_guard_count, 1100 * RESOURCE_PRECISION);
        assert_eq!(
            site_reward(crate::taxonomy::CAMP_CATEGORY, site, false, 75).unwrap().amount, 825 * RESOURCE_PRECISION,
        );
        let receipt = crate::expeditions::SiteClear { explorer_id: 7, home_id: 1, reward: None };
        crate::logic::expeditions::clear_site(key, receipt);
        let cleared = crate::logic::expeditions::expedition_site(key).unwrap();
        assert_eq!(cleared.clear, Some(receipt));
        assert_eq!(
            crate::logic::map::occupancy(tile),
            Some(
                crate::map::TileOccupancy {
                    entity_id, category: crate::taxonomy::SUPPLY_POST_OCCUPIER, is_structure: true,
                },
            ),
        );
        assert_eq!(crate::logic::map::entity_coord(key), Some(coord));
        assert_eq!(cleared.initial_guard_count, site.initial_guard_count);
        assert_eq!(site_reward(RIFT_CATEGORY, cleared, false, 75).unwrap().amount, 825 * RESOURCE_PRECISION);
    }
}

#[test]
fn every_guarded_site_keeps_terrain_receipt_and_beaten_guards_and_removes_its_structure() {
    let d = super::setup(true);
    let unallocated: u64 = super::registrar::next_setup_entity(d, 1).into();
    snforge_std::interact_with_state(
        d.games,
        || {
            for (x, category, occupier) in array![
                (1_u32, crate::taxonomy::CAMP_CATEGORY, crate::taxonomy::CAMP_OCCUPIER),
                (2_u32, crate::taxonomy::RIFT_CATEGORY, crate::taxonomy::RIFT_OCCUPIER),
                (4_u32, crate::taxonomy::BEASTS_CATEGORY, crate::taxonomy::BEASTS_OCCUPIER),
            ] {
                let entity_id = unallocated + x.into();
                let key = crate::resources::ResourceKey { game_id: 1, entity_id };
                let center = crate::expeditions::site(crate::logic::settlement::spacing(), 1, 0, 0);
                let coord = crate::troops::Coord { x: center.x + x, ..center };
                let tile = crate::geometry::tile_key(key.game_id, coord);
                crate::logic::map::MapState::reveal(tile, 5);
                let terrain = crate::logic::map::tile(tile);
                crate::logic::map::MapState::occupy(tile, entity_id, occupier, true);
                create_site_structure(key, category);
                for slot in 0_u8..4 {
                    crate::logic::guards::GuardState::save(
                        crate::guards::GuardKey { game_id: key.game_id, structure_id: entity_id, slot },
                        crate::guards::Guard { destroyed_tick: 10, ..Default::default() },
                    );
                }
                crate::logic::expeditions::create_site(
                    key, array![Troops { count: 100 * RESOURCE_PRECISION, ..Default::default() }].span(),
                );
                let result = crate::expeditions::SiteClear { explorer_id: 20, home_id: 30, reward: None };
                crate::logic::expeditions::clear_site(key, result);
                let site = crate::logic::expeditions::expedition_site(key).unwrap();
                assert_eq!(site.clear, Some(result));
                assert_eq!(site.category, category);
                assert_eq!(crate::logic::map::tile(tile), terrain);
                assert!(crate::logic::structures::structure(key).is_none());
                assert_eq!(crate::logic::structures::owner(key), 0.try_into().unwrap());
                for slot in 0_u8..4 {
                    assert_eq!(
                        crate::logic::guards::guard(
                            crate::guards::GuardKey { game_id: key.game_id, structure_id: entity_id, slot },
                        ),
                        crate::guards::Guard { destroyed_tick: 10, ..Default::default() },
                    );
                }
                assert_eq!((site.col, site.row, site.alt), (coord.x, coord.y, coord.alt));
                if category == crate::taxonomy::CAMP_CATEGORY {
                    assert_eq!(
                        crate::logic::map::occupancy(tile),
                        Some(
                            crate::map::TileOccupancy {
                                entity_id, category: crate::taxonomy::SUPPLY_POST_OCCUPIER, is_structure: true,
                            },
                        ),
                    );
                } else {
                    assert!(crate::logic::map::occupancy(tile).is_none());
                    let army = unallocated + 5;
                    crate::logic::map::MapState::occupy(
                        tile, army, crate::taxonomy::EXPLORER_KNIGHT_T1_OCCUPIER, false,
                    );
                    assert_eq!(crate::logic::expeditions::expedition_site(key), Some(site));
                    crate::logic::map::MapState::vacate(tile, army);
                }
            }
        },
    );
}

#[test]
#[should_panic(expected: "site already cleared")]
fn a_site_cannot_clear_again_after_an_army_enters_its_tile() {
    let key = crate::resources::ResourceKey { game_id: 1, entity_id: 1 };
    let tile = crate::map::TileKey { game_id: 1, alt: false, col: 1, row: 1 };
    crate::logic::map::MapState::occupy(tile, 1, crate::taxonomy::RIFT_OCCUPIER, true);
    create_site_structure(key, crate::taxonomy::RIFT_CATEGORY);
    crate::logic::expeditions::create_site(
        key, array![Troops { count: RESOURCE_PRECISION, ..Default::default() }].span(),
    );
    let result = crate::expeditions::SiteClear { explorer_id: 2, home_id: 3, reward: None };
    crate::logic::expeditions::clear_site(key, result);
    crate::logic::map::MapState::occupy(tile, 2, crate::taxonomy::EXPLORER_KNIGHT_T1_OCCUPIER, false);
    crate::logic::expeditions::clear_site(key, result);
}
