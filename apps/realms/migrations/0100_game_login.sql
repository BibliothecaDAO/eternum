CREATE TABLE game_registrations (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  realms_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  rp TEXT NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  wallet TEXT,
  expires INTEGER NOT NULL
);
CREATE INDEX game_registration_expiry ON game_registrations(expires);

CREATE TABLE game_credentials (
  rp TEXT NOT NULL,
  credential TEXT NOT NULL,
  realms_id TEXT NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  cose TEXT NOT NULL,
  key_x TEXT NOT NULL,
  counter INTEGER NOT NULL,
  pending_until INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(rp, credential)
);
CREATE UNIQUE INDEX game_active_owner ON game_credentials(realms_id) WHERE revoked = 0 AND pending_until IS NULL;

CREATE TABLE game_challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  release TEXT NOT NULL,
  device TEXT NOT NULL,
  expires INTEGER NOT NULL,
  claim TEXT
);
CREATE INDEX game_challenge_expiry ON game_challenges(expires);

CREATE TABLE game_devices (
  id TEXT PRIMARY KEY,
  realms_id TEXT NOT NULL,
  device TEXT NOT NULL,
  release TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('adding','active','removing','revoked','full')),
  submission TEXT,
  approval INTEGER,
  attempted INTEGER NOT NULL DEFAULT 0,
  UNIQUE(realms_id, device)
);
CREATE INDEX game_device_queue ON game_devices(state,attempted);
CREATE TABLE game_locks (realms_id TEXT PRIMARY KEY, token TEXT NOT NULL, expires INTEGER NOT NULL);
