import { Effect } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import type { IdentityEnv } from "./env";

const ran = vi.hoisted(() => ({ steps: [] as string[], failing: new Set<string>() }));
const step = vi.hoisted(() => (name: string) => async () => {
  ran.steps.push(name);
  if (ran.failing.has(name)) throw new Error(`${name} down`);
});
vi.mock("./fragment-payments", () => ({ fragmentPaymentWorldOf: () => ({}), settleFragmentPayments: step("settle") }));
vi.mock("./wallet-changes", () => ({
  deliverWalletNotices: () => Effect.promise(step("notices")),
}));
vi.mock("./wallet-notices", () => ({ resendWalletNotices: () => ({}) }));
vi.mock("./directory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./directory")>()),
  superviseNotifiers: step("notifiers"),
}));
vi.mock("./auth", () => ({ walletChainServicesOf: () => ({ paymaster: { canSponsor: false } }) }));
vi.mock("./account-deletion", () => ({ finishAccountDeletions: step("deletions") }));
vi.mock("./seal-codes", () => ({
  deliverQueuedWelcomePacks: step("packs"),
  deliverSeals: step("seals"),
  giftSealWorldOf: () => ({}),
  mintBoughtGiftSeals: step("gifts"),
  sealCodeWorldOf: () => ({}),
}));
vi.mock("./shares", () => ({ settleShareInvites: step("shares"), shareWorldOf: () => ({}) }));
import { identityCronSteps, runCronSteps } from "./cron";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const DB = createTestD1();
await DB.batch(migrationStatements().map((sql) => DB.prepare(sql)));
const cron = () =>
  runCronSteps(
    identityCronSteps({
      ENVIRONMENT: "production",
      L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/test",
      DB,
    } as unknown as IdentityEnv),
  );
const everyStep = ["settle", "notifiers", "notices", "deletions", "gifts", "seals", "packs", "shares"];

beforeEach(() => {
  ran.steps.length = 0;
  ran.failing.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("settles shop payments before any other cron step", async () => {
  await cron();
  expect(ran.steps).toEqual(everyStep);
});

it("checks wallet recoveries and clears the recovery pushes no device can take any more", async () => {
  await DB.batch([
    DB.prepare("DELETE FROM wallet_recovery_check"),
    DB.prepare(
      "INSERT INTO wallet_recovery_pushes (attempt, subscription_id, realms_id, created_at) VALUES ('attempt', 'gone-device', '0x1', ?)",
    ).bind(Date.now()),
  ]);
  await cron();
  expect(await DB.prepare("SELECT failing_since FROM wallet_recovery_check").all()).toMatchObject({
    results: [{ failing_since: null }],
  });
  expect((await DB.prepare("SELECT * FROM wallet_recovery_pushes").all()).results).toEqual([]);
});

it("deletes the addresses that asked for sign-in codes once their day has ended, and keeps today's", async () => {
  const today = new Date().toISOString().slice(0, 10);
  await DB.batch(
    ["2026-01-01", today].map((day) =>
      DB.prepare(`INSERT INTO "sign_in_mails" ("day", "network", "asked") VALUES (?, '192.0.2.1', 1)`).bind(day),
    ),
  );
  await cron();
  expect((await DB.prepare(`SELECT "day" FROM "sign_in_mails"`).all()).results).toEqual([{ day: today }]);
});

it("runs shop settlement and every later step when an earlier step throws, then fails the cron naming it", async () => {
  ran.failing.add("notices");
  ran.failing.add("deletions");
  await expect(cron()).rejects.toThrow("identity_cron_steps_failed: deliver wallet notices, finish account deletions");
  expect(ran.steps).toEqual(everyStep);
  expect(console.error).toHaveBeenCalledWith(
    JSON.stringify({ event: "identity_cron_step_failed", step: "finish account deletions", error: "deletions down" }),
  );
});

it("runs every other step when shop settlement throws", async () => {
  ran.failing.add("settle");
  await expect(cron()).rejects.toThrow("identity_cron_steps_failed: settle shop payments");
  expect(ran.steps).toEqual(everyStep);
});
