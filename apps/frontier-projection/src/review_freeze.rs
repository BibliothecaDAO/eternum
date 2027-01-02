use serde_json::{Value, json};
use std::sync::Arc;

use crate::fold::{Fold, Row};
use crate::history::{History, REVIEW_ROWS_PER_WRITE, review_batch};
use crate::live::Shared;
use crate::schema::Registry;
use crate::world::{review_rows, write_rows};

pub fn evict_frozen(history: &History, registry: &Registry, fold: &mut Fold) -> Result<Vec<u32>, String> {
    let (frozen, unfrozen): (Vec<u32>, Vec<u32>) =
        fold.finalized_games(registry).into_iter().partition(|game| history.is_frozen(*game));
    fold.evict_games(&frozen)?;
    Ok(unfrozen)
}

pub fn archive_finalized(shared: &Arc<Shared>, fold: &mut Fold, confirmed_block: u64) -> Result<(), String> {
    let unfrozen = evict_frozen(&shared.history, &shared.registry, fold)?;
    if !unfrozen.is_empty() && shared.history.claim_freeze() {
        tokio::spawn(freeze_reviews(shared.clone(), fold.clone(), confirmed_block, unfrozen));
    }
    Ok(())
}

async fn freeze_reviews(shared: Arc<Shared>, fold: Fold, confirmed_block: u64, games: Vec<u32>) {
    let mut failed = false;
    for game in games {
        if let Err(error) = freeze_review(&shared, &fold, game, confirmed_block).await {
            failed = true;
            eprintln!("{}", json!({ "event": "herald_review_freeze_failed", "gameId": game.to_string(), "error": error }));
        }
    }
    shared.history.release_freeze(failed);
}

async fn freeze_review(shared: &Shared, fold: &Fold, game: u32, confirmed_block: u64) -> Result<(), String> {
    let spacing = fold.expedition_rules(game)?.map(|rules| rules.spacing);
    let models = review_rows(fold, &shared.registry, game);
    let names: Vec<String> = models.iter().map(|(name, _)| name.to_string()).collect();
    let batches = ReviewBatches { models: &models, spacing, model_index: 0, start: 0 };
    shared.history.freeze(game, confirmed_block, &names, batches).await
}

struct ReviewBatches<'a> {
    models: &'a [(&'a str, Vec<&'a Arc<Row>>)],
    spacing: Option<i64>,
    model_index: usize,
    start: usize,
}

impl Iterator for ReviewBatches<'_> {
    type Item = Result<String, String>;

    fn next(&mut self) -> Option<Self::Item> {
        while let Some((name, rows)) = self.models.get(self.model_index) {
            if self.start >= rows.len() {
                self.model_index += 1;
                self.start = 0;
                continue;
            }
            let start = self.start;
            let chunk = &rows[start..(start + REVIEW_ROWS_PER_WRITE).min(rows.len())];
            self.start += chunk.len();
            return Some(self.batch(name, start, chunk));
        }
        None
    }
}

impl ReviewBatches<'_> {
    fn batch(&self, name: &str, start: usize, rows: &[&Arc<Row>]) -> Result<String, String> {
        let mut text = String::new();
        write_rows(&mut text, rows.iter().copied());
        let facts: Vec<Value> = serde_json::from_str(&text).map_err(|error| error.to_string())?;
        review_batch(self.model_index, name, start, &facts, self.spacing)
    }
}
