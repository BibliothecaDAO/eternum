import { unstable_readConfig } from "wrangler";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NODE_ENV = "production";
});

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { createIdentityAuth, type IdentityAuth } from "./auth";
import type { IdentityEnv } from "./env";
import { routeIdentityRequest } from "./routes";
import { migrationStatements } from "./workerd-harness";

const ORIGIN = "https://play.realms.test";
const SHARED_ADDRESS = "192.0.2.60";
const CLASS_SIZE = 60;
const UNUSED_CODES_A_DAY = 600;
const ALARMING_CODES_A_DAY = 1_600;

const ASK = "/api/auth/email-otp/send-verification-otp";
const ENTER = "/api/auth/sign-in/email-otp";
const START = "/api/auth/sign-in/social";
const HANDOFF = "/api/auth/social-handoff";

const deployedLimits = (environment: string) => {
  const { ratelimits } = unstable_readConfig({
    config: new URL("../wrangler.jsonc", import.meta.url).pathname,
    env: environment,
  });
  return Object.fromEntries(
    ratelimits.map(({ name, simple }: { name: string; simple: { limit: number } }) => {
      const counts = new Map<string, number>();
      const limit = async ({ key }: { key: string }) => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return { success: counts.get(key)! <= simple.limit };
      };
      return [name, { limit }];
    }),
  );
};

const migratedDatabase = async () => {
  const database = createTestD1();
  await database.batch(migrationStatements().map((statement) => database.prepare(statement)));
  return database;
};

const unused = async (): Promise<never> => {
  throw new Error("signing in reads no wallet");
};

describe.each(["staging", "production"] as const)("signing in from one shared address on %s", (environment) => {
  const sentCodes = new Map<string, string>();
  const mail = vi.fn<() => Promise<void>>();
  let env: IdentityEnv;
  let auth: IdentityAuth;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-07T12:00:00Z") });
    mail.mockReset().mockResolvedValue();
    sentCodes.clear();
    env = {
      ...deployedLimits(environment),
      ENVIRONMENT: environment,
      BASE_URL: ORIGIN,
      BETTER_AUTH_SECRET: "sign-in-rush-secret-sign-in-rush-secret",
      L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/test",
      DISCORD_CLIENT_ID: "discord-client",
      DISCORD_CLIENT_SECRET: "discord-secret",
      DB: await migratedDatabase(),
    } as unknown as IdentityEnv;
    auth = createIdentityAuth(env, {
      verifyWalletSignature: unused,
      sendSignInCode: async (email, code) => {
        await mail();
        sentCodes.set(email, code);
      },
      paymaster: { canSponsor: false, build: unused, execute: unused },
      isDeployed: unused,
      readEscape: unused,
      readBackup: unused,
      isCoSigner: unused,
    });
  });

  const send = (path: string, init: RequestInit, address = SHARED_ADDRESS, origin = ORIGIN) =>
    routeIdentityRequest(
      new Request(ORIGIN + path, {
        headers: { origin, "content-type": "application/json", "cf-connecting-ip": address },
        ...init,
      }),
      env,
      auth,
      {} as Parameters<typeof routeIdentityRequest>[3],
    );
  const post = (path: string, body: object, address?: string, origin?: string) =>
    send(path, { method: "POST", body: JSON.stringify(body) }, address, origin);
  const mailsCounted = async () =>
    (await env.DB.prepare(`SELECT coalesce(sum("asked"), 0) AS "asked" FROM "sign_in_mails"`).first<number>("asked"))!;
  const ask = (email: string, address?: string) => post(ASK, { email, type: "sign-in" }, address);
  const enter = (email: string, otp: string) => post(ENTER, { email, otp });
  const start = () => post(START, { provider: "discord", callbackURL: "/" });
  const statusesOf = async (answers: Promise<Response>[]) => (await Promise.all(answers)).map(({ status }) => status);
  const everyone = Array.from({ length: CLASS_SIZE }, (_, player) => `player-${player}@realms.test`);
  const allIn = everyone.map(() => 200);

  it("lets 60 players in within a minute, by email or by Discord", async () => {
    const statuses = { asked: [] as number[], entered: [] as number[], started: [] as number[] };
    for (const email of everyone) {
      statuses.asked.push((await ask(email)).status);
      statuses.entered.push((await enter(email, sentCodes.get(email) ?? "")).status);
      statuses.started.push((await start()).status);
    }
    expect(statuses).toEqual({ asked: allIn, entered: allIn, started: allIn });
    const accounts = await env.DB.prepare(`SELECT count(*) AS "count" FROM "user"`).first<{ count: number }>();
    expect(accounts?.count).toBe(CLASS_SIZE);
  });

  it("refuses the fourth code asked for one email in a minute, from any address", async () => {
    const answers = [];
    for (const address of ["192.0.2.1", "192.0.2.2", "192.0.2.3", "192.0.2.4"])
      answers.push(await ask("busy@realms.test", address));
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 429]);
    expect(await answers.at(-1)!.json()).toEqual({ error: "too_many_codes" });
  });

  it("refuses the fourth try on a code, the right one included", async () => {
    await ask("guess@realms.test");
    const code = sentCodes.get("guess@realms.test")!;
    const wrong = code === "000000" ? "111111" : "000000";
    const statuses = [];
    for (const otp of [wrong, wrong, wrong, code]) statuses.push((await enter("guess@realms.test", otp)).status);
    expect(statuses).toEqual([400, 400, 400, 403]);
  });

  it.each([
    ["asking for a code", ASK],
    ["entering a code", ENTER],
    ["entering another browser's code", HANDOFF],
    ["starting with Discord", START],
  ])("refuses %s once the address has used its minute, and leaves other addresses free", async (_, path) => {
    const spent = Array.from({ length: 2 * CLASS_SIZE }, () => post(path, {}));
    expect(await statusesOf(spent)).not.toContain(429);
    const refused = await post(path, {});
    expect([refused.status, await refused.json()]).toEqual([429, { error: "too_many_sign_ins" }]);
    expect((await post(path, {}, "192.0.2.61")).status).not.toBe(429);
  });

  const minutePasses = () => Object.assign(env, deployedLimits(environment));
  const askInTurns = async (codes: number, address?: string) => {
    const statuses = [];
    for (let asked = 0; asked < codes; asked += CLASS_SIZE) {
      minutePasses();
      const turn = Array.from({ length: Math.min(CLASS_SIZE, codes - asked) }, (_, index) =>
        ask(`stranger-${asked + index}@realms.test`, address),
      );
      statuses.push(...(await statusesOf(turn)));
    }
    minutePasses();
    return statuses;
  };

  it("refuses an address its 601st unused code of the day, while Discord still starts there and codes return the next day", async () => {
    expect(await askInTurns(UNUSED_CODES_A_DAY)).toEqual(Array(UNUSED_CODES_A_DAY).fill(200));
    const refused = await ask("late@realms.test");
    expect([refused.status, await refused.json()]).toEqual([429, { error: "no_codes_today" }]);
    expect((await start()).status).toBe(200);
    expect((await ask("late@realms.test", "192.0.2.61")).status).toBe(200);
    vi.setSystemTime(new Date("2027-01-08T00:00:01Z"));
    expect((await ask("late@realms.test")).status).toBe(200);
  });

  it("gives an address its place back for every code a player signs in with", async () => {
    await askInTurns(UNUSED_CODES_A_DAY);
    expect((await enter("stranger-0@realms.test", sentCodes.get("stranger-0@realms.test")!)).status).toBe(200);
    expect((await ask("next@realms.test")).status).toBe(200);
    expect((await ask("after@realms.test")).status).toBe(429);
  });

  it("counts an IPv6 network once, whichever of its addresses asks", async () => {
    const answers = Array.from({ length: 2 * CLASS_SIZE }, (_, host) => post(ASK, {}, `2001:db8:1:2::${host + 1}`));
    expect(await statusesOf(answers)).not.toContain(429);
    expect((await post(ASK, {}, "2001:db8:1:2:ffff::1")).status).toBe(429);
    expect((await post(ASK, {}, "2001:db8:1:3::1")).status).not.toBe(429);
  });

  it("says a code was not sent when the mail service refuses it, and Discord still starts", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mail.mockRejectedValueOnce(new Error("Identity email delivery refused: 429"));
    const refused = await ask("unlucky@realms.test");
    expect([refused.status, await refused.json()]).toEqual([503, { error: "code_not_sent" }]);
    expect(await mailsCounted()).toBe(0);
    expect((await start()).status).toBe(200);
    expect((await ask("unlucky@realms.test")).status).toBe(200);
  });

  it("frees no place for a request that asks for no sign-in code", async () => {
    await askInTurns(UNUSED_CODES_A_DAY);
    expect((await post(ASK, { type: "sign-in" })).status).toBe(400);
    expect((await post(ASK, { email: "late@realms.test", type: "forget-password" })).status).toBe(400);
    expect((await ask("late@realms.test")).status).toBe(429);
  });

  it("counts no mail for junk addresses, so they never raise the alarm", async () => {
    const junk = Array.from({ length: CLASS_SIZE }, (_, index) => ask(`junk${index}`));
    expect(await statusesOf(junk)).toEqual(Array(CLASS_SIZE).fill(400));
    expect(await mailsCounted()).toBe(0);
  });

  it.each([
    ["PUT", ASK],
    ["GET", ASK],
    ["POST", `${ASK}/`],
    ["POST", ASK.replace("/email-otp", "//email-otp")],
  ])("mails no code and counts none for a %s to %s", async (method, path) => {
    const body = method === "GET" ? null : JSON.stringify({ email: "a1@realms.test", type: "sign-in" });
    expect((await send(path, { method, body })).status).toBe(404);
    expect(mail).not.toHaveBeenCalled();
    expect(await mailsCounted()).toBe(0);
  });

  it("lets no other site use up a network's minute through a visitor's browser", async () => {
    for (const path of [ASK, ENTER, START, HANDOFF]) {
      const forged = Array.from({ length: 2 * CLASS_SIZE + 1 }, () =>
        post(path, { email: "a1@realms.test", type: "sign-in" }, SHARED_ADDRESS, "https://elsewhere.test"),
      );
      expect(new Set(await statusesOf(forged))).toEqual(new Set([403]));
    }
    expect((await ask("player@realms.test")).status).toBe(200);
    expect((await enter("player@realms.test", sentCodes.get("player@realms.test")!)).status).toBe(200);
    expect((await start()).status).toBe(200);
  });

  it("still counts a mail that left while someone used up its code's tries", async () => {
    mail.mockImplementationOnce(async () => {
      for (let attempt = 0; attempt < 4; attempt += 1) await enter("raced@realms.test", "wrong");
    });
    expect((await ask("raced@realms.test")).status).toBe(503);
    expect(await mailsCounted()).toBe(1);
  });

  it("counts no mail for a code refused because its email asked too often", async () => {
    for (let code = 0; code < 4; code += 1) await ask("busy@realms.test");
    expect(await mailsCounted()).toBe(3);
  });

  it("keeps a network with no codes left from spending another player's three a minute", async () => {
    await askInTurns(UNUSED_CODES_A_DAY);
    for (let attempt = 0; attempt < 3; attempt += 1)
      expect(await (await ask("victim@realms.test")).json()).toEqual({ error: "no_codes_today" });
    expect((await ask("victim@realms.test", "192.0.2.61")).status).toBe(200);
  });

  it("raises the monitor's alarm once the day's codes reach the plan's number", async () => {
    const health = async () =>
      (
        await routeIdentityRequest(
          new Request(`${ORIGIN}/api/health/sign-in-mails`),
          env,
          auth,
          {} as Parameters<typeof routeIdentityRequest>[3],
        )
      ).status;
    expect(await health()).toBe(200);
    await askInTurns(UNUSED_CODES_A_DAY, "192.0.2.1");
    await askInTurns(UNUSED_CODES_A_DAY, "192.0.2.2");
    await askInTurns(ALARMING_CODES_A_DAY - 2 * UNUSED_CODES_A_DAY - 1, "192.0.2.3");
    expect(await health()).toBe(200);
    await ask("last@realms.test", "192.0.2.3");
    expect(await health()).toBe(503);
  });

  it("still limits the sign-in service's other routes by address", async () => {
    const answers = Array.from({ length: 601 }, () => post("/api/auth/sign-out", {}));
    expect((await statusesOf(answers)).filter((status) => status === 429)).toEqual([429]);
  });
});
