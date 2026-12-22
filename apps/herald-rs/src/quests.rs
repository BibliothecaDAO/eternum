use parking_lot::Mutex;
use starknet_crypto::Felt as StarkFelt;
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use crate::days::{Calendar, SeasonDay, day_at_index, day_of};
use crate::facts::{FactStore, Miss, Read, unknown};
use crate::felt::Felt;
use crate::hash::{halves, poseidon, remainder, stark, stark_hex};
use crate::scope::SCOPE;
use crate::tables::{TABLES, constant};
use crate::values::{Fact, amount, felt, field, number};

#[derive(Clone, Copy)]
pub struct Today {
    pub index: i64,
    pub start: i64,
}

#[derive(Clone, Copy)]
pub enum BaneKind {
    World(i64),
    Team(i64),
}

#[derive(Clone, Copy)]
pub struct Bane {
    pub kind: BaneKind,
    pub quest: i64,
    pub ended_at: i64,
}

pub struct QuestReading {
    pub quest_id: i64,
    pub progress: u128,
    pub target: u128,
    pub labor: u128,
}

fn quest_constant(name: &str) -> i64 {
    constant(&TABLES.quest, name)
}

fn game_key(game: u32) -> (&'static str, Felt) {
    ("game_id", Felt::from_u64(game as u64))
}

fn small(value: i64) -> Felt {
    Felt::from_u64(value as u64)
}

type Bags = Mutex<HashMap<(Felt, i64), Vec<i64>>>;

static BAGS: LazyLock<Bags> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn shuffled_bag(seed: Felt, round: i64) -> Vec<i64> {
    if let Some(bag) = BAGS.lock().get(&(seed, round)) {
        return bag.clone();
    }
    let count = quest_constant("QUEST_COUNT");
    let mut bag: Vec<i64> = (0..count).collect();
    let root = poseidon(&[stark(seed), StarkFelt::from(round as u64), stark_hex(&TABLES.daily_quest_salt)]);
    let (low, high) = halves(root);
    for remaining in (2..=count).rev() {
        let chosen = remainder(poseidon(&[low, high, StarkFelt::from(remaining as u64)]), remaining as u64) as usize;
        bag.swap(chosen, remaining as usize - 1);
    }
    BAGS.lock().insert((seed, round), bag.clone());
    bag
}

fn daily_quest(seed: Felt, day: i64) -> Result<i64, String> {
    if day < 0 {
        return Err("Invalid quest day".into());
    }
    let count = quest_constant("QUEST_COUNT");
    let (round, index) = (day / count, day % count);
    let bag = shuffled_bag(seed, round);
    if round > 0 && index < 2 && shuffled_bag(seed, round - 1).last() == bag.first() {
        return Ok(bag[1 - index as usize]);
    }
    Ok(bag[index as usize])
}

fn optional_season_row<'s>(store: &'s FactStore, model: &str, keys: &[(&str, Felt)]) -> Read<Option<&'s Fact>> {
    store.present_or_absent(model, keys)
}

fn world_quest(kind: i64) -> Result<i64, String> {
    TABLES.world_banes.iter().find(|bane| bane.id == kind).map(|bane| bane.quest).ok_or_else(|| format!("Invalid world bane {kind}"))
}

fn follows_world_bane(store: &FactStore, game: u32, day: i64) -> bool {
    day > 0
        && store
            .get("WorldBane", &[game_key(game), ("day", small(day - 1))])
            .is_some_and(|yesterday| number(field(yesterday, "kind")) != TABLES.no_world_bane)
}

fn world_kind(store: &FactStore, game: u32, day: i64, stopped: bool) -> Read<i64> {
    if stopped || follows_world_bane(store, game, day) {
        return Ok(TABLES.no_world_bane);
    }
    if let Some(rolled) = optional_season_row(store, "WorldBane", &[game_key(game), ("day", small(day))])? {
        return Ok(number(field(rolled, "kind")));
    }
    if day < TABLES.quiet_days {
        return Ok(TABLES.no_world_bane);
    }
    unknown()
}

fn bane_identity(store: &FactStore, game: u32, aspect: i64, day: i64) -> Read<Option<(BaneKind, i64)>> {
    let first = optional_season_row(store, "FirstTeamBane", &[game_key(game)])?;
    let team = optional_season_row(store, "TeamBane", &[game_key(game), ("aspect", small(aspect)), ("day", small(day))])?;
    let stopped = first.is_some_and(|first| day > number(field(first, "issued_day")));
    let kind = world_kind(store, game, day, stopped)?;
    if kind != TABLES.no_world_bane && team.is_some() {
        return Err(Miss::Fault("An Aspect cannot have world and team banes together".into()));
    }
    if kind != TABLES.no_world_bane {
        return Ok(Some((BaneKind::World(kind), world_quest(kind)?)));
    }
    Ok(team.map(|team| (BaneKind::Team(number(field(team, "source"))), number(field(team, "quest")))))
}

pub fn aspect_bane_day(store: &FactStore, game: u32, aspect: i64, today: Today) -> Read<Option<Bane>> {
    let Some(rules) = optional_season_row(store, "BaneRules", &[game_key(game)])? else { return Ok(None) };
    let Some((kind, quest)) = bane_identity(store, game, aspect, today.index)? else { return Ok(None) };
    let active = if today.index == 0 {
        0
    } else {
        number(field(&store.require_or_absent("AspectActivity", &[game_key(game), ("aspect", small(aspect)), ("day", small(today.index - 1))])?, "active"))
    };
    let progress = store.require_or_absent("BaneProgress", &[game_key(game), ("aspect", small(aspect)), ("day", small(today.index))])?;
    let quorum = number(field(rules, "quorum_percent"));
    let required = (active * quorum + 99).div_euclid(100);
    Ok(Some(Bane { kind, quest, ended_at: if required == 0 { today.start } else { number(field(&progress, "ended_at")) } }))
}

fn bane_day(store: &FactStore, game: u32, home: Felt, today: Today) -> Read<Option<Bane>> {
    if optional_season_row(store, "BaneRules", &[game_key(game)])?.is_none() {
        return Ok(None);
    }
    let Some(membership) = store.get("HomeAspect", &[game_key(game), ("home", home)]) else {
        return unknown();
    };
    aspect_bane_day(store, game, number(field(membership, "aspect")), today)
}

pub fn bane_broken(bane: &Bane, now: i64) -> bool {
    bane.ended_at != 0 && bane.ended_at <= now
}

pub fn season_calendar(store: &FactStore, game: u32) -> Read<Calendar> {
    let registry = store.require("GameRegistry", &[game_key(game)])?;
    let clock = store.require("SliceRules", &[game_key(game)])?;
    Ok(Calendar {
        seed: felt(field(registry, "seed")).unwrap_or_default(),
        start_main_at: number(field(registry, "start_main_at")),
        end_at: number(field(registry, "end_at")),
        scheduled_end_at: number(field(registry, "scheduled_end_at")),
        day_unit_seconds: number(field(clock, "day_unit_seconds")),
    })
}

#[derive(Clone, Copy, PartialEq)]
enum BonusSource {
    Seal,
    Wonder,
    Boost,
    Realm,
}

fn quest_boost_expiry(store: &FactStore, game: u32, account: Felt) -> Read<Option<i64>> {
    Ok(store.present_or_absent("QuestBoost", &[game_key(game), ("account", account)])?.map(|row| number(field(row, "expires_at"))))
}

fn quest_bonus(store: &FactStore, game: u32, home: &Fact, owner: Felt, timestamp: i64) -> Read<Option<BonusSource>> {
    if store.present_or_absent("Seal", &[game_key(game), ("account", owner)])?.is_some() {
        return Ok(Some(BonusSource::Seal));
    }
    let realm_id = felt(&home["metadata"]["realm_id"]).unwrap_or_default();
    let has_wonder = home["metadata"]["has_wonder"] == serde_json::Value::Bool(true);
    let entity = felt(field(home, "entity_id")).unwrap_or_default();
    let settled = store
        .get("SettledRealm", &[game_key(game), ("realm_id", realm_id)])
        .is_some_and(|row| felt(field(row, "home")) == Some(entity));
    if !settled {
        store.absence_known("SettledRealm", &[game_key(game), ("home", entity)])?;
    }
    if settled && has_wonder {
        return Ok(Some(BonusSource::Wonder));
    }
    let boosted = quest_boost_expiry(store, game, owner)?.is_some_and(|expires| timestamp < expires);
    Ok(if boosted { Some(BonusSource::Boost) } else if settled { Some(BonusSource::Realm) } else { None })
}

fn claimed_quest_days(store: &FactStore, game: u32, account: Felt) -> Read<HashSet<i64>> {
    store.absence_known("LaborGrant", &[game_key(game), ("home", small(0)), ("day", small(0)), ("account", account)])?;
    Ok(store.in_game("LaborGrant").filter(|row| felt(field(row, "account")) == Some(account)).map(|row| number(field(row, "day"))).collect())
}

fn welcome_claim_bounds(calendar: &Calendar, claimed: &HashSet<i64>, boost_start: i64, boost_end: i64, exclude: i64) -> Result<(i64, i64), String> {
    let (mut min, mut max) = (0, 0);
    for &day in claimed {
        if day == exclude {
            continue;
        }
        let bounds = day_at_index(calendar, day)?;
        if bounds.end <= boost_start || bounds.start >= boost_end {
            continue;
        }
        max += 1;
        if bounds.start >= boost_start && bounds.end <= boost_end {
            min += 1;
        }
    }
    Ok((min, max))
}

fn fragment_drip_any(store: &FactStore, game: u32, account: Felt, timestamp: i64, day: i64) -> Read<bool> {
    let fragment = |name: &str| constant(&TABLES.fragment, name);
    let granted_at = store.present_or_absent("Seal", &[game_key(game), ("account", account)])?.map(|row| number(field(row, "granted_at")));
    let expires = quest_boost_expiry(store, game, account)?;
    let boost_active = expires.is_some_and(|expires| timestamp < expires);
    if granted_at.is_none() && !boost_active {
        return Ok(false);
    }
    let claimed = claimed_quest_days(store, game, account)?;
    let claimed_today = claimed.contains(&day);
    let calendar = if boost_active || claimed_today { Some(season_calendar(store, game)?) } else { None };
    let day_start = match (claimed_today, &calendar) {
        (true, Some(calendar)) => Some(day_at_index(calendar, day)?.start),
        _ => None,
    };
    let seal_max = granted_at.is_some_and(|granted| !claimed_today || day_start.is_some_and(|start| granted > start));
    let mut welcome_max = false;
    if let (true, Some(calendar), Some(boost_end)) = (boost_active, &calendar, expires) {
        let boost_start = boost_end - fragment("WELCOME_PACK_BOOST_SECONDS");
        let (used_min, _) = welcome_claim_bounds(calendar, &claimed, boost_start, boost_end, day)?;
        let max_claims = fragment("WELCOME_PACK_BOOST_SECONDS") / 86_400;
        welcome_max = (!claimed_today || day_start.is_some_and(|start| boost_start > start)) && used_min < max_claims;
    }
    Ok(seal_max || welcome_max)
}

pub fn plays_these_quests(rules: &Fact) -> bool {
    let targets = quest_constant("QUEST_COUNT") as usize * 4;
    rules["base_counts"].as_array().is_some_and(|counts| counts.len() == targets)
}

fn quest_target(store: &FactStore, game: u32, rules: &Fact, kind: i64, level: i64) -> Read<u128> {
    if kind < quest_constant("QUEST_COUNT") {
        let slot = (kind * 4 + level - 1) as usize;
        let target = rules["base_counts"].get(slot).map(amount).filter(|target| *target != 0);
        return target.ok_or_else(|| Miss::Fault(format!("Missing ordinary quest target {kind} at level {level}")));
    }
    let bane_rules = store.require("BaneRules", &[game_key(game)])?;
    let slot = ((kind - quest_constant("STAND")) * 4 + level - 1) as usize;
    bane_rules["quest_counts"]
        .get(slot)
        .map(amount)
        .filter(|target| *target != 0)
        .ok_or_else(|| Miss::Fault(format!("Missing bane quest target {kind} at level {level}")))
}

fn quest_reward_percent(level: i64, bonus_percent: i64) -> i128 {
    (100 + bonus_percent as i128) * (TABLES.quest_level_step as i128).pow(level as u32)
}

fn upgraded_lately(store: &FactStore, game: u32, home: Felt, day: i64) -> Read<bool> {
    let upgrade = store.present_or_absent("QuestUpgrade", &[game_key(game), ("home", home)])?;
    Ok(upgrade.is_some_and(|row| number(field(row, "day")) + quest_constant("UPGRADE_DAYS_BEFORE") >= day))
}

pub fn daily_quest_reading(store: &FactStore, game: u32, home: Felt, timestamp: i64) -> Read<Option<QuestReading>> {
    let Some(rules) = store.get("QuestRules", &[game_key(game)]) else { return Ok(None) };
    let calendar = season_calendar(store, game)?;
    let Some(SeasonDay { index, start, .. }) = day_of(&calendar, timestamp)? else { return Ok(None) };
    let structure = store.require("Structure", &[game_key(game), ("entity_id", home)])?;
    if number(&structure["base"]["category"]) != SCOPE.realm_category {
        return Err(Miss::Fault("A daily quest belongs to a Realm".into()));
    }
    let today = Today { index, start };
    let bane = bane_day(store, game, home, today)?;
    let kind = match bane {
        Some(bane) => bane.quest,
        None => daily_quest(calendar.seed, index)?,
    };
    let quest_id = *TABLES.quest_ids.iter().find(|id| **id == kind).ok_or_else(|| Miss::Fault(format!("Missing quest {kind}")))?;
    let owner = felt(field(structure, "owner")).unwrap_or_default();
    let key = [game_key(game), ("home", home), ("day", small(index))];
    let progress = store.require_or_absent("QuestProgress", &key)?;
    let ordinary = store.get("LaborGrant", &key);
    if ordinary.is_none() {
        store.absence_known("LaborGrant", &[game_key(game), ("home", home), ("day", small(index)), ("account", owner)])?;
    }
    let world = matches!(bane.map(|bane| bane.kind), Some(BaneKind::World(_)));
    let extra = if world { store.get("BaneGrant", &key) } else { None };
    if world && extra.is_none() {
        store.absence_known("BaneGrant", &[game_key(game), ("home", home), ("day", small(index)), ("account", owner)])?;
    }
    let bonus = quest_bonus(store, game, structure, owner, timestamp)?;
    if ordinary.is_none() {
        fragment_drip_any(store, game, owner, timestamp, index)?;
    }
    let full = number(field(rules, "bonus_percent")) - 100;
    let percent = match bonus {
        None => 0,
        Some(BonusSource::Realm) => quest_constant("REALM_BONUS_PERCENT") - 100,
        Some(_) => full,
    };
    let completed_level = number(field(&progress, "completed_level"));
    let level = if completed_level != 0 { completed_level } else { number(&structure["base"]["level"]) + 1 };
    let upgraded = completed_level == 0 && kind == quest_constant("UPGRADE") && upgraded_lately(store, game, home, index)?;
    let counted = if upgraded { 1 } else { amount(field(&progress, "progress")) };
    let won = world && bane.is_some_and(|bane| bane_broken(&bane, timestamp));
    let grants = i128::from(ordinary.is_none()) + i128::from(won && extra.is_none());
    let precision = TABLES.resource_precision as i128;
    let labor = if grants == 0 {
        ordinary.map_or(0, |row| amount(field(row, "amount"))) + extra.map_or(0, |row| amount(field(row, "amount")))
    } else {
        let scaled = amount(field(rules, "labor")) as i128 * quest_reward_percent(level - 1, percent) / 100;
        (scaled * grants * precision) as u128
    };
    Ok(Some(QuestReading { quest_id, progress: counted, target: quest_target(store, game, rules, kind, level)?, labor }))
}

#[cfg(test)]
mod tests {
    use super::daily_quest;
    use crate::felt::Felt;

    #[test]
    fn two_hundred_daily_quests_match_the_contract_and_client_calendar() {
        let packed = [0, 50, 100, 150].map(|first| {
            (first..first + 50).fold(0_u128, |days, day| days * 4 + daily_quest(Felt::from_u64(5), day).unwrap() as u128)
        });
        assert_eq!(
            packed,
            [0x932739d8788d9cc64ec6d2784, 0xe72e46cb4c6721e4e1b4b4b78, 0x8dd26c4ed2d2c9c9d8e44ee4d, 0x2c9b49cd26c4b72398d8d3639]
        );
    }
}
