export const FRESH_SIGN_IN_MS = 10 * 60 * 1000;

export const revokeGameAccess = (db: D1Database, owner: string) => [
  db.prepare("DELETE FROM game_registrations WHERE realms_id=?").bind(owner),
  db.prepare("UPDATE game_credentials SET revoked=1 WHERE realms_id=?").bind(owner),
  db.prepare("UPDATE game_devices SET state='removing' WHERE realms_id=? AND state IN ('adding','active')").bind(owner),
];
