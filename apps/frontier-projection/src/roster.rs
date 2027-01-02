use serde::Serialize;
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use crate::decode::row_key;
use crate::eternal_glory::eternal_glory;
use crate::felt::Felt;
use crate::fold::Fold;
use crate::race::race_goal;
use crate::schema::Registry;
use crate::values::{Fact, felt, field, number};

#[derive(Serialize)]
pub struct RosterMember {
    rank: usize,
    entity_id: String,
    realm_id: i64,
    pub owner: String,
    glory: String,
    ancient_seal: bool,
    eternal_glory: String,
}

fn game_facts(fold: &Fold, registry: &Registry, model: &str, game: u32) -> Vec<Fact> {
    let index = registry
        .model(model)
        .unwrap_or_else(|| panic!("{model} is absent from the schema"));
    fold.game_rows(index, game).map(|row| row.value()).collect()
}

fn home_structure(fold: &Fold, registry: &Registry, game: u32, home: Felt) -> Option<Fact> {
    let model = registry.model("Structure").expect("Structure is in the schema");
    let key = row_key(&[Felt::from_u64(game as u64), home]).ok()?;
    fold.current(model, game, &key).map(|row| row.value())
}

fn by_entity(facts: Vec<Fact>) -> HashMap<Felt, Fact> {
    facts
        .into_iter()
        .filter_map(|fact| felt(field(&fact, "entity_id")).map(|entity| (entity, fact)))
        .collect()
}

fn compare_members(left: &(Felt, Felt), right: &(Felt, Felt)) -> Ordering {
    right.1.cmp(&left.1).then(left.0.cmp(&right.0))
}

pub fn build_aspect_roster(
    fold: &Fold,
    registry: &Registry,
    game: u32,
    aspect: i64,
) -> Result<Option<Vec<RosterMember>>, String> {
    if race_goal(fold, registry, game).is_none() {
        return Ok(None);
    }
    let glory = by_entity(game_facts(fold, registry, "RaceMember", game));
    let seals: HashSet<Felt> = game_facts(fold, registry, "Seal", game)
        .iter()
        .filter_map(|row| felt(field(row, "account")))
        .collect();
    let mut members: Vec<(Felt, Felt)> = game_facts(fold, registry, "HomeAspect", game)
        .iter()
        .filter(|membership| number(field(membership, "aspect")) == aspect)
        .map(|membership| {
            let home = felt(field(membership, "home")).ok_or("Missing native integer")?;
            let points = glory
                .get(&home)
                .and_then(|member| felt(field(member, "glory")))
                .unwrap_or_default();
            Ok((home, points))
        })
        .collect::<Result<_, String>>()?;
    members.sort_by(compare_members);
    members
        .into_iter()
        .enumerate()
        .map(|(index, (home, points))| {
            let structure = home_structure(fold, registry, game, home)
                .ok_or_else(|| format!("Aspect member home {} has no Structure", home.decimal()))?;
            let owner = felt(field(&structure, "owner")).ok_or("Missing native integer")?;
            Ok(RosterMember {
                rank: index + 1,
                entity_id: home.decimal(),
                realm_id: number(&structure["metadata"]["realm_id"]),
                owner: owner.hex(),
                glory: points.decimal(),
                ancient_seal: seals.contains(&owner),
                eternal_glory: eternal_glory(fold, registry, owner)?,
            })
        })
        .collect::<Result<Vec<_>, String>>()
        .map(Some)
}
