use tokio_postgres::{Client, Error};

use crate::handover::Alone;

pub enum Addition {
    Table { name: &'static str, columns: &'static str },
    Column { table: &'static str, name: &'static str, kind: &'static str, filled_with: Option<&'static str> },
    Index { name: &'static str, table: &'static str, on: &'static str },
}

impl Addition {
    fn statement(&self) -> String {
        match self {
            Addition::Table { name, columns } => format!("CREATE TABLE IF NOT EXISTS {name} ({columns});"),
            Addition::Column { table, name, kind, filled_with } => {
                let filled = filled_with.map_or_else(String::new, |value| format!(" NOT NULL DEFAULT {value}"));
                format!("ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {name} {kind}{filled};")
            }
            Addition::Index { name, table, on } => format!("CREATE INDEX IF NOT EXISTS {name} ON {table} {on};"),
        }
    }
}

pub async fn add(client: &Client, additions: &[Addition]) -> Result<(), Error> {
    client.batch_execute(&additions.iter().map(Addition::statement).collect::<String>()).await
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

pub async fn remove(client: &Client, _: &Alone, removal: Removal) -> Result<(), Error> {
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
