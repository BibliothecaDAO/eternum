import { GAME_ENVIRONMENTS } from "@bibliothecadao/launch-service/operator-api";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { unstable_readConfig } from "wrangler";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { disposeWorker } from "../../../packages/value-ledger/test-support/workerd";
import environments from "../../../deploy/first/environments.json";

/**
 * Each environment's Worker as Cloudflare would run it: the bundle wrangler deploys for that environment, D1 and R2 in
 * workerd. Access and the client are faked at the network edge, the launch Worker at its service binding.
 */
const TEAM = "realms.cloudflareaccess.com";
const AUD = "admin-aud";
const DEV = environments.dev.origin;
const PRODUCTION = environments.production.origin;
/** status-monitor keeps 90 days of uptime per probe, and its document guard refuses any other length. */
const NINETY_DAYS = Array.from({ length: 90 }, (_, day) => ({
  date: new Date(Date.UTC(2026, 6, 19 + day)).toISOString().slice(0, 10),
  uptime: 1,
}));

let dev: Miniflare;
let production: Miniflare;
let bundleRoot: string;
let signingKey: CryptoKey;
let strangerKey: CryptoKey;
/** The keys Access publishes; a test rotates them. */
let publishedKeys: (JsonWebKey & { kid: string })[] = [];
let launchCalls: { url: string; method: string; authorization: string | null; body: string }[] = [];
let launchRedirects = false;

const encode = (value: object | Uint8Array) =>
  Buffer.from(value instanceof Uint8Array ? value : JSON.stringify(value)).toString("base64url");
const rsaKeys = async () =>
  (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;

/** An Access token for this team, signed as Access signs it. */
const accessToken = async (claims: Record<string, unknown>, key = signingKey, kid = "key-1") => {
  const header = encode({ alg: "RS256", kid, typ: "JWT" });
  const payload = encode({ iss: `https://${TEAM}`, exp: Math.floor(Date.now() / 1000) + 600, ...claims });
  const signed = new TextEncoder().encode(`${header}.${payload}`);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, signed);
  return `${header}.${payload}.${encode(new Uint8Array(signature))}`;
};
const owner = () => accessToken({ aud: [AUD], email: "owner@realms.world" });
/** An operator Access lets in, who is not among production's writers. */
const operator = () => accessToken({ aud: [AUD], email: "ops@realms.world" });

/** The page's own origin, which its fetches name on every write. */
const PAGE = "https://admin.test";

const call = async (
  worker: Miniflare,
  path: string,
  token: string | null,
  { origin = PAGE, ...init }: { method?: string; body?: string; origin?: string } = {},
) => {
  const headers: Record<string, string> = { origin, ...(token ? { "cf-access-jwt-assertion": token } : {}) };
  const response = await worker.dispatchFetch(`${PAGE}${path}`, { ...init, headers });
  return { status: response.status, body: (await response.json()) as Record<string, any> };
};

const launchAnswer = (request: Request, body: string): Response => {
  const url = new URL(request.url);
  if (request.method !== "GET") return Response.json({ status: "queued" }, { status: 202 });
  if (url.pathname === "/api/factory/calendar")
    return Response.json({
      phases: [{ phase: "frontier", season: 1, startsAt: "2026-10-15T20:00:00Z", endsAt: "2026-10-22T20:00:00Z" }],
    });
  if (url.pathname === "/api/slots") return Response.json({ slots: [] });
  if (url.pathname === "/api/factory/runs") {
    const environment = url.searchParams.get("environment");
    const createdAt = environment === "madara.blitz" ? "2026-10-16T10:00:00Z" : "2026-10-15T10:00:00Z";
    return Response.json({
      runs: [{ gameName: `${environment}-run`, environment, kind: "game", status: "complete", createdAt }],
    });
  }
  if (url.pathname === "/api/factory/version")
    return Response.json({ service: "launch", environment: "staging", version: "v-id", revision: "7ba76ed03a0" });
  return Response.json({ error: `unexpected ${url.pathname} ${body}` }, { status: 404 });
};

/**
 * The client's Pages, which is all a public fetch reaches on the admin's own zone: Cloudflare skips the launch
 * Worker's zone routes for a subrequest from the same zone.
 */
const pagesAnswer = (request: Request): Response => {
  if (new URL(request.url).pathname === "/sw.js")
    return new Response(`self.REALMS_RELEASE = "7ba76ed03a0";\nprecache();`);
  return new Response("Method Not Allowed", { status: 405 });
};

/** The launch Worker the admin's wrangler environment binds as LAUNCH. */
const launchBinding = (wranglerEnvironment: "staging" | "production") =>
  unstable_readConfig({
    config: new URL("../wrangler.jsonc", import.meta.url).pathname,
    env: wranglerEnvironment,
  }).services?.find((service: { binding: string; service: string }) => service.binding === "LAUNCH")?.service;
const launchWorker = (wranglerEnvironment: "staging" | "production") =>
  unstable_readConfig({
    config: new URL("../../launch-service/wrangler.jsonc", import.meta.url).pathname,
    env: wranglerEnvironment,
  }).name;

const statusState = (chainId: string) =>
  JSON.stringify({
    document: {
      version: 1,
      checked_at: 1_760_625_000,
      components: [
        { id: "launch", name: "Launch service", status: "up", latency_ms: 120, since: 0, days: NINETY_DAYS },
      ],
      incidents: [],
    },
    targets: [{ url: "https://herald.test", chainId }],
    counters: {},
  });

const CHAT_SCRIPT = `import { WorkerEntrypoint } from "cloudflare:workers";
export default { fetch: () => new Response(null, { status: 404 }) };
export class ChatModeration extends WorkerEntrypoint {
  rooms() { return [{ id: "world:global", name: "Global" }]; }
  room(id) { return { id: id ?? "world:global", messages: [] }; }
  timedOut() { return [{ realmsId: "0xa1", name: "Aldric", until: 1 }]; }
  remove(room, which) {
    if (room === "world:down") throw new Error("The room is down");
    const at = Date.now() - (which.realmsId === "0xb2" ? 29.5 : 1) * 24 * 60 * 60 * 1000;
    return [{ id: "m", realmsId: "0xa1", name: "Aldric", text: "said in " + room + JSON.stringify(which), at }];
  }
  timeOut(realmsId, hours) {
    return realmsId === "0xdead" ? null : { until: hours };
  }
  liftTimeout() {}
}`;

/** One environment's admin, bundled by wrangler for that environment, with the secrets its setup installs. */
const startAdmin = async (
  wranglerEnvironment: "staging" | "production",
  secrets: Record<string, string>,
  chainId: string,
) => {
  const bundle = join(bundleRoot, wranglerEnvironment);
  execFileSync("pnpm", ["exec", "wrangler", "deploy", "--dry-run", "--env", wranglerEnvironment, "--outdir", bundle], {
    cwd: new URL("..", import.meta.url).pathname,
    stdio: "ignore",
  });
  const admin = {
    name: "admin",
    modulesRoot: bundle,
    modules: [{ type: "ESModule" as const, path: join(bundle, "worker.js") }],
    compatibilityDate: "2026-07-30",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: `admin-${wranglerEnvironment}` },
    r2Buckets: { STATUS: `status-${wranglerEnvironment}` },
    serviceBindings: {
      CHAT: { name: "chat", entrypoint: "ChatModeration" },
      ASSETS: () => new Response("the page"),
      LAUNCH: async (request: Request) => {
        const body = await request.text();
        if (request.method !== "GET") {
          if (launchRedirects)
            return new Response(null, { status: 302, headers: { location: "https://elsewhere.test/" } });
          launchCalls.push({
            url: request.url,
            method: request.method,
            authorization: request.headers.get("authorization"),
            body,
          });
        }
        return launchAnswer(request, body);
      },
    },
    bindings: {
      ADMIN_ENVIRONMENT: wranglerEnvironment === "staging" ? "dev" : "production",
      ACCESS_TEAM_DOMAIN: TEAM,
      ACCESS_AUD: AUD,
      ...secrets,
    },
    outboundService: async (request: Request) => {
      const url = new URL(request.url);
      if (url.host === TEAM && url.pathname === "/cdn-cgi/access/certs") return Response.json({ keys: publishedKeys });
      if (url.origin !== DEV && url.origin !== PRODUCTION) return new Response("unknown host", { status: 599 });
      return pagesAnswer(request);
    },
  };
  const chat = {
    name: "chat",
    modules: true as const,
    script: CHAT_SCRIPT,
    compatibilityDate: admin.compatibilityDate,
  };
  const worker = new Miniflare({ workers: [admin, chat] });
  const db = await worker.getD1Database("DB");
  const migrations = new URL("../migrations/", import.meta.url);
  const statements = readdirSync(migrations)
    .sort()
    .map((file) => readFileSync(new URL(file, migrations), "utf8").replace(/^--.*$/gm, ""))
    .join(";")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
  await db.batch(statements.map((statement) => db.prepare(statement)));
  await (await worker.getR2Bucket("STATUS")).put("state.json", statusState(chainId));
  return worker;
};

let publicKey: CryptoKey;
let strangerPublicKey: CryptoKey;

const publishedKey = async (key: CryptoKey, kid: string): Promise<JsonWebKey & { kid: string }> => ({
  ...((await crypto.subtle.exportKey("jwk", key)) as JsonWebKey),
  kid,
  alg: "RS256",
  use: "sig",
});

beforeAll(async () => {
  bundleRoot = mkdtempSync(join(tmpdir(), "admin-bundle-"));
  const pair = await rsaKeys();
  signingKey = pair.privateKey;
  publicKey = pair.publicKey;
  const stranger = await rsaKeys();
  strangerKey = stranger.privateKey;
  strangerPublicKey = stranger.publicKey;
  publishedKeys = [await publishedKey(publicKey, "key-1")];
  dev = await startAdmin("staging", { OPERATOR_TOKEN: "dev-operator-token" }, "0xdev");
  production = await startAdmin(
    "production",
    { OPERATOR_TOKEN: "production-operator-token", ADMIN_WRITERS: "owner@realms.world" },
    "0xmainnet",
  );
});

afterEach(async () => {
  launchCalls = [];
  launchRedirects = false;
  publishedKeys = publishedKeys.slice(0, 1);
  for (const worker of [dev, production]) await (await worker.getD1Database("DB")).prepare("DELETE FROM actions").run();
});

afterAll(async () => {
  await disposeWorker(dev);
  await disposeWorker(production);
  rmSync(bundleRoot, { recursive: true, force: true });
});

describe("who may call", () => {
  it("refuses a call without a live Access token of this team's application", async () => {
    expect((await call(dev, "/api/games", null)).status).toBe(403);
    const foreign = await accessToken({ aud: [AUD], email: "x@y" }, strangerKey);
    expect((await call(dev, "/api/games", foreign)).body).toEqual({ error: "Access token signature is invalid" });
    expect((await call(dev, "/api/games", await accessToken({ aud: ["other"], email: "x@y" }))).status).toBe(403);
    const expired = await accessToken({ aud: [AUD], email: "x@y", exp: 1 });
    expect((await call(dev, "/api/games", expired)).body).toEqual({ error: "Access session expired" });
    expect((await call(dev, "/api/session", await owner())).body).toEqual({
      email: "owner@realms.world",
      environment: "dev",
      other: { environment: "production", url: environments.production.admin },
    });
  });

  it("lets production's operators read, and only its writers act", async () => {
    expect((await call(production, "/api/games", await operator())).status).toBe(200);
    const phase = {
      method: "PUT",
      body: JSON.stringify({ season: 2, startsAt: "2026-11-03T06:30:00Z", endsAt: "2026-11-06T14:30:00Z" }),
    };
    expect(await call(production, "/api/actions/calendar/frontier", await operator(), phase)).toEqual({
      status: 403,
      body: { error: "Production actions are open to the owner's list only" },
    });
    expect(launchCalls).toEqual([]);
    expect((await call(production, "/api/audit", await owner())).body.actions).toEqual([]);
    expect((await call(production, "/api/actions/calendar/frontier", await owner(), phase)).status).toBe(202);
    expect(launchCalls.map((sent) => [sent.url, sent.authorization])).toEqual([
      [`${PRODUCTION}/api/factory/calendar/frontier`, "Bearer production-operator-token"],
    ]);
  });

  it("refuses a write another site sends with the operator's cookie, sending and logging nothing", async () => {
    const phase = {
      method: "PUT",
      body: JSON.stringify({ season: 2, startsAt: "2026-11-03T06:30:00Z", endsAt: "2026-11-06T14:30:00Z" }),
    };
    for (const origin of ["https://attacker.test", "null", ""])
      expect(
        await call(production, "/api/actions/calendar/frontier", await owner(), { ...phase, origin }),
        origin,
      ).toEqual({
        status: 403,
        body: { error: "Actions are sent from the admin page only" },
      });
    expect(launchCalls).toEqual([]);
    expect((await call(production, "/api/audit", await owner())).body.actions).toEqual([]);
  });

  it("accepts a token signed with a key Access rotated in after the keys were cached", async () => {
    expect((await call(dev, "/api/session", await owner())).status).toBe(200);
    publishedKeys = [...publishedKeys, await publishedKey(strangerPublicKey, "key-2")];
    const rotated = await accessToken({ aud: [AUD], email: "owner@realms.world" }, strangerKey, "key-2");
    expect((await call(dev, "/api/session", rotated)).status).toBe(200);
  });

  it("serves the page itself from the assets, without the API", async () => {
    expect(await (await dev.dispatchFetch("https://admin.test/")).text()).toBe("the page");
  });
});

describe("launch binding", () => {
  it.each(["staging", "production"] as const)("binds %s's admin to the same environment's launch Worker", (env) => {
    expect(launchBinding(env)).toBe(launchWorker(env));
  });

  it.each(["staging", "production"] as const)(
    "serves %s's admin on its Access hostname only, with no preview URL",
    (env) => {
      expect(
        unstable_readConfig({ config: new URL("../wrangler.jsonc", import.meta.url).pathname, env }).preview_urls,
      ).toBe(false);
    },
  );
});

describe("chat binding", () => {
  it.each(["staging", "production"] as const)("binds %s's admin to the same environment's identity Worker", (env) => {
    const read = (config: string) => unstable_readConfig({ config: new URL(config, import.meta.url).pathname, env });
    expect(read("../wrangler.jsonc").services).toContainEqual({
      binding: "CHAT",
      service: read("../../realms/wrangler.jsonc").name,
      entrypoint: "ChatModeration",
    });
  });
});

describe("chat", () => {
  const GLOBAL = "world:global";
  const act = async (worker: Miniflare, token: Promise<string>, verb: string, body: object) =>
    call(worker, `/api/actions/chat/${verb}`, await token, { method: "POST", body: JSON.stringify(body) });

  it("reads a room, Global unless one is named, with the lengths a timeout may have", async () => {
    const opened = (id: string) => ({
      rooms: { ok: true, value: [{ id: GLOBAL, name: "Global" }] },
      room: { ok: true, value: { id, messages: [] } },
      timedOut: { ok: true, value: [{ realmsId: "0xa1", name: "Aldric", until: 1 }] },
      timeoutHours: [1, 24, 168, 720],
      removalLimit: 100,
    });
    expect((await call(production, "/api/chat", await operator())).body).toEqual(opened(GLOBAL));
    expect((await call(production, "/api/chat?room=aspect%3A0xa%3A1%3A2", await operator())).body).toEqual(
      opened("aspect:0xa:1:2"),
    );
    expect((await call(production, "/api/chat", null)).status).toBe(403);
  });

  it("logs each act with who did it and the deleted text", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const by = { room: GLOBAL, realmsId: "0xa1" };
    const { body } = await act(production, owner(), "remove-message", { room: GLOBAL, id });
    expect(body.removed).toMatchObject([{ realmsId: "0xa1", name: "Aldric", text: `said in ${GLOBAL}{"id":"${id}"}` }]);
    await act(production, owner(), "remove-player-messages", by);
    expect((await act(production, owner(), "time-out", { realmsId: "0xa1", hours: 24 })).body).toEqual({ until: 24 });
    await act(production, owner(), "lift-timeout", { realmsId: "0xa1" });
    const { actions } = (await call(production, "/api/audit", await owner())).body;
    expect(
      actions.map((row: { email: string; action: string; request: string; removed: { text: string }[] }) => [
        row.email,
        row.action,
        JSON.parse(row.request),
        row.removed.map(({ text }) => text),
      ]),
    ).toEqual([
      ["owner@realms.world", "Lift a player's chat timeout", { realmsId: "0xa1" }, []],
      ["owner@realms.world", "Time out a player in chat, 24 h", { realmsId: "0xa1", hours: 24 }, []],
      ["owner@realms.world", "Delete a player's chat messages", by, [`said in ${GLOBAL}{"realmsId":"0xa1"}`]],
      ["owner@realms.world", "Delete a chat message", { room: GLOBAL, id }, [`said in ${GLOBAL}{"id":"${id}"}`]],
    ]);
    expect(launchCalls).toEqual([]);
  });

  it("refuses an act from anyone but production's writers, and one that is not whole, logging nothing", async () => {
    const whole = { realmsId: "0xa1", hours: 24 };
    expect((await act(production, operator(), "time-out", whole)).status).toBe(403);
    expect((await act(production, owner(), "time-out", { ...whole, hours: 2 })).status).toBe(400);
    expect((await act(production, owner(), "time-out", { ...whole, realmsId: "Aldric" })).status).toBe(400);
    expect((await act(production, owner(), "remove-message", { room: GLOBAL })).status).toBe(400);
    expect((await act(production, owner(), "constructor", whole)).status).toBe(404);
    expect((await call(production, "/api/audit", await owner())).body.actions).toEqual([]);
  });

  it("keeps an act that failed in the log, with its reason", async () => {
    expect(await act(dev, owner(), "remove-player-messages", { room: "world:down", realmsId: "0xa1" })).toEqual({
      status: 502,
      body: { error: "The room is down" },
    });
    expect((await act(dev, owner(), "time-out", { realmsId: "0xdead", hours: 1 })).status).toBe(410);
    expect((await call(dev, "/api/audit", await owner())).body.actions).toMatchObject([
      { state: "done", status: 410, response: JSON.stringify({ error: "This account was deleted" }), removed: [] },
      { state: "failed", response: "The room is down", removed: [] },
    ]);
  });

  it("forgets a deleted message's text before it is thirty days old, and keeps who did what", async () => {
    await act(dev, owner(), "remove-player-messages", { room: "world:down", realmsId: "0xa1" });
    await act(dev, owner(), "remove-player-messages", { room: GLOBAL, realmsId: "0xa1" });
    await act(dev, owner(), "remove-player-messages", { room: GLOBAL, realmsId: "0xb2" });
    await act(dev, owner(), "time-out", { realmsId: "0xa1", hours: 1 });
    const audited = async () => (await call(dev, "/api/audit", await owner())).body.actions;
    const before = await audited();
    expect(before.map((row: { removed: object[] }) => row.removed.length)).toEqual([0, 1, 1, 0]);
    await (await dev.getWorker()).scheduled({ cron: "0 4 * * *" });
    const after = await audited();
    expect(after[1]).toEqual({ ...before[1], response: JSON.stringify({ removed: [] }), removed: [] });
    expect([after[0], after[2], after[3]]).toEqual([before[0], before[2], before[3]]);
  });
});

describe("screens", () => {
  it("reads the Games screen from status-monitor and the environment's launch service", async () => {
    const { body } = await call(dev, "/api/games", await owner());
    expect(body.origin).toBe(DEV);
    expect(body.status).toEqual({
      ok: true,
      value: {
        checkedAt: 1_760_625_000,
        components: [{ id: "launch", name: "Launch service", status: "up", latency_ms: 120 }],
      },
    });
    expect(body.calendar.value).toEqual([
      { phase: "frontier", season: 1, startsAt: "2026-10-15T20:00:00Z", endsAt: "2026-10-22T20:00:00Z" },
    ]);
    expect(body.runs.value.map((run: { gameName: string }) => run.gameName)).toEqual(
      GAME_ENVIRONMENTS.map((environment) => `${environment}-run`),
    );
  });

  it("shows what runs where and the commands that deploy it, sending nothing", async () => {
    expect((await call(production, "/api/deploys", await owner())).body).toEqual({
      environment: "production",
      workers: { ok: true, value: { version: "v-id", revision: "7ba76ed03a0" } },
      client: { ok: true, value: "7ba76ed03a0" },
      shards: { ok: true, value: [{ url: "https://herald.test", chainId: "0xmainnet" }] },
      commands: {
        box: "pnpm run deploy production",
        cloudflare: 'pnpm run deploy:cloudflare production "$HOME/.realms-production"',
      },
    });
    expect(launchCalls).toEqual([]);
  });
});

describe("actions", () => {
  it("sends a phase to dev's launch service with dev's token and logs who sent it", async () => {
    const body = JSON.stringify({ season: 2, startsAt: "2026-11-03T06:30:00Z", endsAt: "2026-11-06T14:30:00Z" });
    expect(await call(dev, "/api/actions/calendar/frontier", await owner(), { method: "PUT", body })).toEqual({
      status: 202,
      body: { status: "queued" },
    });
    expect(launchCalls).toEqual([
      { url: `${DEV}/api/factory/calendar/frontier`, method: "PUT", authorization: "Bearer dev-operator-token", body },
    ]);
    expect((await call(dev, "/api/audit", await owner())).body.actions).toMatchObject([
      {
        email: "owner@realms.world",
        environment: "dev",
        action: "Set frontier phase",
        request: JSON.stringify({ method: "PUT", path: "/api/factory/calendar/frontier", body: JSON.parse(body) }),
        state: "done",
        status: 202,
      },
    ]);
  });

  it("deletes a production run with production's token, on the launch route it names", async () => {
    await call(production, "/api/actions/runs/madara.blitz/blitz-20261016-1400/delete", await owner(), {
      method: "POST",
    });
    expect(launchCalls).toEqual([
      {
        url: `${PRODUCTION}/api/factory/runs/madara.blitz/blitz-20261016-1400/actions/delete`,
        method: "POST",
        authorization: "Bearer production-operator-token",
        body: "",
      },
    ]);
  });

  it("refuses a route it cannot name exactly, before anything is sent", async () => {
    const token = await owner();
    for (const path of [
      "/api/actions/runs/madara.blitz/..%2Fslots/delete",
      "/api/actions/runs/other.env/name/delete",
      "/api/actions/results/madara.blitz/name/delete",
      "/api/actions/calendar/eternum",
      "/api/actions/calendar/blitz",
      "/api/actions/slots/Upper/refund",
      "/api/actions/slots",
    ]) {
      const method = path.includes("calendar") ? "PUT" : "POST";
      expect((await call(dev, path, token, { method, body: "{}" })).status, path).toBe(404);
    }
    expect((await call(dev, "/api/actions/calendar/frontier", token, { method: "PUT", body: "[1]" })).status).toBe(400);
    expect(launchCalls).toEqual([]);
  });

  it("answers what the launch service did when the audit cannot record it, and never logs the action as failed", async () => {
    const db = await dev.getD1Database("DB");
    // The audit database refuses the completion, after the launch service has already acted.
    await db
      .prepare(
        "CREATE TRIGGER refuse_done BEFORE UPDATE ON actions WHEN NEW.state = 'done' BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END",
      )
      .run();
    try {
      const body = JSON.stringify({ season: 2, startsAt: "2026-11-03T06:30:00Z", endsAt: "2026-11-06T14:30:00Z" });
      expect(await call(dev, "/api/actions/calendar/frontier", await owner(), { method: "PUT", body })).toEqual({
        status: 202,
        body: { status: "queued" },
      });
      expect(launchCalls).toHaveLength(1);
    } finally {
      await db.prepare("DROP TRIGGER refuse_done").run();
    }
    expect((await call(dev, "/api/audit", await owner())).body.actions).toMatchObject([
      { action: "Set frontier phase", state: "sent", status: null, response: null },
    ]);
  });

  it("forwards the calendar dates unchanged and records the request", async () => {
    const body = JSON.stringify({ season: 2, startsAt: "2026-11-03T06:30:00Z", endsAt: "2026-11-06T14:30:00Z" });
    const response = await call(dev, "/api/actions/calendar/frontier", await owner(), { method: "PUT", body });
    expect(response.status).toBe(202);
    expect(launchCalls).toMatchObject([{ method: "PUT", body }]);
    const [action] = (await call(dev, "/api/audit", await owner())).body.actions;
    expect(action).toMatchObject({ action: "Set frontier phase", state: "done", status: 202 });
    expect(JSON.parse(action.request)).toEqual({
      method: "PUT",
      path: "/api/factory/calendar/frontier",
      body: JSON.parse(body),
    });
  });

  it("keeps a sent action in the log as failed when the launch service answers with a redirect it refuses", async () => {
    launchRedirects = true;
    const body = JSON.stringify({ season: 2, startsAt: "2026-10-22T20:00:00Z", endsAt: "2026-10-29T20:00:00Z" });
    expect((await call(dev, "/api/actions/calendar/frontier", await owner(), { method: "PUT", body })).status).toBe(
      502,
    );
    expect((await call(dev, "/api/audit", await owner())).body.actions).toMatchObject([
      { action: "Set frontier phase", state: "failed", status: null, response: "operator_redirect_refused" },
    ]);
  });
});
