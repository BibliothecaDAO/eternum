import { sharedWords } from "@bibliothecadao/types";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

import type { IdentityEnv } from "./env";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { deliverRecoveryPushes, queueBackupPushes, queueRecoveryPushes } from "./wallet-recovery-push";
import { apnsKey } from "./fixtures/apns-key";
import { migrationStatements } from "./workerd-harness";

const OWNER = "0xa1";
const DAY = 86_400_000;
let env: IdentityEnv;
const apple = { statuses: new Map<string, number>(), sent: [] as { token: string; body: ApnsBody }[], down: false };
interface ApnsBody {
  aps: { alert: { title: string; body: string } };
  envelope: { kind: string; notification: { target: string } };
}

beforeAll(async () => {
  const { credentials } = await apnsKey();
  env = {
    APNS_TEAM_ID: credentials.teamId,
    APNS_KEY_ID: credentials.keyId,
    APNS_PRIVATE_KEY: credentials.privateKey,
  } as IdentityEnv;
});

beforeEach(async () => {
  env.DB = createTestD1();
  await env.DB.batch(migrationStatements().map((sql) => env.DB.prepare(sql)));
  await env.DB.prepare(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
     VALUES (?1, ?1, 'owner@realms.test', 1, 1, 1, ?1)`,
  )
    .bind(OWNER)
    .run();
  await env.DB.prepare("INSERT INTO wallet_recoveries VALUES (?, 'attempt-1', 'new', '0x1', 1, NULL, NULL, NULL)")
    .bind(OWNER)
    .run();
  Object.assign(apple, { statuses: new Map(), sent: [], down: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    if (apple.down) throw new TypeError("fetch failed");
    const token = input.split("/").at(-1)!;
    apple.sent.push({ token, body: JSON.parse(init.body as string) as ApnsBody });
    return new Response(null, { status: apple.statuses.get(token) ?? 200 });
  });
});

const device = async (token: string) => {
  await env.DB.prepare(
    `INSERT INTO "notification_push_subscriptions" ("id", "owner", "kind", "apnsToken", "revocationHash", "createdAt")
     VALUES (?, ?, 'apns', ?, ?, 1)`,
  )
    .bind(crypto.randomUUID(), OWNER, token, token)
    .run();
};
const waiting = async () =>
  (await env.DB.prepare("SELECT count(*) AS n FROM wallet_recovery_pushes").first<{ n: number }>())!.n;
const devices = async () =>
  (await env.DB.prepare(`SELECT count(*) AS n FROM "notification_push_subscriptions"`).first<{ n: number }>())!.n;

it("sends each device one push for a recovery, with its alerts off, and none on the next pass", async () => {
  await device("aa");
  await device("bb");
  await queueRecoveryPushes(env.DB, OWNER, "attempt-1", "recovery").run();
  await queueRecoveryPushes(env.DB, OWNER, "attempt-1", "recovery").run();
  await deliverRecoveryPushes(env);
  await deliverRecoveryPushes(env);
  expect(apple.sent.map(({ token }) => token).sort()).toEqual(["aa", "bb"]);
  const { title, line } = sharedWords.alerts.pushes.walletRecovery;
  expect(apple.sent[0]!.body.aps.alert).toEqual({ title, body: line });
  expect(apple.sent[0]!.body.envelope).toMatchObject({ kind: "wallet-recovery", notification: { target: "/" } });
  expect(await waiting()).toBe(0);
});

it("keeps a push its provider could not take for the next pass, and forgets a device that is gone", async () => {
  await device("aa");
  await device("bb");
  apple.statuses.set("aa", 503).set("bb", 410);
  await queueRecoveryPushes(env.DB, OWNER, "attempt-1", "recovery").run();
  await deliverRecoveryPushes(env);
  expect([await waiting(), await devices()]).toEqual([1, 1]);
  apple.down = true;
  await deliverRecoveryPushes(env);
  expect(await waiting()).toBe(1);
  apple.down = false;
  apple.statuses.clear();
  apple.sent.length = 0;
  await deliverRecoveryPushes(env);
  expect(apple.sent.map(({ token }) => token)).toEqual(["aa"]);
  expect(await waiting()).toBe(0);
});

it("sends a finish its own words, apart from the start's push", async () => {
  await device("aa");
  await queueRecoveryPushes(env.DB, OWNER, "attempt-1", "recovery").run();
  await queueRecoveryPushes(env.DB, OWNER, "attempt-1", "recovered").run();
  await deliverRecoveryPushes(env);
  const { walletRecovery, walletRecovered } = sharedWords.alerts.pushes;
  expect(apple.sent.map(({ body }) => body.aps.alert).sort((a, b) => (a.title < b.title ? -1 : 1))).toEqual(
    [walletRecovered, walletRecovery].map(({ title, line }) => ({ title, body: line })),
  );
  expect(await waiting()).toBe(0);
});

it("sends a backup's start its own words, with no recovery under way", async () => {
  await env.DB.prepare("DELETE FROM wallet_recoveries").run();
  await device("aa");
  await queueBackupPushes(env.DB, OWNER, "0x5:1900000000").run();
  await deliverRecoveryPushes(env);
  const { title, line } = sharedWords.alerts.pushes.walletBackupStarted;
  expect(apple.sent.map(({ body }) => body.aps.alert)).toEqual([{ title, body: line }]);
  expect(await waiting()).toBe(0);
});

it("drops a push still unsent when the seven days are over", async () => {
  await device("aa");
  await queueRecoveryPushes(env.DB, OWNER, "attempt-1", "recovery").run();
  await deliverRecoveryPushes(env, Date.now() + 7 * DAY + 1);
  expect(apple.sent).toEqual([]);
  expect(await waiting()).toBe(0);
});
