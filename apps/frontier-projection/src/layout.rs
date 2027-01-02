use tokio_postgres::{Client, Error};

pub use herald::layout::{Addition, add};

pub fn migration_lock() -> Result<Option<std::fs::File>, String> {
    let path = std::path::PathBuf::from(crate::required("HANDOVER_DIRECTORY")?).join("serving.lock");
    let file = std::fs::File::options().create(true).truncate(false).write(true).open(path).map_err(|error| error.to_string())?;
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(std::fs::TryLockError::WouldBlock) => Ok(None),
        Err(std::fs::TryLockError::Error(error)) => Err(error.to_string()),
    }
}

pub enum Removal {
    EventSubjects,
    StoryIndex,
    WholeReviewRequired,
    WholeReview,
}

impl Removal {
    fn statement(&self) -> &'static str {
        match self {
            Removal::EventSubjects => {
                "ALTER TABLE herald_history_events DROP COLUMN owner, DROP COLUMN entity_id, DROP COLUMN participants, DROP COLUMN entities;
                 ANALYZE herald_history_subjects"
            }
            Removal::StoryIndex => "DROP INDEX IF EXISTS herald_history_story_position",
            Removal::WholeReviewRequired => "ALTER TABLE herald_game_review_snapshots ALTER COLUMN snapshot DROP NOT NULL",
            Removal::WholeReview => "ALTER TABLE herald_game_review_snapshots DROP COLUMN snapshot",
        }
    }
}

pub async fn remove(client: &Client, removal: Removal) -> Result<(), Error> {
    client.batch_execute(removal.statement()).await
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    #[test]
    fn only_this_file_changes_the_tables() {
        let sources = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        for source in fs::read_dir(sources).expect("the sources").map(|entry| entry.expect("a source").path()) {
            if source.file_name().is_some_and(|name| name == "layout.rs") {
                continue;
            }
            let text = fs::read_to_string(&source).expect("a readable source").to_uppercase();
            for statement in ["ALTER TABLE", "CREATE TABLE", "CREATE INDEX", "CREATE UNIQUE", "DROP TABLE", "DROP INDEX", "DROP COLUMN", "TRUNCATE TABLE"] {
                assert!(!text.contains(statement), "{} runs {statement}: a table changes through layout::add or layout::remove", source.display());
            }
        }
    }
}
