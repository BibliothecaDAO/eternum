use super::*;

use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashSet, VecDeque};
use std::io::Write as _;
use std::rc::Rc;

use serde_json::Map;
use serde_json::value::RawValue;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::decode::{Decoded, row_key};
use crate::{history::History, rules::ReleaseDefinitions, stream::Outgoing, subscription::Selection};
use serde::Deserialize;
use serde_json::{Value,json};
use std::collections::HashMap;
use tokio::sync::mpsc;
use crate::overlay::Overlay;
use crate::rpc::{Block, RawEvent};
use crate::schema::{TypeDefinition, registry_without};
use crate::scope::{ScopeReader, ScopeRow, keys_read_through, row_keys_with_allies, view_facts};
use crate::stream::Captured;
use crate::tables::TABLES;

const ORDERS: u64 = 100;
const CAUGHT_BY_RULE: [u64; 7] = [417, 905, 1206, 1275, 1501, 2651, 3864];
const CAUGHT_WITH_JUMPS: [u64; 7] = [238, 1038, 2724, 2803, 3005, 3498, 3541];
const STEPS: usize = 30;
const BLOCKS_BEHIND: usize = 60;
const PLAYS_A_BLOCK: usize = 45;
const WORKERS: usize = 4;
const GAME: u32 = 1;
const SPACING: u64 = 100;
const DAY_UNIT: u64 = 100;
const LONGEST_DAY: u64 = 6 * DAY_UNIT;
const START: u64 = 1_000;
const FIRST_BLOCK: u64 = 10;
const ACCOUNTS: [u64; 4] = [0xa, 0xb, 0xc, 0xd];
const HOMES: [u64; 7] = [1, 2, 3, 4, 5, 6, 7];
const STANDING_HOMES: usize = 3;
const ARMY_PLACES: [u64; 5] = [11, 12, 13, 14, 15];
const FIRST_ARMY: u64 = 1_000;
const SITES: [u64; 8] = [21, 22, 23, 24, 25, 26, 27, 28];
const DEEP_SITES: [u64; 2] = [31, 32];
const EXPLORER: u64 = 15;
const DEEP: u64 = 3;
const DEEP_CATEGORY: u64 = 12;
const CAMP_CATEGORY: u64 = 7;
const GUARD_SLOTS: u64 = 4;
const NOBODY: u64 = 0;
const STORY: &str = "StoryEvent";
const RELEASES: [u64; 2] = [50, 52];

const PARTS: [(&str, &str); 4] = [("Structure", "owner"), ("Structure", "base"), ("Structure", "metadata"), ("ExplorerTroops", "troops")];
const REWRITTEN: [&str; 11] = ["Structure", "ExplorerTroops", "TileOccupancy", "ExpeditionSite", "DeepSite", "GarrisonSlot", "Guard", "ResourceBalance", "ArmyRelics", "RealmSkin", "ArmySlot"];

struct Dice(u64);

impl Dice {
    fn below(&mut self, sides: u64) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mixed = (self.0 ^ (self.0 >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        let mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (mixed ^ (mixed >> 31)) % sides
    }

    fn one_in(&mut self, sides: u64) -> bool {
        self.below(sides) == 0
    }

    fn pick<T: Copy>(&mut self, from: &[T]) -> T {
        from[self.below(from.len() as u64) as usize]
    }
}

type Name = (&'static str, Vec<u64>);

#[derive(Clone, Debug)]
enum Written {
    Row(Map<String, Value>),
    Member(String, Value),
    Nothing,
    Story { owner: u64, entity: u64 },
}

#[derive(Clone, Debug)]
struct Write {
    name: Name,
    written: Written,
}

struct Play {
    hash: String,
    block: u64,
    writes: Vec<Write>,
}

macro_rules! paths {
    ($($field:ident: $text:literal,)*) => {
        #[derive(Default, Clone, Copy)]
        struct Paths { $($field: u64,)* }

        impl Paths {
            fn add(&mut self, other: &Paths) {
                $(self.$field += other.$field;)*
            }

            fn walked(&self) -> Vec<(&'static str, u64)> {
                vec![$(($text, self.$field),)*]
            }
        }
    };
}

paths! {
    partial_writes: "writes of a part of a row",
    empty_writes: "writes that change nothing",
    rewritten_in_one_play: "rows opened and rewritten in one play",
    read_at_once: "rows two plays wrote, both first read in one rebuild",
    late_receipts: "receipts later than the block or rebuild that held their play",
    unseen_confirmed: "plays first seen in a confirmed block",
    unseen_under_waiting: "rows a block changed by an unseen play under a waiting one",
    carried_plays: "waiting plays carried over a block",
    blocks_together: "blocks worked together",
    lost_receipts: "receipts lost with the node's connection",
    turns: "days turned",
    retained: "waiting plays preserved by a hand-over that failed",
    joins: "players who joined midway",
    ended_streams: "streams ended because their view could not be read",
    captures: "Deep sites taken from another Faction",
    freed_sites: "Deep sites a new day took from their Faction",
    camps_cleared: "camps cleared with their structure and guard",
    stories: "stories told to a player who may see them",
    before_founding: "plays of a new Realm heard while its founding is not",
    forgotten: "a forgetful node: waiting plays it never put in a block",
    heard_while_asking: "a forgetful node: plays heard while its open block was asked for",
    old_answers: "a forgetful node: a block already worked, given as the open one",
    answers_ahead: "a forgetful node: an open block beyond the next one",
}

#[derive(Clone, Copy)]
struct Army {
    id: u64,
    home: u64,
    day: u64,
    layer: u64,
}

#[derive(Clone, Default)]
struct Land {
    rows: BTreeMap<Name, Map<String, Value>>,
    places: BTreeMap<u64, (u64, u64)>,
    armies: BTreeMap<u64, Army>,
    players: BTreeMap<u64, u64>,
    armies_made: u64,
    stories: u64,
    newest_home: u64,
    day: u64,
    now: u64,
    ended: bool,
    releases: usize,
    jumps: bool,
}

fn members(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(members) => members,
        other => panic!("a row is an object, not {other}"),
    }
}

fn game_row(model: &'static str, keys: &[u64]) -> Name {
    (model, std::iter::once(u64::from(GAME)).chain(keys.iter().copied()).collect())
}

struct Author<'a> {
    land: &'a mut Land,
    dice: &'a mut Dice,
    writes: Vec<Write>,
    paths: &'a mut Paths,
}

impl Author<'_> {
    fn write(&mut self, name: Name, written: Written) {
        let before = self.land.rows.get(&name).cloned();
        let after = match &written {
            Written::Row(row) => Some(row.clone()),
            Written::Nothing => None,
            Written::Story { .. } => unreachable!("a story is no row"),
            Written::Member(member, value) => before.clone().map(|mut row| {
                row.insert(member.clone(), value.clone());
                row
            }),
        };
        self.paths.partial_writes += u64::from(matches!(written, Written::Member(..)));
        self.paths.empty_writes += u64::from(before == after);
        let opened = self.writes.iter().any(|write| write.name == name && matches!(write.written, Written::Row(_)));
        self.paths.rewritten_in_one_play += u64::from(opened);
        match after {
            Some(row) => self.land.rows.insert(name.clone(), row),
            None => self.land.rows.remove(&name),
        };
        self.writes.push(Write { name, written });
    }

    fn set(&mut self, model: &'static str, keys: &[u64], value: Value) {
        self.write(game_row(model, keys), Written::Row(members(value)));
    }

    fn change(&mut self, model: &'static str, keys: &[u64], member: &str, value: Value) {
        self.write(game_row(model, keys), Written::Member(member.into(), value));
    }

    fn delete(&mut self, model: &'static str, keys: &[u64]) {
        self.write(game_row(model, keys), Written::Nothing);
    }

    fn story(&mut self, owner: u64, entity: u64) {
        self.land.stories += 1;
        self.writes.push(Write { name: game_row(STORY, &[self.land.stories]), written: Written::Story { owner, entity } });
    }

    fn number(&self, model: &'static str, keys: &[u64], member: &str) -> Option<u64> {
        self.row(model, keys)?[member].as_u64()
    }

    fn row(&self, model: &'static str, keys: &[u64]) -> Option<&Map<String, Value>> {
        self.land.rows.get(&game_row(model, keys))
    }

    fn standing(&self, model: &'static str, ids: &[u64]) -> Vec<u64> {
        ids.iter().copied().filter(|id| self.row(model, &[*id]).is_some()).collect()
    }

    fn one_of(&mut self, model: &'static str, ids: &[u64]) -> Option<u64> {
        let standing = self.standing(model, ids);
        (!standing.is_empty()).then(|| self.dice.pick(&standing))
    }

    fn place_in(&mut self, home: u64, layer: u64) -> (u64, u64) {
        let aspect = self.aspect_of(home);
        let layer = if self.land.jumps { self.dice.below(DEEP + 1) } else { layer };
        let (region, day) = match layer {
            _ if self.land.jumps => (self.dice.below(HOMES.len() as u64), self.land.day),
            DEEP => (0, 0),
            _ if layer == TABLES.hollow_depth as u64 => (aspect - 1, self.land.day),
            _ => (home - 1, self.land.day),
        };
        (region * SPACING, (day * TABLES.expedition_layers.len() as u64 + layer) * SPACING + self.dice.below(SPACING))
    }

    fn aspect_of(&self, home: u64) -> u64 {
        self.number("HomeAspect", &[home], "aspect").expect("a settled Realm has an Aspect")
    }

    fn owner_of(&self, home: u64) -> u64 {
        self.number("Structure", &[home], "owner").expect("the structure stands")
    }

    fn leave(&mut self, entity: u64) {
        if let Some((col, row)) = self.land.places.remove(&entity) {
            self.delete("TileOccupancy", &[0, col, row]);
        }
    }

    fn stand(&mut self, entity: u64, (region, row): (u64, u64), is_structure: bool) -> (u64, u64) {
        let place = (region + entity % SPACING, row);
        self.leave(entity);
        self.land.places.insert(entity, place);
        self.set("TileOccupancy", &[0, place.0, place.1], json!({ "entity_id": entity, "category": EXPLORER, "is_structure": is_structure }));
        place
    }

    fn settle(&mut self, home: u64) {
        let owner = self.dice.pick(&ACCOUNTS);
        if self.row("Structure", &[home]).is_none() {
            let aspect = self.dice.pick(&TABLES.aspects);
            self.set("HomeAspect", &[home], json!({ "aspect": aspect }));
            self.set("Structure", &[home], json!({ "owner": owner, "base": { "category": 1 }, "metadata": { "realm_id": home } }));
            self.story(owner, home);
            self.land.newest_home = home;
        }
    }

    fn a_home(&mut self) -> Option<u64> {
        let newest = self.land.newest_home;
        match newest > 0 && self.dice.one_in(3) {
            true => Some(newest),
            false => self.one_of("Structure", &HOMES),
        }
    }

    fn troops(&mut self) -> Value {
        json!({ "count": 1 + self.dice.below(3) })
    }

    fn end(&mut self, place: u64) {
        let Some(army) = self.land.armies.remove(&place) else { return };
        self.leave(army.id);
        if self.row("ArmyRelics", &[army.id]).is_some() {
            self.delete("ArmyRelics", &[army.id]);
        }
        self.delete("ExplorerTroops", &[army.id]);
        self.delete("ArmyDay", &[army.id]);
    }

    fn march(&mut self, place: u64) {
        if self.land.armies.get(&place).is_some_and(|army| army.day < self.land.day) {
            self.end(place);
        }
        let descends = self.dice.one_in(3);
        let army = match self.land.armies.get_mut(&place) {
            Some(army) => {
                army.layer = DEEP.min(army.layer + u64::from(descends));
                *army
            }
            None => {
                let Some(home) = self.a_home() else { return };
                self.land.armies_made += 1;
                let army = Army { id: FIRST_ARMY + self.land.armies_made * SPACING + place, home, day: self.land.day, layer: 0 };
                self.land.armies.insert(place, army);
                self.muster(army);
                self.set("ArmyDay", &[army.id], json!({ "day": army.day }));
                self.set("ArmySlot", &[home, army.day, place - ARMY_PLACES[0]], json!({ "explorer_id": army.id }));
                army
            }
        };
        let reached = self.place_in(army.home, army.layer);
        self.stand(army.id, reached, false);
    }

    fn muster(&mut self, army: Army) {
        let troops = self.troops();
        self.set("ExplorerTroops", &[army.id], json!({ "owner": army.home, "troops": troops }));
    }

    fn fight(&mut self, place: u64) {
        let Some(army) = self.land.armies.get(&place).copied() else { return };
        match self.dice.below(6) {
            0 => self.end(place),
            1 => self.muster(army),
            2 | 3 => {
                let blade = self.dice.below(4);
                self.set("ArmyRelics", &[army.id], json!({ "blade": blade }));
                self.story(self.owner_of(army.home), army.id);
            }
            _ => {
                let troops = self.troops();
                self.change("ExplorerTroops", &[army.id], "troops", troops);
            }
        }
    }

    fn work_site(&mut self, site: u64) {
        let Some(home) = self.one_of("Structure", &HOMES) else { return };
        let Some((col, row)) = self.land.places.get(&site).copied() else { return self.open_camp(site, home) };
        let count = self.dice.below(3);
        let camp = |clear: Value| json!({ "category": CAMP_CATEGORY, "initial_guard_count": 3, "alt": false, "col": col, "row": row, "clear": clear });
        if count > 0 {
            return self.guard(site, 0, count);
        }
        self.delete("Guard", &[site, 0]);
        self.set("ExpeditionSite", &[site], camp(json!({ "explorer_id": FIRST_ARMY, "home_id": home })));
        self.leave(site);
        self.delete("Structure", &[site]);
        self.store(home);
        self.story(self.owner_of(home), site);
        self.paths.camps_cleared += 1;
    }

    fn open_camp(&mut self, site: u64, home: u64) {
        if self.row("ExpeditionSite", &[site]).is_some() {
            return;
        }
        let layer = self.dice.below(DEEP);
        let place = self.place_in(home, layer);
        self.set("Structure", &[site], json!({ "owner": NOBODY, "base": { "category": CAMP_CATEGORY }, "metadata": { "realm_id": 0 } }));
        let (col, row) = self.stand(site, place, true);
        self.set("ExpeditionSite", &[site], json!({ "category": CAMP_CATEGORY, "initial_guard_count": 3, "alt": false, "col": col, "row": row }));
        self.guard(site, 0, 3);
    }

    fn guard(&mut self, site: u64, slot: u64, count: u64) {
        self.set("Guard", &[site, slot], json!({ "troops": { "count": count } }));
    }

    fn store(&mut self, home: u64) {
        let (resource, balance) = (1 + self.dice.below(2), self.dice.below(3));
        match balance {
            0 if self.row("ResourceBalance", &[home, resource]).is_some() => self.delete("ResourceBalance", &[home, resource]),
            _ => self.set("ResourceBalance", &[home, resource], json!({ "balance": balance })),
        }
    }

    fn open_deep_site(&mut self, site: u64) {
        let day = self.land.day;
        match self.number("DeepSite", &[site], "day") {
            Some(opened) if opened == day => return,
            Some(_) => {
                self.paths.freed_sites += u64::from(self.number("DeepSite", &[site], "aspect") != Some(NOBODY));
                self.empty_deep_site(site, NOBODY);
            }
            None => {
                self.set("Structure", &[site], json!({ "owner": NOBODY, "base": { "category": DEEP_CATEGORY }, "metadata": { "realm_id": 0 } }));
                let place = self.place_in(HOMES[0], DEEP);
                self.stand(site, place, true);
            }
        }
        self.set("DeepSite", &[site], json!({ "kind": 1, "ring": 1, "day": day, "aspect": NOBODY }));
        self.guard(site, 0, 3);
    }

    fn empty_deep_site(&mut self, site: u64, owner: u64) {
        for slot in 0..GUARD_SLOTS {
            self.empty_slot(site, slot);
        }
        if self.owner_of(site) != owner {
            self.change("Structure", &[site], "owner", json!(owner));
        }
    }

    fn empty_slot(&mut self, site: u64, slot: u64) {
        for model in ["GarrisonSlot", "Guard"] {
            if self.row(model, &[site, slot]).is_some() {
                self.delete(model, &[site, slot]);
            }
        }
    }

    fn meet_at_a_deep_site(&mut self, site: u64) {
        self.open_deep_site(site);
        let Some(home) = self.one_of("Structure", &HOMES) else { return };
        match self.number("DeepSite", &[site], "aspect") == Some(self.aspect_of(home)) {
            true => self.garrison(site, home),
            false => self.besiege(site, home),
        }
    }

    fn garrison(&mut self, site: u64, home: u64) {
        let held: Vec<Option<u64>> = (0..GUARD_SLOTS).map(|slot| self.number("GarrisonSlot", &[site, slot], "home")).collect();
        let own = held.iter().position(|held| *held == Some(home));
        let Some(slot) = own.or_else(|| held.iter().position(Option::is_none)).map(|slot| slot as u64) else { return };
        if own.is_some() && self.dice.one_in(3) {
            return self.empty_slot(site, slot);
        }
        if own.is_none() {
            self.set("GarrisonSlot", &[site, slot], json!({ "home": home }));
        }
        let count = 1 + self.dice.below(3);
        self.guard(site, slot, count);
    }

    fn besiege(&mut self, site: u64, home: u64) {
        let guarded = |author: &Self| (0..GUARD_SLOTS).rev().find(|slot| author.row("Guard", &[site, *slot]).is_some());
        if let Some(slot) = guarded(self) {
            let left = self.dice.below(2);
            if left > 0 {
                return self.guard(site, slot, left);
            }
            self.empty_slot(site, slot);
        }
        if guarded(self).is_none() {
            self.take_deep_site(site, home);
        }
    }

    fn take_deep_site(&mut self, site: u64, home: u64) {
        let (owner, aspect, day) = (self.owner_of(home), self.aspect_of(home), self.land.day);
        self.paths.captures += u64::from(self.number("DeepSite", &[site], "aspect") != Some(NOBODY));
        self.empty_deep_site(site, owner);
        self.set("DeepSite", &[site], json!({ "kind": 1, "ring": 1, "day": day, "aspect": aspect }));
        self.story(owner, site);
    }

    fn raise_a_hyperstructure(&mut self) {
        let aspect = self.dice.pick(&TABLES.aspects) as u64;
        let height = self.number("AspectHyperstructure", &[aspect], "height").unwrap_or(0) + 1;
        self.set("AspectHyperstructure", &[aspect], json!({ "height": height }));
    }

    fn buy_an_item(&mut self) {
        let (account, count) = (self.dice.pick(&ACCOUNTS), self.dice.below(3));
        self.set("AccountItem", &[account, 0], json!({ "count": count }));
    }

    fn put_on_a_skin(&mut self) {
        let Some(home) = self.a_home() else { return };
        let skin = self.dice.below(5);
        self.set("RealmSkin", &[home], json!({ "family": skin }));
    }

    fn enter(&mut self) {
        let (owner, player) = (self.dice.pick(&ACCOUNTS), self.dice.pick(&ACCOUNTS));
        let player = *self.land.players.entry(owner).or_insert(player);
        if self.row("PlayerEntry", &[owner]).is_none() {
            self.set("PlayerEntry", &[owner], json!({ "player": player }));
        }
    }

    fn write_the_same_again(&mut self) {
        let again: Vec<Name> = self.land.rows.keys().filter(|(model, _)| REWRITTEN.contains(model)).cloned().collect();
        let name = again[self.dice.below(again.len() as u64) as usize].clone();
        let row = self.land.rows[&name].clone();
        let parts: Vec<&str> = PARTS.iter().filter(|(model, _)| *model == name.0).map(|(_, member)| *member).collect();
        if parts.is_empty() || self.dice.one_in(2) {
            return self.write(name, Written::Row(row));
        }
        let member = self.dice.pick(&parts);
        self.write(name, Written::Member(member.into(), row[member].clone()));
    }

    fn hand_a_realm_over(&mut self) {
        let Some(home) = self.one_of("Structure", &HOMES) else { return };
        let owner = self.dice.pick(&ACCOUNTS);
        self.change("Structure", &[home], "owner", json!(owner));
    }

    fn change_a_rule(&mut self) {
        match self.dice.below(4) {
            0 if !self.land.ended => {
                self.land.ended = true;
                let end = self.land.now + self.dice.below(LONGEST_DAY);
                self.change("GameRegistry", &[], "end_at", json!(end));
            }
            1 if self.land.releases < RELEASES.len() => self.move_to_the_next_release(),
            _ => self.write_the_same_again(),
        }
    }

    fn move_to_the_next_release(&mut self) {
        let (created, release) = (RELEASES[0], RELEASES[self.land.releases]);
        self.set("GameRelease", &[], json!({ "release_id": release, "created_release_id": created }));
        if self.land.releases == 0 {
            self.set("GameOverrides", &[], json!({}));
        }
        self.land.releases += 1;
        self.land.day = 0;
    }

    fn act(&mut self) {
        let place = self.dice.pick(&ARMY_PLACES);
        if self.land.jumps && self.dice.one_in(6) {
            return self.hand_a_realm_over();
        }
        match self.dice.below(22) {
            0 | 20 => {
                let home = self.dice.pick(&HOMES);
                self.settle(home);
            }
            1..=4 => self.march(place),
            5..=7 => self.fight(place),
            8 | 9 => {
                let site = self.dice.pick(&SITES);
                self.work_site(site);
            }
            10..=12 => {
                let site = self.dice.pick(&DEEP_SITES);
                self.meet_at_a_deep_site(site);
            }
            15 => self.raise_a_hyperstructure(),
            16 => self.buy_an_item(),
            17 | 18 => {
                if let Some(home) = self.a_home() {
                    self.store(home);
                }
            }
            13 => self.put_on_a_skin(),
            14 => self.enter(),
            21 => self.change_a_rule(),
            _ => self.write_the_same_again(),
        }
    }
}

fn encode(registry: &Registry, ty: &str, value: &Value, felts: &mut Vec<Felt>) {
    match registry.schema.types.get(ty) {
        _ if ty == "()" => {}
        Some(TypeDefinition::Struct { members }) => {
            for member in members {
                encode(registry, &member.ty, value.get(&member.name).unwrap_or(&Value::Null), felts);
            }
        }
        Some(TypeDefinition::Enum { variants }) => {
            let chosen = match (ty, value) {
                ("core::bool", value) => variants.iter().position(|variant| (variant.name == "True") == (value == &Value::Bool(true))),
                (ty, Value::Null) if ty.starts_with("core::option::Option::<") => variants.iter().position(|variant| variant.name == "None"),
                _ => Some(0),
            };
            let ordinal = chosen.expect("a variant for the value");
            felts.push(Felt::from_u64(variants[ordinal].wire_id.unwrap_or(ordinal as u64)));
            encode(registry, &variants[ordinal].ty, value, felts);
        }
        None => felts.push(crate::values::felt(value).unwrap_or_default()),
    }
}

fn framed(felts: Vec<Felt>) -> impl Iterator<Item = Felt> {
    std::iter::once(Felt::from_u64(felts.len() as u64)).chain(felts)
}

fn story_event(registry: &Registry, index: usize, hash: &str, (owner, entity): (u64, u64)) -> RawEvent {
    let layout = registry.layouts.iter().find(|known| known.name == STORY).unwrap();
    let (_, version) = layout.projection.unwrap();
    let story = json!({ "previous_owner": NOBODY, "new_owner": owner });
    let values = json!({ "version": version, "game_id": GAME, "owner": owner, "entity_id": entity, "tx_hash": hash, "timestamp": START });
    let mut keys = layout.prefix.clone();
    let mut data = Vec::new();
    for member in &layout.members {
        let felts = if member.kind.as_deref() == Some("key") { &mut keys } else { &mut data };
        match registry.schema.types.get(&member.ty) {
            Some(TypeDefinition::Enum { variants }) if member.name == "story" => {
                let position = variants.iter().position(|variant| variant.name == "StructureCapturedStory").unwrap();
                felts.push(Felt::from_u64(variants[position].wire_id.unwrap_or(position as u64)));
                encode(registry, &variants[position].ty, &story, felts);
            }
            _ => encode(registry, &member.ty, &values[&member.name], felts),
        }
    }
    RawEvent { index: index as u64, keys, data }
}

fn raw_event(registry: &Registry, index: usize, hash: &str, write: &Write) -> RawEvent {
    if let Written::Story { owner, entity } = write.written {
        return story_event(registry, index, hash, (owner, entity));
    }
    let (name, keys) = &write.name;
    let model = &registry.models[registry.model(name).unwrap()];
    let layout = match write.written {
        Written::Row(_) => "RowSet",
        Written::Member(..) => "RowMemberSet",
        Written::Nothing => "RowDeleted",
        Written::Story { .. } => unreachable!("a story is no row"),
    };
    let mut header = registry.layouts.iter().find(|known| known.name == layout).unwrap().prefix.clone();
    header.extend([Felt::from_u64(1), model.identity]);
    let mut values = Vec::new();
    match &write.written {
        Written::Row(row) => {
            for member in &model.members {
                encode(registry, &member.ty, row.get(&member.name).unwrap_or(&Value::Null), &mut values);
            }
        }
        Written::Member(name, value) => {
            let position = model.members.iter().position(|member| member.name == *name).unwrap();
            header.push(model.member_ids[position]);
            encode(registry, &model.members[position].ty, value, &mut values);
        }
        Written::Nothing | Written::Story { .. } => {}
    }
    let mut data: Vec<Felt> = framed(keys.iter().copied().map(Felt::from_u64).collect()).collect();
    if !matches!(write.written, Written::Nothing) {
        data.extend(framed(values));
    }
    RawEvent { index: index as u64, keys: header, data }
}

fn raw_events(registry: &Registry, play: &Play) -> Vec<RawEvent> {
    play.writes.iter().enumerate().map(|(index, write)| raw_event(registry, index, &play.hash, write)).collect()
}

#[derive(Clone)]
struct Mined {
    number: u64,
    timestamp: u64,
    plays: Vec<Rc<Play>>,
}

impl Mined {
    fn block(&self, registry: &Registry, status: &str) -> Block {
        Block {
            number: self.number,
            timestamp: self.timestamp,
            status: Some(status.into()),
            hashes: self.plays.iter().map(|play| play.hash.clone()).collect(),
            transactions: self.plays.iter().map(|play| raw_events(registry, play)).collect(),
        }
    }
}

struct Node {
    closed: VecDeque<Mined>,
    open: Mined,
    wire: VecDeque<Rc<Play>>,
    history: Vec<Rc<Play>>,
    taken: u64,
}

impl Node {
    fn new() -> Node {
        let open = Mined { number: FIRST_BLOCK + 1, timestamp: START + 1, plays: Vec::new() };
        Node { closed: VecDeque::new(), open, wire: VecDeque::new(), history: Vec::new(), taken: 0 }
    }

    fn take(&mut self, play: Rc<Play>) {
        self.open.plays.push(play.clone());
        self.wire.push_back(play.clone());
        self.history.push(play);
        self.taken += 1;
    }

    fn forget_the_open_block(&mut self) -> Vec<Rc<Play>> {
        self.history.truncate(self.history.len() - self.open.plays.len());
        std::mem::take(&mut self.open.plays)
    }

    fn close_block(&mut self) {
        let next = Mined { number: self.open.number + 1, timestamp: self.open.timestamp + 1, plays: Vec::new() };
        self.closed.push_back(std::mem::replace(&mut self.open, next));
    }
}

#[derive(Clone, Copy)]
struct Walk {
    jumps: bool,
    forgets: bool,
}

type Rows = BTreeMap<(String, String), String>;

#[derive(Deserialize)]
struct ToldRow {
    key: String,
    model: Option<String>,
    value: Option<Box<RawValue>>,
}

#[derive(Deserialize)]
struct Told {
    #[serde(default)]
    preconfirmed: bool,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    rows: Vec<ToldRow>,
    #[serde(default)]
    set: Vec<ToldRow>,
    #[serde(default)]
    del: Vec<ToldRow>,
}

type Place = (u64, u64);
type Stories = Vec<(String, Option<Place>)>;

fn place_of(story: &RawValue) -> Place {
    let story: Value = serde_json::from_str(story.get()).unwrap();
    let member = |name: &str| story["event_position"][name].as_u64().unwrap_or_else(|| panic!("a confirmed story names its {name}: {story}"));
    (member("block_number"), member("transaction_index"))
}

fn hold(rows: &mut Rows, stories: &mut Stories, text: &str) {
    let told: Told = serde_json::from_str(text).unwrap();
    for row in told.set.into_iter().chain(told.rows) {
        let model = row.model.or_else(|| told.model.clone()).unwrap();
        if model == STORY {
            stories.push((row.key, (!told.preconfirmed).then(|| place_of(&row.value.unwrap()))));
            continue;
        }
        rows.insert((model, row.key), row.value.unwrap().get().to_string());
    }
    for row in told.del {
        rows.remove(&(row.model.unwrap(), row.key));
    }
}

enum Seat {
    Away,
    Joining { ticket: u64, captured: Captured },
    Watching { told: mpsc::Receiver<Outgoing>, rows: Rows, saw: Option<HashSet<String>>, settled: HashSet<String> },
}

struct Watcher {
    selection: Selection,
    seat: Seat,
}

fn watchers() -> Vec<Watcher> {
    let account = |account: u64| Some(format!("0x{account:x}"));
    let named = |actor, visit| Watcher { selection: Selection { game: GAME, actor, visit }, seat: Seat::Away };
    vec![
        named(account(ACCOUNTS[0]), None),
        named(account(ACCOUNTS[1]), None),
        named(account(ACCOUNTS[2]), account(ACCOUNTS[0])),
        named(None, account(ACCOUNTS[1])),
        named(None, None),
    ]
}

struct Table {
    shared: Arc<Shared>,
    base: herald::fold::Fold,
    opening: World,
    land: Land,
}

struct Order<'a> {
    table: &'a Table,
    projection: Frontier,
    stream: Stream,
    pending: Vec<Rc<Play>>,
    listed: Vec<Rc<Play>>,
    published: HashSet<String>,
    node: Node,
    forgets: bool,
    worked: Option<Mined>,
    land: Land,
    land_before_the_open_block: Land,
    dice: Dice,
    watchers: Vec<Watcher>,
    seen: HashSet<String>,
    due: Vec<(Rc<Play>, Option<Place>)>,
    trace: Vec<String>,
    paths: Paths,
    late: BTreeSet<&'static str>,
    forgotten: Vec<Rc<Play>>,
}

fn fresh_rows(shared: &Shared, selection: &Selection) -> Result<Rows, String> {
    let head = shared.head();
    let scope = shared.view(&head).scope(selection.game, selection.actor.as_deref(), selection.visit.as_deref())?;
    let rows = head.preconfirmed.scope_snapshot(&shared.registry, selection.game, &scope, None)?;
    let name = |model: usize| shared.registry.models[model].name.clone();
    Ok(rows.into_iter().flat_map(|(model, rows)| rows.into_iter().map(move |row| ((name(model), row.key.to_string()), row.json.to_string()))).collect())
}

fn seen_owners(shared: &Shared, selection: &Selection) -> Result<HashSet<String>, String> {
    let head = shared.head();
    let keys = shared.view(&head).scope(selection.game, selection.actor.as_deref(), selection.visit.as_deref())?.keys()?;
    Ok(keys.into_iter().filter(|key| key == "*" || key.starts_with("owners:")).collect())
}

fn stories_due(owners: &HashSet<String>, plays: &[(Rc<Play>, Option<Place>)]) -> Stories {
    let mut due = Stories::new();
    for (play, place) in plays {
        for (index, write) in play.writes.iter().enumerate() {
            let Written::Story { owner, .. } = write.written else { continue };
            if owners.contains("*") || owners.contains(&format!("owners:{owner}")) {
                due.push((row_key(&[Felt::parse(&play.hash).unwrap(), Felt::from_u64(index as u64)]).unwrap(), *place));
            }
        }
    }
    due
}

fn untrue(heard: &Stories, before: &Stories, after: &Stories) -> Option<String> {
    let missed = before.iter().filter(|story| after.contains(story) && !heard.contains(story)).map(|story| ("missed", story));
    let stray = heard.iter().filter(|story| story.1.is_some() && !before.contains(story) && !after.contains(story)).map(|story| ("stray", story));
    let twice = heard.iter().enumerate().filter(|(index, story)| heard[..*index].contains(story)).map(|(_, story)| ("twice", story));
    let wrong: Vec<String> = missed.chain(stray).chain(twice).map(|(how, (key, place))| format!("{how} {STORY}-{} {key} {place:?}", if place.is_none() { "waiting" } else { "confirmed" })).collect();
    (!wrong.is_empty()).then(|| wrong.join("; "))
}

fn kind_of(fault: &str) -> String {
    let rows = fault.rsplit(": ").next().unwrap_or_default().split("; ");
    let kinds: BTreeSet<String> = rows.map(|row| row.split(' ').take(2).collect::<Vec<_>>().join(" ")).collect();
    kinds.into_iter().collect::<Vec<_>>().join(", ")
}

fn unlike(has: &Rows, fresh: &Rows) -> Option<String> {
    let told = |verb: &str, (model, key): &(String, String)| format!("{verb} {model} {key}");
    let missing = fresh.keys().filter(|name| !has.contains_key(*name)).map(|name| told("missing", name));
    let extra = has.keys().filter(|name| !fresh.contains_key(*name)).map(|name| told("kept", name));
    let old = fresh.iter().filter(|(name, row)| has.get(*name).is_some_and(|held| held != *row)).map(|(name, _)| told("old", name));
    let all: Vec<String> = missing.chain(extra).chain(old).collect();
    (!all.is_empty()).then(|| all.join("; "))
}

impl Order<'_> {
    fn new(table: &Table, seed: u64, walk: Walk) -> Order<'_> {
        *table.shared.hub.lock() = Hub::default();
        table.shared.publish(&table.opening);
        let projection = Frontier::new(table.shared.clone(), String::new(), Rpc::new("http://127.0.0.1:9"));
        let mut stream = Stream::new(registry_with_releases());
        stream.restore(FIRST_BLOCK, table.base.clone());
        let land = Land { jumps: walk.jumps, ..table.land.clone() };
        Order {
            table,
            projection, stream, pending: Vec::new(), listed: Vec::new(), published: HashSet::new(),
            node: Node::new(),
            forgets: walk.forgets,
            worked: None,
            land_before_the_open_block: land.clone(),
            land,
            dice: Dice(seed),
            watchers: watchers(),
            seen: HashSet::new(),
            due: Vec::new(),
            trace: Vec::new(),
            paths: Paths::default(),
            late: BTreeSet::new(),
            forgotten: Vec::new(),
        }
    }

    fn registry(&self) -> &Registry {
        &self.table.shared.registry
    }

    fn play(&mut self) {
        self.land.now = self.node.open.timestamp;
        let mut author = Author { land: &mut self.land, dice: &mut self.dice, writes: Vec::new(), paths: &mut self.paths };
        for _ in 0..=author.dice.below(3) {
            author.act();
        }
        let hash = Felt::from_u64(0x1000 + self.node.taken).hex();
        let play = Rc::new(Play { hash, block: self.node.open.number, writes: author.writes });
        self.trace.push(format!("play {} writes {:?}", play.hash, play.writes));
        let founds = play.writes.iter().any(|write| write.name.0 == "HomeAspect");
        self.node.take(play);
        if founds && self.dice.one_in(3) {
            self.lose_the_connection();
        }
    }

    fn hear_one(&mut self) -> bool {
        let Some(play) = self.node.wire.pop_front() else { return false };
        self.trace.push(format!("hear {}", play.hash));
        self.count_heard_too_early(&play);
        if play.block < self.stream.next_block() || self.seen.contains(&play.hash) {
            self.paths.late_receipts += 1;
        } else {
            self.pending.push(play);
            self.push_current();
        }
        true
    }

    fn deliver(&mut self, block: Block, target: u64) {
        if let Some(pending) = self.stream.prepare(&block, Some(target)).unwrap() {
            self.publish(pending);
        }
    }

    fn publish(&mut self, pending: herald::stream::Pending) {
        let before = self.projection.before(&pending.batch).unwrap();
        let staged = self.projection.stage(&pending.batch, &before).unwrap();
        self.projection.staged.lock().replace(staged);
        let (_, mut updates) = self.stream.subscribe();
        self.stream.publish_with(pending, |stream, batch| self.projection.published(SLUG, stream, Some(batch)));
        let entry = updates.try_recv().unwrap();
        self.published.clear();
        if entry.preconfirmed {
            self.published.extend(entry.hashes.iter().cloned());
        }
    }

    fn push_current(&mut self) {
        for play in std::mem::take(&mut self.pending) {
            if play.block > self.stream.next_block() {
                self.pending.push(play);
            } else if play.block == self.stream.next_block() && !self.seen.contains(&play.hash) {
                self.push(play);
            }
        }
    }

    fn push(&mut self, play: Rc<Play>) {
        let mut plays = self.listed.clone();
        plays.push(play.clone());
        let open = Mined { number: play.block, timestamp: self.node.open.timestamp, plays };
        match self.stream.prepare_push(&open.block(self.registry(), "PRE_CONFIRMED")) {
            Ok(Some(pending)) => {
                self.listed = open.plays;
                self.seen.insert(play.hash.clone());
                self.due.push((play, None));
                self.publish(pending);
            }
            Ok(None) => panic!("a new push must produce a batch"),
            Err(error) => {
                let missing = error.downcast_ref::<herald::stream::IncompletePush>().unwrap();
                assert_eq!(missing.block, play.block);
                assert_eq!(missing.transaction_hash, play.hash);
                self.hold_every_waiting_play().unwrap();
                if self.node.open.number == play.block {
                    self.list_open(&self.node.open.clone());
                }
            }
        }
    }

    fn count_heard_too_early(&mut self, heard: &Play) {
        let earlier = self.node.history.iter().take_while(|play| play.hash != heard.hash);
        let unheard: Vec<&Write> = earlier.filter(|play| !self.seen.contains(&play.hash)).flat_map(|play| &play.writes).collect();
        self.late.extend(unheard.iter().map(|write| write.name.0));
        let founded: Vec<u64> = unheard.iter().filter(|write| write.name.0 == "HomeAspect").map(|write| write.name.1[1]).collect();
        let of_a_home = |write: &&Write| ["ArmySlot", "RealmSkin", "ResourceBalance"].contains(&write.name.0) && founded.contains(&write.name.1[1]);
        self.paths.before_founding += heard.writes.iter().filter(of_a_home).count() as u64;
    }

    fn lose_the_connection(&mut self) {
        self.trace.push(format!("lose {} receipts", self.node.wire.len()));
        self.paths.lost_receipts += self.node.wire.len() as u64;
        self.node.wire.clear();
    }

    fn fail_to_hand_over(&mut self) {
        self.trace.push("a hand-over that fails".into());
        let before: Vec<_> = self.stream.overlay_transactions().iter().map(|tx| tx.hash.clone()).collect();
        self.projection.handover_begin();
        self.projection.handover_abort();
        assert_eq!(before, self.table.shared.head().world.overlay.transactions.iter().map(|tx| tx.hash.clone()).collect::<Vec<_>>());
        self.paths.retained += before.len() as u64;
    }

    fn close_block(&mut self) {
        self.node.close_block();
        self.land_before_the_open_block = self.land.clone();
    }

    fn forget_the_open_block(&mut self) {
        let forgotten = self.node.forget_the_open_block();
        self.trace.push(format!("the node forgets its open block of {}", forgotten.len()));
        self.paths.forgotten += forgotten.iter().filter(|play| self.seen.contains(&play.hash)).count() as u64;
        self.forgotten.extend(forgotten);
        if self.dice.one_in(2) {
            self.lose_the_connection();
        }
        let players = std::mem::take(&mut self.land.players);
        self.land = Land { players, ..self.land_before_the_open_block.clone() };
        self.land.day = self.today();
    }

    fn today(&self) -> u64 {
        if self.land.releases > 0 { 0 } else { day_at(&self.table.opening, self.node.open.timestamp) }
    }

    fn turn_the_day(&mut self) {
        self.node.open.timestamp += LONGEST_DAY;
        self.land.day = self.today();
        self.trace.push(format!("day {} at {}", self.land.day, self.node.open.timestamp));
        self.paths.turns += 1;
    }

    fn tell_the_clock(&mut self) {
        self.trace.push("clock".into());
        let shared = &self.table.shared;
        let mut world = shared.head().world.clone();
        world.clock = world.clock.max(self.node.open.timestamp as i64);
        shared.publish(&world);
        shared.publish_heads(&mut shared.hub.lock(), self.node.open.number, world.clock, true);
    }

    fn work_blocks(&mut self, blocks: usize) -> Option<Mined> {
        let mined: Vec<Mined> = self.node.closed.drain(..blocks).collect();
        let last = mined.last()?.clone();
        self.trace.push(format!("work blocks {} to {}", mined[0].number, last.number));
        self.count_confirmed(&mined);
        self.due.extend(mined.iter().flat_map(|block| (0..).zip(&block.plays).map(|(index, play)| (play.clone(), Some((block.number, index))))));
        for block in &mined {
            self.deliver(block.block(self.registry(), "ACCEPTED_ON_L2"), last.number);
        }
        self.listed.clear();
        self.worked = Some(last.clone());
        Some(last)
    }

    fn answer_about_the_open_block(&mut self) -> Mined {
        if self.forgets
            && self.dice.one_in(4)
            && let Some(worked) = &self.worked
        {
            self.paths.old_answers += 1;
            return worked.clone();
        }
        self.node.open.clone()
    }

    fn count_confirmed(&mut self, mined: &[Mined]) {
        let confirmed: HashSet<&str> = mined.iter().flat_map(|block| block.plays.iter().map(|play| play.hash.as_str())).collect();
        let waiting: Vec<&Rc<Play>> = self.node.history.iter().filter(|play| (self.seen.contains(&play.hash) || self.pending.iter().any(|p| p.hash == play.hash)) && !confirmed.contains(play.hash.as_str())).collect();
        let still_open: HashSet<&str> = self.node.closed.iter().chain([&self.node.open]).flat_map(|block| block.plays.iter().map(|play| play.hash.as_str())).collect();
        let waiting: Vec<&Name> = waiting.iter().filter(|play| still_open.contains(play.hash.as_str())).inspect(|_| self.paths.carried_plays += 1).flat_map(|play| play.writes.iter().map(|write| &write.name)).collect();
        for play in mined.iter().flat_map(|block| &block.plays) {
            if self.seen.insert(play.hash.clone()) {
                self.paths.unseen_confirmed += 1;
                self.paths.unseen_under_waiting += play.writes.iter().filter(|write| waiting.contains(&&write.name)).count() as u64;
            }
        }
        self.paths.blocks_together += u64::from(mined.len() > 1);
    }

    fn read_the_open_block(&mut self) -> Result<(), String> {
        if !self.node.closed.is_empty() && !self.forgets {
            return Ok(());
        }
        let asked = self.answer_about_the_open_block();
        if self.forgets && self.dice.one_in(2) {
            self.play();
            if let Some(play) = self.node.wire.pop_front() {
                self.paths.heard_while_asking += 1;
                self.pending.push(play);
            }
        }
        self.trace.push(format!("read open block {} of {}", asked.number, asked.plays.len()));
        let next = self.stream.next_block();
        self.paths.answers_ahead += u64::from(asked.number > next);
        if asked.number == next {
            self.list_open(&asked);
            self.check()?;
        }
        self.push_current();
        Ok(())
    }

    fn list_open(&mut self, asked: &Mined) {
        self.listed = asked.plays.clone();
        self.deliver(asked.block(self.registry(), "PRE_CONFIRMED"), asked.number - 1);
        let unseen: Vec<Rc<Play>> = asked.plays.iter().filter(|play| !self.seen.contains(&play.hash)).cloned().collect();
        let mut writers: BTreeMap<&Name, HashSet<&str>> = BTreeMap::new();
        for play in &unseen {
            for write in &play.writes {
                writers.entry(&write.name).or_default().insert(&play.hash);
            }
        }
        self.paths.read_at_once += writers.values().filter(|plays| plays.len() > 1).count() as u64;
        self.due.extend(unseen.iter().map(|play| (play.clone(), None)));
        self.seen.extend(unseen.iter().map(|play| play.hash.clone()));
    }

    fn reconcile(&mut self) -> Result<(), String> {
        let blocks = self.dice.below(self.node.closed.len() as u64 + 1) as usize;
        let Some(last) = self.work_blocks(blocks) else { return Ok(()) };
        self.check()?;
        if self.dice.one_in(2) {
            self.hear_one();
            self.check()?;
        }
        self.read_the_open_block()?;
        self.check()?;
        self.trace.push(format!("head {}", last.number));
        self.projection.caught_up(SLUG, &self.stream);
        self.check()
    }

    fn step(&mut self) -> Result<(), String> {
        if self.forgets && self.dice.one_in(8) {
            self.forget_the_open_block();
        }
        match self.dice.below(21) {
            0..=7 => {
                self.play();
                let deafness = if self.land.jumps { 8 } else { 2 };
                while self.dice.one_in(deafness) && self.hear_one() {
                    self.check()?;
                }
            }
            8 | 9 => {
                self.hear_one();
            }
            10..=12 => self.close_block(),
            13..=15 => self.reconcile()?,
            16 => self.lose_the_connection(),
            17 | 18 => self.read_the_open_block()?,
            19 => self.fail_to_hand_over(),
            _ => match self.dice.one_in(3) {
                true => self.turn_the_day(),
                false => self.tell_the_clock(),
            },
        }
        self.check()?;
        self.come_and_go();
        self.check()
    }

    fn come_and_go(&mut self) {
        let shared = &self.table.shared;
        for watcher in &mut self.watchers {
            if !self.dice.one_in(3) {
                continue;
            }
            let selection = &watcher.selection;
            let head = shared.head();
            let mut hub = shared.hub.lock();
            watcher.seat = match std::mem::replace(&mut watcher.seat, Seat::Away) {
                Seat::Away => {
                    let ticket = hub.begin_capture(selection);
                    match Captured::new(selection, &shared.view(&head)) {
                        Ok(captured) => Seat::Joining { ticket, captured },
                        Err(_) => {
                            hub.end_capture(GAME, ticket);
                            Seat::Away
                        }
                    }
                }
                Seat::Joining { ticket, captured } => {
                    let (sender, told) = mpsc::channel(100_000);
                    match hub.attach(ticket, selection, captured, sender, &shared.view(&head)) {
                        Ok(_) => {
                            self.paths.joins += 1;
                            Seat::Watching { told, rows: Rows::new(), saw: None, settled: HashSet::new() }
                        }
                        Err(_) => {
                            hub.end_capture(GAME, ticket);
                            Seat::Away
                        }
                    }
                }
                watching => watching,
            };
        }
    }

    fn check(&mut self) -> Result<(), String> {
        if !self.stream.stopped_games().is_empty() {
            return Err(format!("Stopped games: {:?}", self.stream.stopped_games()));
        }
        self.hold_every_waiting_play()?;
        self.hold_no_play_of_a_closed_block()?;
        let due = std::mem::take(&mut self.due);
        for watcher in &mut self.watchers {
            let Seat::Watching { told, rows, saw, settled } = &mut watcher.seat else { continue };
            let mut heard = Stories::new();
            let ended = loop {
                match told.try_recv() {
                    Ok(Outgoing::Text(text)) => hold(rows, &mut heard, &text.text()),
                    Ok(Outgoing::Close(_, reason)) => break Some(reason),
                    Err(mpsc::error::TryRecvError::Empty) => break None,
                    Err(mpsc::error::TryRecvError::Disconnected) => break Some("dropped".into()),
                }
            };
            let who = format!("actor {:?} visit {:?}", watcher.selection.actor, watcher.selection.visit);
            for (story, place) in &heard {
                if place.is_some() {
                    settled.insert(story.clone());
                } else if settled.contains(story) {
                    return Err(format!("{who}: waiting {STORY}-again {story} after its block told it"));
                }
            }
            match (ended, fresh_rows(&self.table.shared, &watcher.selection)) {
                (None, Ok(fresh)) => {
                    if let Some(unlike) = unlike(rows, &fresh) {
                        return Err(format!("{who}: {unlike}"));
                    }
                    let sees = seen_owners(&self.table.shared, &watcher.selection)?;
                    let told_now = stories_due(&sees, &due);
                    let wrong = saw.as_ref().and_then(|saw| untrue(&heard, &stories_due(saw, &due), &told_now));
                    if let Some(wrong) = wrong {
                        return Err(format!("{who}: {wrong}"));
                    }
                    *saw = Some(sees);
                    self.paths.stories += told_now.len() as u64;
                }
                (None, Err(_)) => {}
                (Some(_), Err(_)) => {
                    self.paths.ended_streams += 1;
                    watcher.seat = Seat::Away;
                }
                (Some(reason), Ok(_)) => return Err(format!("{who}: the stream ended though its view can be read: {reason}")),
            }
        }
        Ok(())
    }

    fn hold_every_waiting_play(&self) -> Result<(), String> {
        let mut waiting = self.node.closed.iter().chain([&self.node.open]).flat_map(|block| &block.plays);
        match waiting.find(|play| !play.writes.is_empty() && self.seen.contains(&play.hash) && !self.published.contains(&play.hash)) {
            Some(play) => Err(format!("dropped a waiting play the node still holds {}", play.hash)),
            None => Ok(()),
        }
    }

    fn hold_no_play_of_a_closed_block(&self) -> Result<(), String> {
        let world = &self.table.shared.head().world;
        let open = self.node.closed.iter().chain([&self.node.open]).flat_map(|block| &block.plays);
        let forgotten = self.forgotten.iter().filter(|play| play.block > world.confirmed_block);
        let waiting: HashSet<&str> = open.chain(forgotten).map(|play| play.hash.as_str()).collect();
        match world.overlay.transactions.iter().find(|receipt| !waiting.contains(receipt.hash.as_str())) {
            Some(receipt) => Err(format!("held a play of a closed block {}", receipt.hash)),
            None => Ok(()),
        }
    }

    fn settle(&mut self) -> Result<(), String> {
        self.forgets = false;
        self.close_block();
        while !self.node.closed.is_empty() {
            self.reconcile()?;
        }
        self.hold_the_rows_of_the_nodes_plays()
    }

    fn hold_the_rows_of_the_nodes_plays(&self) -> Result<(), String> {
        let registry = &self.table.shared.registry;
        let mut reference = Stream::new(registry_with_releases());
        reference.restore(FIRST_BLOCK, self.table.base.clone());
        let block = Mined { number: FIRST_BLOCK+1, timestamp: self.node.open.timestamp, plays: self.node.history.clone() };
        reference.apply(&block.block(registry,"ACCEPTED_ON_L2"))?;
        let plain = Fold::index(registry,&self.table.shared.definitions,&reference.confirmed().unwrap().1)?;
        let held = |fold: &Fold| -> Rows {
            let rows = |model: usize| fold.game_rows(model, GAME).map(move |row| ((registry.models[model].name.clone(), row.key.to_string()), row.json.to_string()));
            (0..registry.models.len()).flat_map(rows).collect()
        };
        let world = &self.table.shared.head().world;
        for (which, fold) in [("the store", &world.fold), ("the waiting rows", &world.overlay.fold)] {
            if let Some(unlike) = unlike(&held(fold), &held(&plain)) {
                return Err(format!("{which}: {unlike}"));
            }
        }
        Ok(())
    }

    fn walk(&mut self) -> Result<(), String> {
        for _ in 0..STEPS {
            self.step()?;
        }
        self.settle()?;
        self.name_every_table_that_gives_a_row_its_keys()
    }

    fn name_every_table_that_gives_a_row_its_keys(&self) -> Result<(), String> {
        let head = self.table.shared.head();
        let view = self.table.shared.view(&head);
        let (fold, spacing) = (&head.preconfirmed.fold, view.spacing(GAME)?);
        let reader = Noted { reader: &view.reader(GAME), tables: RefCell::default() };
        for (index, model) in self.registry().models.iter().enumerate() {
            for row in fold.model_rows(index) {
                row_keys_with_allies(&model.name, &row.value(), spacing, &reader)?;
            }
        }
        for table in reader.tables.into_inner() {
            let index = self.registry().model(&table).ok_or("a table the schema does not name")?;
            if let Some(row) = fold.model_rows(index).next()
                && keys_read_through(&table, &row.value(), None)?.is_empty()
            {
                return Err(format!("a row's keys are read through {table}, and keys_read_through does not name it"));
            }
        }
        Ok(())
    }
}

struct Noted<'a> {
    reader: &'a dyn ScopeReader,
    tables: RefCell<BTreeSet<String>>,
}

impl ScopeReader for Noted<'_> {
    fn read(&self, model: &str, keys: &[String]) -> Result<Vec<ScopeRow>, String> {
        self.tables.borrow_mut().insert(model.into());
        self.reader.read(model, keys)
    }
}

fn day_at(world: &World, timestamp: u64) -> u64 {
    let rules = world.fold.expedition_rules(GAME).unwrap().unwrap();
    rules.map_day(timestamp as i64).unwrap().unwrap().index as u64
}

fn opening(registry: &Registry, definitions: &ReleaseDefinitions) -> (World, Land, herald::fold::Fold) {
    let mut fold = herald::fold::Fold::new(registry);
    let rules = [
        ("SliceRules", json!({ "day_unit_seconds": DAY_UNIT })),
        ("SettlementRules", json!({ "spacing": SPACING })),
        ("GameRegistry", json!({ "name": format!("0x{}", TABLES.check_game_prefix.bytes().map(|byte| format!("{byte:02x}")).collect::<String>()), "seed": 7, "start_main_at": START, "end_at": 1_000_000, "scheduled_end_at": 1_000_000, "clock_scale": 1 })),
    ];
    for (name, value) in rules {
        let entity = row_key(&[Felt::from_u64(u64::from(GAME))]).unwrap();
        let value = members(value).into_iter().map(|(name, value)| (name, value.to_string())).collect();
        fold.apply(registry, &Decoded::Set { model: registry.model(name).unwrap(), entity, key: vec![("game_id".into(), GAME.to_string())], value }).unwrap();
    }
    let mut land = Land::default();
    let mut author = Author { land: &mut land, dice: &mut Dice(0), writes: Vec::new(), paths: &mut Paths::default() };
    for home in &HOMES[..STANDING_HOMES] {
        author.settle(*home);
    }
    let founding = Play { hash: "0x1".into(), block: FIRST_BLOCK, writes: author.writes };
    let mut stream = Stream::new(registry_with_releases());
    stream.restore(FIRST_BLOCK-1, fold);
    let block = Mined { number: FIRST_BLOCK, timestamp: START, plays: vec![Rc::new(founding)] };
    stream.apply(&block.block(registry,"ACCEPTED_ON_L2")).unwrap();
    let base = stream.confirmed().unwrap().1;
    let fold = Fold::index(registry,definitions,&base).unwrap();
    let mut world = World {
        overlay: Overlay::new(&fold),
        fold,
        confirmed_block: FIRST_BLOCK,
        confirmed_timestamp: Some(START as i64),
        clock: START as i64,
    };
    world.overlay.block = Some(FIRST_BLOCK + 1);
    (world, land, base)
}

async fn unwritten_database() -> String {
    const WELCOME: [u8; 15] = [b'R', 0, 0, 0, 8, 0, 0, 0, 0, b'Z', 0, 0, 0, 5, b'I'];
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let mut open = Vec::new();
        loop {
            let (mut socket, _) = listener.accept().await.unwrap();
            assert!(socket.read(&mut [0; 1024]).await.unwrap() > 0);
            socket.write_all(&WELCOME).await.unwrap();
            open.push(socket);
        }
    });
    format!("postgres://herald@{address}/none")
}

fn registry_with_releases() -> Registry {
    let mut registry = registry_without(&[]);
    let schema = registry.schemas.iter().next().cloned();
    registry.releases = RELEASES.iter().map(|release| (release.to_string(), schema.clone())).collect();
    registry
}

async fn table() -> Table {
    let url = unwritten_database().await;
    let registry = registry_with_releases();
    let definitions = ReleaseDefinitions::load().unwrap();
    let (opening, land, base) = opening(&registry, &definitions);
    let history = History::unwritten(&url).await.unwrap();
    let (shared, _) = Shared::new(registry, definitions, history, String::new(), HashMap::new(), opening.clone(), None);
    Table { shared: Arc::new(shared), base, opening, land }
}

#[derive(Default)]
struct Walked {
    paths: Paths,
    late: BTreeSet<&'static str>,
    faults: Vec<(u64, Vec<String>, String)>,
}

async fn walk_orders(seeds: &[u64], walk: Walk) -> Walked {
    let table = table().await;
    let mut walked = Walked::default();
    for &seed in seeds {
        let mut order = Order::new(&table, seed, walk);
        if let Err(fault) = order.walk() {
            walked.faults.push((seed, order.trace, fault));
        }
        walked.paths.add(&order.paths);
        walked.late.extend(order.late);
    }
    walked
}

#[test]
fn whatever_the_order_of_plays_each_player_has_the_rows_of_a_view_worked_out_from_nothing() {
    walk_every_order(Walk { jumps: false, forgets: false }, &CAUGHT_BY_RULE);
}

#[test]
fn even_when_armies_jump_and_realms_change_hands_each_player_has_those_rows() {
    walk_every_order(Walk { jumps: true, forgets: false }, &CAUGHT_WITH_JUMPS);
}

#[test]
fn a_play_the_node_never_puts_in_a_block_does_not_stay_in_the_rows() {
    walk_every_order(Walk { jumps: false, forgets: true }, &[]);
}

#[tokio::test]
async fn joining_between_confirmations_sees_the_same_rows_as_existing_followers() {
    let table = table().await;
    let mut order = Order::new(&table, 0, Walk { jumps: false, forgets: false });
    for _ in 0..STEPS {
        order.come_and_go();
    }
    order.check().unwrap();
    let selection = &order.watchers.last().unwrap().selection.clone();
    let before = fresh_rows(&table.shared, selection).unwrap();
    let name = game_row("HomeAspect", &[HOMES[STANDING_HOMES]]);
    let set = Written::Row(members(json!({ "aspect": TABLES.aspects[0] })));
    let block = |number, written| Mined {
        number,
        timestamp: START + number,
        plays: vec![Rc::new(Play { hash: Felt::from_u64(number).hex(), block: number, writes: vec![Write { name: name.clone(), written }] })],
    };
    let through = FIRST_BLOCK + 2;
    order.deliver(block(through - 1, set).block(order.registry(), "ACCEPTED_ON_L2"), through);
    assert_eq!(table.shared.head().world.confirmed_block, FIRST_BLOCK);
    let (sender, mut subscriber) = mpsc::channel(1000);
    {
        let view = table.shared.head();
        let view = table.shared.view(&view);
        let mut hub = table.shared.hub.lock();
        let ticket = hub.begin_capture(selection);
        let captured = Captured::new(selection, &view).unwrap();
        hub.attach(ticket, selection, captured, sender, &view).unwrap();
    }
    order.deliver(block(through, Written::Nothing).block(order.registry(), "ACCEPTED_ON_L2"), through);
    order.check().unwrap();
    let mut received = Rows::new();
    while let Ok(message) = subscriber.try_recv() {
        let Outgoing::Text(text) = message else { panic!("subscriber disconnected") };
        hold(&mut received, &mut Vec::new(), &text.text());
    }
    assert_eq!(table.shared.head().world.confirmed_block, through);
    assert_eq!(received, before);
    assert_eq!(received, fresh_rows(&table.shared, selection).unwrap());
}

#[tokio::test]
async fn an_omitted_play_is_retracted_when_two_confirmations_arrive_together() {
    let table = table().await;
    let mut order = Order::new(&table, 0, Walk { jumps: false, forgets: true });
    for _ in 0..STEPS {
        order.come_and_go();
    }
    order.check().unwrap();
    let before = fresh_rows(&table.shared, &order.watchers.last().unwrap().selection).unwrap();
    let write = Write { name: game_row("HomeAspect", &[HOMES[0]]), written: Written::Row(members(json!({ "aspect": TABLES.aspects.last().unwrap() }))) };
    order.node.take(Rc::new(Play { hash: "0x1000".into(), block: FIRST_BLOCK + 1, writes: vec![write] }));
    assert!(order.hear_one());
    order.check().unwrap();
    let spectator = || match &order.watchers.last().unwrap().seat {
        Seat::Watching { rows, .. } => rows.clone(),
        _ => panic!("missing spectator"),
    };
    assert_ne!(before, spectator());
    order.forget_the_open_block();
    order.close_block();
    order.close_block();
    order.work_blocks(2).unwrap();
    order.check().unwrap();
    assert_eq!(before, fresh_rows(&table.shared, &order.watchers.last().unwrap().selection).unwrap());
}

#[tokio::test]
async fn a_minute_of_plays_confirmed_at_once_leaves_none_of_them_waiting() {
    let table = table().await;
    let mut order = Order::new(&table, 0, Walk { jumps: false, forgets: false });
    for _ in 0..STEPS {
        order.come_and_go();
    }
    for _ in 0..BLOCKS_BEHIND {
        for _ in 0..PLAYS_A_BLOCK {
            order.play();
            order.hear_one();
        }
        order.check().unwrap();
        order.close_block();
    }
    order.work_blocks(BLOCKS_BEHIND).unwrap();
    order.check().unwrap();
    order.hold_the_rows_of_the_nodes_plays().unwrap();
    order.read_the_open_block().unwrap();
    order.check().unwrap();
    order.hold_the_rows_of_the_nodes_plays().unwrap();
    assert_eq!(order.paths.ended_streams, 0);
    assert!(order.watchers.iter().all(|watcher| matches!(watcher.seat, Seat::Watching { .. })));
}

fn rows_that_decide_who_sees_others() -> Vec<String> {
    let models = registry_without(&[]).models.into_iter();
    let deciding = models.filter(|model| view_facts(&model.name).is_some() || TABLES.scope_rule_models.contains(&model.name));
    deciding.map(|model| if model.derived { "GameRelease".into() } else { model.name }).collect()
}

fn walk_every_order(rules: Walk, caught: &[u64]) {
    let started = Instant::now();
    let asked = std::env::var("ORDERS").map_or(ORDERS, |asked| asked.parse().unwrap());
    let seeds: Vec<u64> = (0..asked).chain(caught.iter().copied().filter(|seed| *seed >= asked)).collect();
    let parts: Vec<Walked> = std::thread::scope(|scope| {
        let walk = |part: &[u64]| tokio::runtime::Runtime::new().unwrap().block_on(walk_orders(part, rules));
        let workers: Vec<_> = seeds.chunks(seeds.len().div_ceil(WORKERS)).map(|part| scope.spawn(move || walk(part))).collect();
        workers.into_iter().map(|worker| worker.join().unwrap()).collect()
    });
    let mut paths = Paths::default();
    parts.iter().for_each(|part| paths.add(&part.paths));
    let late: BTreeSet<&str> = parts.iter().flat_map(|part| part.late.iter().copied()).collect();
    let walked: Vec<String> = paths.walked().iter().map(|(path, times)| format!("  {times} {path}")).collect();
    let mut faults: Vec<_> = parts.into_iter().flat_map(|part| part.faults).collect();
    faults.sort_by_key(|(_, trace, _)| trace.len());
    writeln!(std::io::stderr(), "jumps {}, forgets {}: {} orders of plays in {:?}, {} with a fault\n{}", rules.jumps, rules.forgets, seeds.len(), started.elapsed(), faults.len(), walked.join("\n")).unwrap();
    let mut kinds: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (seed, trace, fault) in &faults {
        kinds.entry(kind_of(fault)).or_default().push(format!("seed {seed}:\n{}\n{fault}", trace.join("\n")));
    }
    let shortest: Vec<String> = kinds.iter().map(|(kind, orders)| format!("{} orders, {kind}; the shortest, {}", orders.len(), orders[0])).collect();
    assert!(faults.is_empty(), "{} of {} orders leave a player with other rows\n{}", faults.len(), seeds.len(), shortest.join("\n\n"));
    for (path, times) in paths.walked() {
        assert!(times > 0 || (!rules.forgets && path.starts_with("a forgetful node")), "no order walked: {path}");
    }
    for model in rows_that_decide_who_sees_others() {
        assert!(late.contains(model.as_str()), "{model} decides who sees other rows, and no order heard later plays before one that wrote it");
    }
}
