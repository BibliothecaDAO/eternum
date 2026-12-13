import { normalizeStarknetAddress as canonical } from "@realms-world/identity";
import { IDENTITY_PROFILES_BATCH_LIMIT, profileOfIdentityUser, type IdentityProfile } from "@realms-world/identity";

import { json } from "./http";
import { inChunks, placeholders } from "./d1-lists";

const HEX_FELT = /^0x[0-9a-fA-F]{1,64}$/;

/** GET /api/profiles/:realms_id — the public name and portrait of one Realms account, as chosen by its player. */
export const handleProfile = async (db: D1Database, realmsId: string): Promise<Response> => {
  if (!HEX_FELT.test(realmsId)) return json({ error: "invalid_realms_id" }, 400);
  const normalized = canonical(realmsId);
  const user = await db
    .prepare('SELECT id, name, image FROM "user" WHERE "realmsId" = ?')
    .bind(normalized)
    .first<{ id: string; name: string; image: string | null }>();
  return user ? json({ realmsId: normalized, ...profileOfIdentityUser(user) }) : json({ error: "not_found" }, 404);
};

export const chosenNames = async (
  db: D1Database,
  realmsIds: readonly string[],
): Promise<ReadonlyMap<string, string | null>> => {
  const answers = await Promise.all(
    inChunks(realmsIds).map((chunk) =>
      db
        .prepare(`SELECT "realmsId", id, name FROM "user" WHERE "realmsId" IN (${placeholders(chunk)})`)
        .bind(...chunk)
        .all<{ realmsId: string; id: string; name: string }>(),
    ),
  );
  return new Map(
    answers.flatMap(({ results }) => results.map((user) => [user.realmsId, profileOfIdentityUser(user).name])),
  );
};

/** D1 binds at most 100 parameters per statement. */

interface NamedAccountRow {
  address: string;
  realmsId: string;
  id: string;
  name: string;
  image: string | null;
}

/**
 * GET /api/profiles?accounts=<addresses> — the profiles behind gameplay account addresses, keyed by each address as
 * sent. An address has a profile only if our guardian approved a device for it, which is what realms_accounts records.
 * An account's own realms_id is never trusted: anyone can deploy an account under their own guardian claiming any
 * Realms id. Unknown addresses are absent, and the client shows them as addresses.
 */
export const handleProfiles = async (db: D1Database, accountsParameter: string | null): Promise<Response> => {
  const requested = (accountsParameter ?? "").split(",").filter(Boolean);
  if (requested.length > IDENTITY_PROFILES_BATCH_LIMIT) return json({ error: "too_many_accounts" }, 400);
  if (!requested.every((address) => HEX_FELT.test(address))) return json({ error: "invalid_account" }, 400);
  const byAddress = await approvedProfiles(db, [...new Set(requested.map(canonical))]);
  const profiles: Record<string, IdentityProfile> = {};
  for (const address of requested) {
    const profile = byAddress.get(canonical(address));
    if (profile) profiles[address] = profile;
  }
  return json({ profiles });
};

const approvedProfiles = async (db: D1Database, addresses: string[]): Promise<Map<string, IdentityProfile>> => {
  const chunks = inChunks(addresses);
  if (chunks.length === 0) return new Map();
  const results = await db.batch<NamedAccountRow>(
    chunks.map((chunk) =>
      db
        .prepare(
          `SELECT a."address", a."realmsId", u."id", u."name", u."image" FROM "realms_accounts" a
           JOIN "user" u ON u."realmsId" = a."realmsId"
           WHERE a."address" IN (${placeholders(chunk)})`,
        )
        .bind(...chunk),
    ),
  );
  return new Map(
    results.flatMap(({ results: rows }) =>
      rows.map((row) => [row.address, { ...profileOfIdentityUser(row), realmsId: row.realmsId }]),
    ),
  );
};

/** Verified L2 wallet links use the same public profile source as gameplay accounts, never the rating cache. */
export async function profilesOfRatingOwners(db: D1Database, owners: string[]) {
  const chunks = inChunks([...new Set(owners.map(canonical))]);
  if (!chunks.length) return new Map<string, IdentityProfile & { realmsId: string }>();
  const results = await db.batch<NamedAccountRow>(
    chunks.map((chunk) =>
      db
        .prepare(
          `SELECT "address", "realmsId", "id", "name", "image" FROM "user"
      WHERE "address" IN (${placeholders(chunk)})`,
        )
        .bind(...chunk),
    ),
  );
  return new Map(
    results.flatMap(({ results: rows }) =>
      rows.map((row) => [canonical(row.address), { realmsId: row.realmsId, ...profileOfIdentityUser(row) }] as const),
    ),
  );
}
