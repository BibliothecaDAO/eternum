ALTER TABLE season_phases ADD COLUMN season INTEGER NOT NULL DEFAULT 1;
ALTER TABLE season_phases ADD COLUMN announced_at INTEGER NOT NULL DEFAULT 0;
UPDATE season_phases SET announced_at = updated_at;
