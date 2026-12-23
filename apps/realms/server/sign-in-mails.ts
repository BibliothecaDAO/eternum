import type { IdentityEnv } from "./env";
import { json } from "./http";

const UNUSED_CODES_A_DAY = 600;
const PLAN_MAILS_A_MONTH = 50_000;
const ALARMING_MAILS_A_DAY = Math.floor(PLAN_MAILS_A_MONTH / 31 / 100) * 100;

const today = () => new Date().toISOString().slice(0, 10);

export const takeSignInMail = async (db: D1Database, network: string): Promise<boolean> => {
  const taken = await db
    .prepare(
      `INSERT INTO "sign_in_mails" ("day", "network", "asked") VALUES (?1, ?2, 1)
       ON CONFLICT ("day", "network") DO UPDATE SET "asked" = "asked" + 1 WHERE "asked" - "returned" < ?3
       RETURNING "asked"`,
    )
    .bind(today(), network, UNUSED_CODES_A_DAY)
    .first();
  return taken !== null;
};

export const uncountSignInMail = async (db: D1Database, network: string): Promise<void> => {
  await db
    .prepare(
      `UPDATE "sign_in_mails" SET "asked" = "asked" - 1 WHERE "day" = ?1 AND "network" = ?2 AND "returned" < "asked"`,
    )
    .bind(today(), network)
    .run();
};

export const forgetPastSignInMails = async (db: D1Database): Promise<void> => {
  await db.prepare(`DELETE FROM "sign_in_mails" WHERE "day" < ?1`).bind(today()).run();
};

export const giveSignInMailBack = async (db: D1Database, network: string): Promise<void> => {
  await db
    .prepare(
      `UPDATE "sign_in_mails" SET "returned" = "returned" + 1 WHERE "day" = ?1 AND "network" = ?2 AND "returned" < "asked"`,
    )
    .bind(today(), network)
    .run();
};

export const handleSignInMailsHealth = async ({ DB: db }: Pick<IdentityEnv, "DB">): Promise<Response> => {
  const asked = await db
    .prepare(`SELECT coalesce(sum("asked"), 0) AS "asked" FROM "sign_in_mails" WHERE "day" = ?1`)
    .bind(today())
    .first<number>("asked");
  const success = (asked ?? 0) < ALARMING_MAILS_A_DAY;
  return json({ success }, success ? 200 : 503);
};
