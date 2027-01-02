use serde_json::{Value, json};
use std::cmp::Ordering;
use std::collections::hash_map::Entry;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use crate::days::{Calendar, day_of};
use crate::history::History;
use crate::rpc::Rpc;
use crate::directory::is_check_game;
use crate::felt::Felt;
use crate::fold::Fold;
use crate::race::race_goal;
use crate::schema::Registry;
use crate::scope::SCOPE;
use crate::skins::{account_skins, equipped_skins};
use crate::tables::TABLES;
use crate::values::{Fact, field};

pub const REWARD_STORIES: [&str; 2] = ["SitePayout", "ExplorationReward"];

pub struct ClosedDay {
    pub game: u32,
    pub day_index: i64,
    pub ends_at: i64,
    pub confirmed_block: u64,
}

struct Rows<'f> {
    fold: &'f Fold,
    registry: &'f Registry,
}

impl Rows<'_> {
    fn of(&self, model: &str) -> usize {
        self.registry.model(model).unwrap_or_else(|| panic!("{model} is absent from the schema"))
    }

    fn every(&self, model: &str) -> Vec<Fact> {
        self.fold.model_rows(self.of(model)).map(|row| row.value()).collect()
    }

    fn game(&self, model: &str, game: u32) -> Vec<Fact> {
        self.fold.game_rows(self.of(model), game).map(|row| row.value()).collect()
    }

    fn required(&self, model: &str, game: u32) -> Result<Fact, String> {
        self.game(model, game).into_iter().next().ok_or_else(|| format!("Missing native {model} for game {game}"))
    }

    fn races_aspects(&self, game: u32) -> bool {
        race_goal(self.fold, self.registry, game).is_some()
    }
}

fn integer(value: &Value) -> Result<Felt, String> {
    match value {
        Value::String(text) => Felt::parse(text),
        Value::Number(number) => Felt::parse(&number.to_string()),
        _ => None,
    }
    .ok_or_else(|| "Missing native integer".to_string())
}

fn number(value: &Value) -> Result<i64, String> {
    integer(value)?
        .low_u64()
        .filter(|value| *value <= 9_007_199_254_740_991)
        .map(|value| value as i64)
        .ok_or_else(|| "Native value exceeds safe integer range".to_string())
}

fn wide(value: &Value) -> Result<u128, String> {
    let bytes = integer(value)?.to_bytes_be();
    if bytes[..16].iter().any(|byte| *byte != 0) {
        return Err("Frontier reward exceeds 128 bits".into());
    }
    Ok(u128::from_be_bytes(bytes[16..].try_into().expect("sixteen bytes")))
}

fn address(value: &Value) -> Result<String, String> {
    integer(value).map(|felt| felt.hex())
}

fn game_id(fact: &Fact) -> Result<u32, String> {
    u32::try_from(number(field(fact, "game_id"))?).map_err(|_| "Native game id exceeds u32".to_string())
}

pub fn closed_days(fold: &Fold, registry: &Registry, previous: i64, timestamp: i64, confirmed_block: u64, replaying: Option<u32>) -> Result<Vec<ClosedDay>, String> {
    let rows = Rows { fold, registry };
    let mut closed = Vec::new();
    for game in rows.every("GameRegistry").iter().filter(|game| !is_check_game(game)) {
        let id = game_id(game)?;
        if !replaying.map_or(fold.follows(Some(id)), |game| game == id) {
            continue;
        }
        let unit = number(field(&rows.required("SliceRules", id)?, "day_unit_seconds"))?;
        if unit == 0 || field(game, "settled") == &Value::Bool(true) || rows.races_aspects(id) {
            continue;
        }
        let calendar = Calendar {
            seed: integer(field(game, "seed"))?,
            start_main_at: number(field(game, "start_main_at"))?,
            end_at: number(field(game, "end_at"))?,
            scheduled_end_at: number(field(game, "scheduled_end_at"))?,
            day_unit_seconds: unit,
        };
        let mut day = day_of(&calendar, previous.max(calendar.start_main_at))?;
        let end = timestamp.min(calendar.end_at);
        while let Some(current) = day.filter(|day| day.end <= end) {
            closed.push(ClosedDay { game: id, day_index: current.index, ends_at: current.end, confirmed_block });
            day = day_of(&calendar, current.end)?;
        }
    }
    Ok(closed)
}

pub fn has_calendar(fold: &Fold, registry: &Registry) -> Result<bool, String> {
    let rows = Rows { fold, registry };
    let public: HashSet<u32> = rows.every("GameRegistry").iter().filter(|game| !is_check_game(game)).map(game_id).collect::<Result<_, _>>()?;
    for rules in rows.every("SliceRules") {
        if public.contains(&game_id(&rules)?) && number(field(&rules, "day_unit_seconds"))? != 0 {
            return Ok(true);
        }
    }
    Ok(false)
}

#[derive(Clone, Default)]
struct Cleared {
    total: u64,
    camps: u64,
    rifts: u64,
    ruins: u64,
    beasts: u64,
    veil_bosses: u64,
    deep_shadows: u64,
}

#[derive(Clone)]
struct Standing {
    address: String,
    structure_id: String,
    has_wonder: bool,
    realm_skin: i64,
    ancient_seal: bool,
    skins: Vec<i64>,
    cleared: Cleared,
    chests: u64,
    lords: u128,
    essence: u128,
    labor: u128,
    deepest_depth: i64,
    level: i64,
    order: i64,
    last_clear: Option<(u64, u64, u64)>,
}

impl Standing {
    fn settled(rows: &Rows, structure: &Fact, cosmetics: &Cosmetics) -> Result<Standing, String> {
        let metadata = &structure["metadata"];
        let Value::Bool(has_wonder) = metadata["has_wonder"] else {
            return Err("Settled realm is missing its Wonder identity".into());
        };
        let owner = address(field(structure, "owner"))?;
        let entity = integer(field(structure, "entity_id"))?;
        Ok(Standing {
            structure_id: entity.decimal(),
            has_wonder,
            realm_skin: equipped_skins(rows.fold, rows.registry, integer(field(structure, "owner"))?)?.get(&0).or_else(|| cosmetics.worn.get(&entity)).copied().unwrap_or(TABLES.realm_skins["DEFAULT_REALM_SKIN"]),
            ancient_seal: cosmetics.seals.contains(&owner),
            skins: account_skins(rows.fold, rows.registry, integer(field(structure, "owner"))?)?,
            cleared: Cleared::default(),
            chests: 0,
            lords: 0,
            essence: 0,
            labor: 0,
            deepest_depth: number(&metadata["deepest_depth"])?,
            level: number(&structure["base"]["level"])?,
            order: number(&metadata["order"])?,
            last_clear: None,
            address: owner,
        })
    }

    fn entry(&self, rank: usize) -> Value {
        json!({
            "address": self.address,
            "structure_id": self.structure_id,
            "has_wonder": self.has_wonder,
            "realm_skin": self.realm_skin,
            "ancient_seal": self.ancient_seal,
            "skins": self.skins,
            "rank": rank,
            "sites_cleared": {
                "total": self.cleared.total,
                "camps": self.cleared.camps,
                "rifts": self.cleared.rifts,
                "ruins": self.cleared.ruins,
                "beasts": self.cleared.beasts,
                "veil_bosses": self.cleared.veil_bosses,
                "deep_shadows": self.cleared.deep_shadows,
            },
            "chests_earned": self.chests,
            "rewards": { "lords": self.lords.to_string(), "essence": self.essence.to_string(), "labor": self.labor.to_string() },
            "deepest_depth": self.deepest_depth,
            "level": self.level,
            "order": self.order,
        })
    }

    fn credit_site(&mut self, payout: &Value, at: (u64, u64, u64)) -> Result<(), String> {
        let category = number(&payout["category"])?;
        let site = TABLES
            .site_kinds
            .iter()
            .find(|site| site.category == category)
            .ok_or_else(|| format!("Structure category {category} is not a guarded site"))?;
        match site.kind.as_str() {
            "Camp" => self.cleared.camps += 1,
            "Rift" => self.cleared.rifts += 1,
            "Ruin" => {
                self.cleared.ruins += 1;
                self.chests += 1;
            }
            "Beasts" => self.cleared.beasts += 1,
            "VeilBoss" => self.cleared.veil_bosses += 1,
            "DeepShadow" => self.cleared.deep_shadows += 1,
            _ => {}
        }
        self.cleared.total += 1;
        if self.last_clear.is_none_or(|last| last < at) {
            self.last_clear = Some(at);
        }
        match &payout["reward"] {
            Value::Null => Ok(()),
            reward => self.credit_resource(reward),
        }
    }

    fn credit_resource(&mut self, reward: &Value) -> Result<(), String> {
        let resource = number(&reward["resource_type"])?;
        let amount = wide(&reward["amount"])?;
        let resources = &TABLES.frontier_reward_resources;
        let (total, credit) = if resource == resources.lords {
            (&mut self.lords, amount / TABLES.resource_precision as u128)
        } else if resource == resources.essence {
            (&mut self.essence, amount)
        } else if resource == resources.labor {
            (&mut self.labor, amount)
        } else {
            return Ok(());
        };
        *total = total.checked_add(credit).ok_or("Frontier reward total exceeds 128 bits")?;
        Ok(())
    }
}

fn compare(left: &Standing, right: &Standing) -> Ordering {
    right
        .cleared
        .total
        .cmp(&left.cleared.total)
        .then(right.deepest_depth.cmp(&left.deepest_depth))
        .then(match (left.last_clear, right.last_clear) {
            (Some(left), Some(right)) => left.cmp(&right),
            _ => Ordering::Equal,
        })
}

struct Cosmetics {
    worn: HashMap<Felt, i64>,
    seals: HashSet<String>,
}

impl Cosmetics {
    fn read(rows: &Rows, game: u32) -> Result<Cosmetics, String> {
        let worn = rows
            .game("RealmSkin", game)
            .iter()
            .map(|skin| Ok((integer(field(skin, "entity_id"))?, number(field(skin, "family"))?)))
            .collect::<Result<_, String>>()?;
        let seals = rows.game("Seal", game).iter().map(|seal| address(field(seal, "account"))).collect::<Result<_, _>>()?;
        Ok(Cosmetics { worn, seals })
    }
}

fn settled_players(rows: &Rows, game: u32, cosmetics: &Cosmetics) -> Result<Vec<Standing>, String> {
    let mut players: Vec<Standing> = Vec::new();
    for structure in rows.game("Structure", game) {
        if number(&structure["base"]["category"])? != SCOPE.realm_category {
            continue;
        }
        let standing = Standing::settled(rows, &structure, cosmetics)?;
        if players.iter().any(|player| player.address == standing.address) {
            return Err("Frontier player has multiple settled realms".into());
        }
        players.push(standing);
    }
    Ok(players)
}

pub struct Board {
    game: u32,
    players: Vec<Standing>,
    prize: Value,
}

impl Board {
    pub fn prepare(fold: &Fold, registry: &Registry, game: u32) -> Result<Board, String> {
        let rows = Rows { fold, registry };
        rows.required("GameRegistry", game)?;
        if rows.races_aspects(game) {
            return Err("Season 1 ranks Aspects by height, not players by sites".into());
        }
        let cosmetics = Cosmetics::read(&rows, game)?;
        Ok(Board { game, players: settled_players(&rows, game, &cosmetics)?, prize: prize(&rows, game)? })
    }

    fn standings(&self, history: &[&Value]) -> Result<Vec<Value>, String> {
        let mut players = self.players.clone();
        let seats: HashMap<String, usize> = players.iter().enumerate().map(|(seat, player)| (player.address.clone(), seat)).collect();
        let mut receipts = HashSet::new();
        for event in history {
            if number(&event["game_id"])? != self.game as i64 {
                return Err("Frontier history game mismatch".into());
            }
            if !receipts.insert(format!("{}:{}", event["transaction_hash"].as_str().unwrap_or_default(), event["event_index"])) {
                continue;
            }
            let owner = address(&event["value"]["owner"])?;
            let player = &mut players[*seats.get(&owner).ok_or("Frontier reward has no settled realm")?];
            let at = (number(&event["block_number"])? as u64, number(&event["transaction_index"])? as u64, number(&event["event_index"])? as u64);
            match frontier_reward(event) {
                Some(("SitePayout", payout)) => player.credit_site(payout, at)?,
                Some((_, reward)) => player.credit_resource(reward)?,
                None => return Err("Unexpected Frontier leaderboard story".into()),
            }
        }
        players.sort_by(|left, right| compare(left, right).then(left.address.cmp(&right.address)));
        let mut rank = 0;
        Ok(players
            .iter()
            .enumerate()
            .map(|(index, standing)| {
                if index == 0 || compare(&players[index - 1], standing) != Ordering::Equal {
                    rank = index + 1;
                }
                standing.entry(rank)
            })
            .collect())
    }

    pub fn leaderboard(&self, history: &[&Value]) -> Result<Value, String> {
        Ok(json!({ "game_id": self.game.to_string(), "mode": "frontier", "entries": self.standings(history)?, "prize": self.prize }))
    }

    pub fn day_ranks(&self, day: &ClosedDay, history: &[&Value]) -> Result<Value, String> {
        let entries: Vec<Value> = self
            .standings(history)?
            .into_iter()
            .map(|entry| json!({ "address": entry["address"], "structure_id": entry["structure_id"], "rank": entry["rank"] }))
            .collect();
        Ok(json!({
            "game_id": day.game.to_string(),
            "day_index": day.day_index,
            "ends_at": day.ends_at,
            "confirmed_block": day.confirmed_block,
            "entries": entries,
        }))
    }
}

pub fn frontier_reward(event: &Value) -> Option<(&str, &Value)> {
    if event["model"] != "StoryEvent" {
        return None;
    }
    let story = event["value"]["story"].as_object()?;
    REWARD_STORIES.iter().find_map(|kind| story.get(*kind).map(|payload| (*kind, payload)))
}

fn prize(rows: &Rows, game: u32) -> Result<Value, String> {
    let (Some(prize), Some(chests)) = (rows.game("FrontierPrize", game).into_iter().next(), rows.game("ChestRules", game).into_iter().next()) else {
        return Ok(Value::Null);
    };
    if integer(field(&prize, "pool"))?.is_zero() {
        return Ok(Value::Null);
    }
    let mut awards = Vec::new();
    for receipt in rows.game("LordsWithdrawal", game) {
        if integer(field(&receipt, "prize_rank"))?.is_zero() {
            continue;
        }
        awards.push((number(field(&receipt, "prize_rank"))?, address(field(&receipt, "account"))?, integer(field(&receipt, "amount"))?.decimal()));
    }
    awards.sort_by_key(|award| award.0);
    if awards.windows(2).any(|pair| pair[0].0 == pair[1].0) {
        return Err("Frontier prize awarded twice".into());
    }
    let count = match field(&prize, "count") {
        Value::Null => Value::Null,
        count => json!(number(count)?),
    };
    Ok(json!({
        "pool": integer(field(&prize, "pool"))?.decimal(),
        "top_n": number(field(&chests, "top_n"))?,
        "count": count,
        "awards": awards.into_iter().map(|(rank, address, lords)| json!({ "rank": rank, "address": address, "lords": lords })).collect::<Vec<_>>(),
    }))
}

pub struct PendingDay {
    pub day: ClosedDay,
    pub block: u64,
    board: Arc<Board>,
}

pub struct DayClosing {
    previous: i64,
    pub days: Vec<PendingDay>,
}

impl DayClosing {
    pub fn new(previous: i64) -> DayClosing {
        DayClosing { previous, days: Vec::new() }
    }

    pub fn before_block(&mut self, fold: &Fold, registry: &Registry, block: u64, timestamp: i64, replaying: Option<u32>) -> Result<(), String> {
        let closed = closed_days(fold, registry, self.previous, timestamp, block - 1, replaying)?;
        let mut boards: HashMap<u32, Arc<Board>> = HashMap::new();
        for day in closed {
            let board = match boards.entry(day.game) {
                Entry::Occupied(held) => held.get().clone(),
                Entry::Vacant(open) => open.insert(Arc::new(Board::prepare(fold, registry, day.game)?)).clone(),
            };
            self.days.push(PendingDay { day, block, board });
        }
        self.previous = timestamp;
        Ok(())
    }

    pub fn games(&self) -> HashSet<u32> {
        self.days.iter().map(|pending| pending.day.game).collect()
    }

    pub fn ranks(&self, earlier: &HashMap<u32, Vec<Value>>, window: &[Value]) -> Result<Vec<Value>, String> {
        self.days
            .iter()
            .map(|pending| {
                let game = pending.day.game.to_string();
                let stories = window.iter().filter(|event| event["block_number"].as_u64() < Some(pending.block) && event["game_id"] == game.as_str() && frontier_reward(event).is_some());
                let history: Vec<&Value> = earlier.get(&pending.day.game).into_iter().flatten().chain(stories).collect();
                pending.board.day_ranks(&pending.day, &history)
            })
            .collect()
    }
}

pub async fn opening_timestamp(rpc: &Rpc, fold: &Fold, registry: &Registry, from: u64) -> Result<i64, String> {
    if has_calendar(fold, registry)? && from > registry.deployment_block {
        return Ok(rpc.header(from - 1).await?.timestamp as i64);
    }
    Ok(0)
}

pub async fn closing_ranks(history: &History, tx: &tokio_postgres::Transaction<'_>, registry: &Registry, closing: &DayClosing, from: u64, events: &[Value]) -> Result<Vec<Value>, String> {
    let mut earlier = HashMap::new();
    for game in closing.games() {
        let held = if from <= registry.deployment_block { Vec::new() } else { history.reward_events(tx, game, from - 1).await? };
        earlier.insert(game, held);
    }
    closing.ranks(&earlier, events)
}

pub async fn leaderboard(history: &History, fold: &Fold, registry: &Registry, game: u32, confirmed_block: u64, undecodable: bool) -> Result<Value, String> {
    let rows = Rows { fold, registry };
    if number(field(&rows.required("SliceRules", game)?, "day_unit_seconds"))? <= 0 {
        return Err(format!("Game {game} has no Frontier leaderboard"));
    }
    if undecodable {
        return Err("Frontier history unavailable".into());
    }
    let board = Board::prepare(fold, registry, game)?;
    let held = history.frontier_history(game, confirmed_block).await?;
    board.leaderboard(&held.iter().collect::<Vec<_>>())
}
