use eternum_cubit::f128::types::fixed::Fixed;
pub use world_test_support::tests::combat_formula::{context, damage_config, stamina_config, test_troops};
pub use world_test_support::tests::troop_management::*;
use crate::biome::Biome;
use crate::combat::CombatContext;
use crate::rules::TroopDamageConfig;
use super::fixture::{RAISED_AT, REALM_COORD, RESTED_AT, blitz_realm, raise, rival_realm_at, step_east};
use super::resource_commands::{assert_executes, execute_in_game, fund_troops};

const WEST: u8 = 3;
const UNITS: u128 = 100;

fn army(d: super::Deployment, game_id: u32, id: u64) -> ExplorerTroops {
    GameState { contract_address: d.games }.explorer(ExplorerKey { game_id, explorer_id: id }).unwrap()
}

fn face_off(category: TroopType, rival_at: u32) -> (super::Deployment, ResourceKey, u64, u64) {
    let (d, home) = blitz_realm();
    let mine = raise(d, d.actor, home, category, 0, UNITS, 0);
    let (rival, realm) = rival_realm_at(d, home, step_east(REALM_COORD, rival_at));
    let theirs = raise(d, rival, realm, TroopType::Knight, 0, UNITS, WEST);
    (d, home, mine, theirs)
}

fn battle(attacker: u64, defender: u64) -> Command {
    Command::Battle(
        crate::combat_actions::AttackExplorer {
            attacker_id: attacker, defender_id: defender, steal_resources: array![].span(),
        },
    )
}

fn stormed(context: CombatContext, attacker: TroopType, defender: TroopType) -> (u128, u128) {
    let mut alpha = test_troops(attacker, TroopTier::T1, 1000, 100);
    let mut bravo = test_troops(defender, TroopTier::T1, 1000, 100);
    let (dealt, taken, _, _) = alpha.damage_with_context(ref bravo, context, stamina_config(), damage_config(), 60, 60);
    (dealt, taken)
}

fn assert_ratio(scaled: u128, base: u128, numerator: u128, denominator: u128) {
    let expected = base * numerator / denominator;
    let gap = if scaled > expected {
        scaled - expected
    } else {
        expected - scaled
    };
    assert!(gap <= 2 * RESOURCE_PRECISION, "{} is not {}/{} of {}", scaled, numerator, denominator, base);
}

#[test]
fn a_archer_army_cannot_strike_an_army_two_tiles_away() {
    let (d, home, mine, theirs) = face_off(TroopType::Archer, 4);
    assert_eq!(army(d, home.game_id, theirs).coord, step_east(REALM_COORD, 3));
    assert!(!execute_in_game(d, home.game_id, battle(mine, theirs), RESTED_AT));
    assert_eq!(army(d, home.game_id, theirs).troops.count, UNITS * RESOURCE_PRECISION);
}

#[test]
fn armies_side_by_side_outside_any_deep_both_lose_troops() {
    let (d, home, mine, theirs) = face_off(TroopType::Knight, 3);
    assert_eq!(army(d, home.game_id, theirs).coord, step_east(REALM_COORD, 2));
    assert_executes(d, home.game_id, battle(mine, theirs), RESTED_AT);
    assert!(army(d, home.game_id, mine).troops.count < UNITS * RESOURCE_PRECISION);
    assert!(army(d, home.game_id, theirs).troops.count < UNITS * RESOURCE_PRECISION);
}

#[test]
fn a_archer_guard_cannot_strike_a_rival_army_two_tiles_from_its_realm() {
    let (d, home) = blitz_realm();
    let archers = crate::troops::troop_resource(TroopType::Archer, 0);
    fund_troops(d, home, archers, UNITS * RESOURCE_PRECISION);
    let guard = GuardSlot { structure_id: home.entity_id, slot: 0 };
    let recruit = RecruitGuard {
        guard, category: TroopType::Archer, tier: TroopTier::T1, amount: UNITS * RESOURCE_PRECISION,
    };
    assert_executes(d, home.game_id, Command::ManageTroops(ManageTroops::RecruitGuard(recruit)), RAISED_AT);
    let (rival, realm) = rival_realm_at(d, home, step_east(REALM_COORD, 3));
    let theirs = raise(d, rival, realm, TroopType::Knight, 0, UNITS, WEST);
    let strike = Command::GuardAttack(crate::combat_actions::GuardAttack { guard, explorer_id: theirs });
    assert!(!execute_in_game(d, home.game_id, strike, RESTED_AT));
    assert_eq!(army(d, home.game_id, theirs).troops.count, UNITS * RESOURCE_PRECISION);
}

#[test]
fn a_knight_storming_a_structure_guard_deals_more_than_against_an_army() {
    let melee = CombatContext { attack_distance: 1, ..context(Biome::Grassland) };
    let (open, _) = stormed(melee, TroopType::Knight, TroopType::Paladin);
    let (assault, _) = stormed(
        CombatContext { defender_is_structure_guard: true, ..melee }, TroopType::Knight, TroopType::Paladin,
    );
    assert_ratio(assault, open, 115, 100);
}

#[test]
fn each_kind_of_land_makes_one_troop_strong_and_one_weak() {
    let forest = array![
        Biome::Taiga, Biome::TemperateDeciduousForest, Biome::TemperateRainForest, Biome::TropicalSeasonalForest,
        Biome::TropicalRainForest,
    ];
    let open = array![
        Biome::Grassland, Biome::Shrubland, Biome::Bare, Biome::TemperateDesert, Biome::SubtropicalDesert,
    ];
    let snow_and_shore = array![
        Biome::Snow, Biome::Tundra, Biome::Beach, Biome::Ocean, Biome::DeepOcean, Biome::Scorched,
    ];
    let neutral = array![Biome::Underground];
    assert_land(forest.span(), 13, 7, 10);
    assert_land(open.span(), 10, 13, 7);
    assert_land(snow_and_shore.span(), 7, 10, 13);
    assert_land(neutral.span(), 10, 10, 10);
}

fn assert_land(biomes: Span<Biome>, knights: u64, scouts: u64, archers: u64) {
    for biome in biomes {
        for (troop, tenths) in array![
            (TroopType::Knight, knights), (TroopType::Paladin, scouts), (TroopType::Archer, archers),
        ] {
            let expected: Fixed = (tenths * 1000).into() / 10000_u64.into();
            assert!(crate::logic::blitz::land::damage_multiplier(troop, *biome, 3000) == expected);
        }
    }
}

#[test]
fn the_land_under_the_fight_moves_both_sides_damage() {
    let at = |biome| {
        let melee = CombatContext { attack_distance: 1, ..context(biome) };
        stormed(melee, TroopType::Knight, TroopType::Paladin)
    };
    let (dealt, taken) = at(Biome::Underground);
    let (forest_dealt, forest_taken) = at(Biome::Taiga);
    let (snow_dealt, snow_taken) = at(Biome::Tundra);
    assert_ratio(forest_dealt, dealt, 130, 100);
    assert_ratio(forest_taken, taken, 70, 100);
    assert_ratio(snow_dealt, dealt, 70, 100);
    assert_ratio(snow_taken, taken, 100, 100);
}

#[test]
fn scouts_deal_seventy_percent_attacking_and_defending() {
    let melee = CombatContext { attack_distance: 1, ..context(Biome::Grassland) };
    let flat = TroopDamageConfig { damage_biome_bonus_num: 0, ..damage_config() };
    let strike = |attacker, defender| {
        let mut alpha = test_troops(attacker, TroopTier::T1, 1000, 100);
        let mut bravo = test_troops(defender, TroopTier::T1, 1000, 100);
        let (dealt, taken, _, _) = alpha.damage_with_context(ref bravo, melee, stamina_config(), flat, 60, 60);
        (dealt, taken)
    };
    let (knights, knights_back) = strike(TroopType::Knight, TroopType::Knight);
    let (scouts, back) = strike(TroopType::Paladin, TroopType::Knight);
    let (dealt, scouts_back) = strike(TroopType::Knight, TroopType::Paladin);
    assert_ratio(scouts, knights, 70, 100);
    assert_ratio(scouts_back, knights_back, 70, 100);
    assert_eq!((dealt, back), (knights, knights_back));
}

#[test]
fn a_ranged_archer_takes_no_damage_back_and_hits_a_guard_less_than_an_army() {
    let ranged = CombatContext { attack_distance: 2, ..context(Biome::Grassland) };
    let (open, open_back) = stormed(ranged, TroopType::Archer, TroopType::Paladin);
    let (walls, walls_back) = stormed(
        CombatContext { defender_is_structure_guard: true, ..ranged }, TroopType::Archer, TroopType::Paladin,
    );
    assert_eq!((open_back, walls_back), (0, 0));
    assert_ratio(walls, open, 30, 70);
}

#[test]
fn a_defender_short_of_stamina_strikes_back_weaker() {
    let melee = CombatContext { attack_distance: 1, ..context(Biome::Grassland) };
    let (_, rested) = stormed(melee, TroopType::Knight, TroopType::Knight);
    let mut alpha = test_troops(TroopType::Knight, TroopTier::T1, 1000, 100);
    let mut tired = test_troops(TroopType::Knight, TroopTier::T1, 1000, 10);
    let (_, weary, _, _) = alpha.damage_with_context(ref tired, melee, stamina_config(), damage_config(), 60, 60);
    assert_ratio(weary, rested, 70, 100);
}
