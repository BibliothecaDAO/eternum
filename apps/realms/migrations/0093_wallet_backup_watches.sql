CREATE TABLE wallet_backup_watches (
  realms_id TEXT PRIMARY KEY,
  added_at INTEGER NOT NULL,
  read_at INTEGER NOT NULL,
  warned_ready_at INTEGER
);
ALTER TABLE wallet_change_notices ADD COLUMN ready_at INTEGER;
