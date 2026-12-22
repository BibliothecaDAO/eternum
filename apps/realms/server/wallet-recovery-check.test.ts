import { passkeySignerGuid, type WalletEscape } from "@realms-world/identity/wallet";
import { beforeEach, expect, it, vi } from "vitest";

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { checkRecoveriesWhenDue, type RecoveryCheckWorld } from "./wallet-recovery-check";
import { migrationStatements } from "./workerd-harness";

const START = 1_800_000_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NONE: WalletEscape = { status: "none", readyAt: null, newOwner: null };
const OWNER = { origin: "https://realms.test", rpId: "realms.test" };
const NEW_KEY = "0x77";
const OURS = passkeySignerGuid({ ...OWNER, publicKeyX: NEW_KEY });

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

const checking = async (wallets: number) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db.batch(
    Array.from({ length: wallets }, (_, index) =>
      db
        .prepare(
          `INSERT INTO default_wallets (realms_id, address, deploy_key_x, credential_id, public_key_x, origin, rp_id, created_at)
           VALUES (?1, ?2, '0x1', ?1, '0x1', ?3, ?4, 1)`,
        )
        .bind(`0xa${index}`, `0xb${index}`, OWNER.origin, OWNER.rpId),
    ),
  );
  const clock = { now: START };
  const escapes = new Map<string, WalletEscape>();
  const chain = { down: false, reads: 0, during: async () => {} };
  const mail = { status: 200, sent: [] as { key: string | null; text: string }[] };
  const world: RecoveryCheckWorld = {
    db,
    environment: "production",
    readEscape: async (address) => {
      chain.reads += 1;
      await chain.during();
      if (chain.down) throw new Error("rpc down");
      return escapes.get(address) ?? NONE;
    },
    mailer: { apiKey: "key", to: "oncall@realms.test" },
    fetch: (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const { text } = JSON.parse(init!.body as string) as { text: string };
      if (mail.status === 200) mail.sent.push({ key: new Headers(init!.headers).get("idempotency-key"), text });
      return new Response(null, { status: mail.status });
    }) as typeof fetch,
    now: () => clock.now,
  };
  const start = (index: number) =>
    db
      .prepare(
        `INSERT INTO wallet_recoveries (realms_id, attempt, credential_id, public_key_x, started_at) VALUES (?, 'a', 'new', ?, 1)`,
      )
      .bind(`0xa${index}`, NEW_KEY)
      .run();
  const pass = async (after: number) => {
    clock.now += after;
    await checkRecoveriesWhenDue(world).catch(() => {});
  };
  return { world, clock, escapes, chain, mail, start, pass };
};
const standing = (newOwner: string, readyAt = 1_900_000_000): WalletEscape => ({
  status: "waiting",
  readyAt,
  newOwner,
});

it("reads every wallet four times a day and stays silent while none is in recovery", async () => {
  const { chain, mail, pass } = await checking(120);
  await pass(0);
  for (let minutes = 0; minutes < 24 * 60 - 1; minutes += 60) await pass(HOUR - (minutes === 0 ? 1 : 0));
  expect(chain.reads).toBe(4 * 120);
  expect(mail.sent).toEqual([]);
});

it("alerts once for a recovery we did not start, naming its row and never its address, and never for ours", async () => {
  const { escapes, mail, start, pass } = await checking(3);
  await start(0);
  escapes.set("0xb0", standing(OURS)).set("0xb1", standing("0xbad"));
  for (let check = 0; check < 3; check += 1) await pass(6 * HOUR);
  expect(mail.sent).toHaveLength(1);
  expect(mail.sent[0]!.text).toContain("default_wallets row 2");
  expect(mail.sent[0]!.text).toContain("3 wallets read, 2 in recovery, 1 not started here");
  expect(mail.sent[0]!.text).not.toMatch(/0x|@/);
  escapes.set("0xb1", standing("0xbad", 1_950_000_000));
  await pass(6 * HOUR);
  expect(mail.sent).toHaveLength(2);
});

it("alerts when the recovery standing is to another passkey than the one we started", async () => {
  const { escapes, mail, start, pass } = await checking(1);
  await start(0);
  escapes.set("0xb0", standing("0xbad"));
  await pass(0);
  expect(mail.sent).toHaveLength(1);
});

it("knows a recovery of ours that started while the chain was being read", async () => {
  const { chain, escapes, mail, start, pass } = await checking(1);
  escapes.set("0xb0", standing(OURS));
  chain.during = async () => void (await start(0));
  await pass(0);
  expect(mail.sent).toEqual([]);
});

it("alerts once when its reads keep failing, not for one failure, and again for a later outage", async () => {
  const { chain, mail, pass } = await checking(2);
  chain.down = true;
  await pass(0);
  await pass(5 * MINUTE);
  expect(mail.sent).toEqual([]);
  for (let retry = 0; retry < 5; retry += 1) await pass(5 * MINUTE);
  expect(mail.sent).toHaveLength(1);
  chain.down = false;
  await pass(5 * MINUTE);
  chain.down = true;
  await pass(6 * HOUR);
  await pass(10 * MINUTE);
  expect(mail.sent).toHaveLength(2);
});

it("sends an alert the mail service refused again under the same key, and keeps to four a day", async () => {
  const { escapes, mail, pass } = await checking(6);
  for (let index = 0; index < 6; index += 1) escapes.set(`0xb${index}`, standing("0xbad"));
  mail.status = 500;
  await pass(0);
  mail.status = 200;
  await pass(MINUTE);
  await pass(MINUTE);
  expect(mail.sent.map(({ key }) => key)).toEqual([1, 2, 3, 4].map((row) => `production:wallet-recovery:${row}`));
  await pass(24 * HOUR + MINUTE);
  expect(mail.sent).toHaveLength(6);
});

it("keeps its alerts unsent, and says so, where no address is set", async () => {
  const { world, escapes } = await checking(1);
  escapes.set("0xb0", standing("0xbad"));
  await checkRecoveriesWhenDue({ ...world, mailer: null });
  expect(console.error).toHaveBeenCalledWith("wallet_recovery_alerts_unconfigured", { waiting: 1 });
});
