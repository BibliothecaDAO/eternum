CREATE TABLE blitz_queue (
  chain_id TEXT NOT NULL,
  account TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  rating INTEGER NOT NULL,
  no_match INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chain_id, account)
);

CREATE TABLE blitz_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chain_id TEXT NOT NULL,
  game_name TEXT NOT NULL UNIQUE,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL
);

CREATE TABLE blitz_match_seats (
  match_id INTEGER NOT NULL REFERENCES blitz_matches (id),
  account TEXT NOT NULL,
  PRIMARY KEY (match_id, account)
);

CREATE INDEX blitz_match_seats_account ON blitz_match_seats (account);

CREATE TABLE blitz_window (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  opened_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0
);
