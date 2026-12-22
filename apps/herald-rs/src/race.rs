use crate::values::{Fact, field, number};

pub const RACE_MODELS: [&str; 2] = ["RaceGoal", "RaceRules"];

const SEASON_ONE_STAGES: i64 = 5;

pub struct RaceGoal {
    pub height: i64,
    pub season_days: i64,
}

pub fn race_goal(model: &str, row: &Fact) -> RaceGoal {
    let season_days = number(field(row, "season_days"));
    if model == "RaceGoal" {
        RaceGoal { height: number(field(row, "height")), season_days }
    } else {
        RaceGoal { height: number(field(row, "stage_height")) * SEASON_ONE_STAGES, season_days }
    }
}
