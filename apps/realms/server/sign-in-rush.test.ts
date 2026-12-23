import { readdirSync, readFileSync } from "node:fs";
import { unstable_readConfig } from "wrangler";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NODE_ENV = "production";
});

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { createIdentityAuth, type IdentityAuth } from "./auth";
import type { IdentityEnv } from "./env";
import { routeIdentityRequest } from "./routes";

const ORIGIN = "https://play.realms.test";
const SHARED_ADDRESS = "192.0.2.60";
const CLASS_SIZE = 60;
const MIGRATIONS = new URL("../migrations/", import.meta.url);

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
    ratelimits.map(({ name, simple }) => {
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
  const statements = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .flatMap((file) =>
      readFileSync(new URL(file, MIGRATIONS), "utf8")
        .replace(/^--.*$/gm, "")
        .split(";"),
    )
    .filter((statement) => statement.trim());
  await database.batch(statements.map((statement) => database.prepare(statement)));
  return database;
};

const unused = async (): Promise<never> => {
  throw new Error("signing in reads no wallet");
};

describe.each(["staging", "production"] as const)("signing in from one shared address on %s", (environment) => {
  const sentCodes = new Map<string, string>();
  let env: IdentityEnv;
  let auth: IdentityAuth;

  beforeEach(async () => {
    sentCodes.clear();
    env = {
      ...deployedLimits(environment),
      ENVIRONMENT: environment,
      BASE_URL: ORIGIN,
      BETTER_AUTH_SECRET: "sign-in-rush-secret-sign-in-rush-secret",
      DISCORD_CLIENT_ID: "discord-client",
      DISCORD_CLIENT_SECRET: "discord-secret",
      DB: await migratedDatabase(),
    } as unknown as IdentityEnv;
    auth = createIdentityAuth(env, {
      verifyWalletSignature: unused,
      sendSignInCode: async (email, code) => void sentCodes.set(email, code),
      paymaster: { canSponsor: false, build: unused, execute: unused },
      isDeployed: unused,
      readEscape: unused,
      readBackup: unused,
      isCoSigner: unused,
    });
  });

  const post = (path: string, body: object, address = SHARED_ADDRESS) =>
    routeIdentityRequest(
      new Request(ORIGIN + path, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json", "cf-connecting-ip": address },
        body: JSON.stringify(body),
      }),
      env,
      auth,
      {} as Parameters<typeof routeIdentityRequest>[3],
    );
  const ask = (email: string, address?: string) => post(ASK, { email, type: "sign-in" }, address);
  const enter = (email: string, otp: string) => post(ENTER, { email, otp });
  const start = () => post(START, { provider: "discord", callbackURL: "/" });
  const statusesOf = async (answers: Promise<Response>[]) => (await Promise.all(answers)).map(({ status }) => status);
  const everyone = Array.from({ length: CLASS_SIZE }, (_, player) => `player-${player}@realms.test`);
  const allIn = everyone.map(() => 200);

  it("lets 60 players in within a minute, by email or by Discord", async () => {
    expect(await statusesOf(everyone.map((email) => ask(email)))).toEqual(allIn);
    expect(await statusesOf(everyone.map((email) => enter(email, sentCodes.get(email)!)))).toEqual(allIn);
    expect(await statusesOf(everyone.map(start))).toEqual(allIn);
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

  it("still limits the sign-in service's other routes by address", async () => {
    const answers = Array.from({ length: 601 }, () => post("/api/auth/sign-out", {}));
    expect((await statusesOf(answers)).filter((status) => status === 429)).toEqual([429]);
  });
});
