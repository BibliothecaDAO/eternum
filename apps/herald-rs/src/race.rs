use crate::fold::Fold;
use crate::schema::Registry;
use crate::values::{Fact, field, number};

const SEASON_ONE_STAGES: i64 = 5;

pub struct RaceGoal {
    pub height: i64,
    pub season_days: i64,
}

pub fn race_goal(fold: &Fold, registry: &Registry, game: u32) -> Option<RaceGoal> {
    let goal = |rules: Fact, height: i64| RaceGoal { height, season_days: number(field(&rules, "season_days")) };
    if let Some(rules) = game_rules(fold, registry, "RaceGoal", game) {
        let height = number(field(&rules, "height"));
        return Some(goal(rules, height));
    }
    let rules = game_rules(fold, registry, "RaceRules", game)?;
    let height = number(field(&rules, "stage_height")) * SEASON_ONE_STAGES;
    Some(goal(rules, height))
}

pub fn gives_boons(fold: &Fold, registry: &Registry, game: u32) -> bool {
    game_rules(fold, registry, "BoonRules", game).is_some()
}

fn game_rules(fold: &Fold, registry: &Registry, model: &str, game: u32) -> Option<Fact> {
    fold.game_rows(registry.model(model)?, game).next().map(|row| row.value())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::registry_without;

    #[test]
    fn a_chain_whose_schema_has_no_race_goal_and_no_boons_serves_a_game_without_them() {
        let registry = registry_without(&["RaceGoal", "BoonRules"]);
        let fold = Fold::new(&registry);
        assert!(race_goal(&fold, &registry, 1).is_none());
        assert!(!gives_boons(&fold, &registry, 1));
    }
}
