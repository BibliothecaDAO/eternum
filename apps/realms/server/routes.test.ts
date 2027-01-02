import { beforeEach, expect, it, vi } from "vitest";
import type { IdentityEnv } from "./env";
import type { IdentityAuth } from "./auth";

const handlers = vi.hoisted(() => ({ directory: vi.fn(), devices: vi.fn(), chat: vi.fn() }));
vi.mock("./directory", () => ({
  handleDirectory: handlers.directory,
  handleDirectoryHistory: handlers.directory,
  handleRegisterShard: vi.fn(),
  handleRemoveShard: vi.fn(),
  directoryShard: vi.fn(),
}));
vi.mock("./devices", async (original) => ({
  ...(await original<typeof import("./devices")>()),
  handleDeviceChange: handlers.devices,
}));
vi.mock("./chat/routes", () => ({ routeChat: handlers.chat }));
import { routeIdentityRequest } from "./routes";

const limiter = (limit: number) => {
  const counts = new Map<string, number>();
  return {
    limit: vi.fn(async ({ key }: { key: string }) => {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    }),
  };
};
const origin = "https://play.realms.party";
const platform = {} as Parameters<typeof routeIdentityRequest>[3];
let env: IdentityEnv;
const auth = {} as IdentityAuth;
beforeEach(() => {
  vi.clearAllMocks();
  env = {
    BASE_URL: origin,
    ENVIRONMENT: "production",
    OPERATOR_TOKEN: "operator-secret",
    PUBLIC_RATE_LIMIT: limiter(30),
    DIRECTORY_RATE_LIMIT: limiter(600),
  } as unknown as IdentityEnv;
  handlers.directory.mockImplementation(async () => Response.json({ shard: null }));
  handlers.devices.mockImplementation(async () => Response.json({ signature: [] }));
  handlers.chat.mockImplementation(async () => Response.json({ blocked: [] }));
});

it("allows 100 viewers behind one IP to poll four times and read history twice each minute", async () => {
  for (let request = 0; request < 600; request += 1) {
    const path = request % 3 === 0 ? "/api/directory/history" : "/api/directory";
    const response = await routeIdentityRequest(
      new Request(origin + path, { headers: { "cf-connecting-ip": "192.0.2.1" } }),
      env,
      auth,
      platform,
    );
    expect(response.status).toBe(200);
  }
  expect(
    (
      await routeIdentityRequest(
        new Request(origin + "/api/directory", { headers: { "cf-connecting-ip": "192.0.2.1" } }),
        env,
        auth,
        platform,
      )
    ).status,
  ).toBe(429);
});

it("lets one IP try thirty Seal codes a minute before any reaches the account", async () => {
  const tryCode = (ip: string) =>
    routeIdentityRequest(
      new Request(origin + "/api/seal-code", {
        method: "POST",
        headers: { origin, "cf-connecting-ip": ip, "content-type": "application/json" },
        body: JSON.stringify({ code: "ABCD2345" }),
      }),
      env,
      auth,
      platform,
    );
  for (let attempt = 0; attempt < 30; attempt += 1) expect((await tryCode("192.0.2.7")).status).not.toBe(429);
  const refused = await tryCode("192.0.2.7");
  expect([refused.status, await refused.json()]).toEqual([429, { error: "too_many_attempts" }]);
  expect((await tryCode("192.0.2.8")).status).not.toBe(429);
});

it.each([
  ["/api/account", "DELETE"],
  ["/api/devices", "POST"],
  ["/api/chat/blocks", "POST"],
  ["/api/chat/blocks/0x2", "DELETE"],
  ["/api/notifications/preferences", "POST"],
  ["/api/opening", "POST"],
  ["/api/order-intent", "POST"],
  ["/api/seal-code", "POST"],
  ["/api/seal-code/gifted", "POST"],
  ["/api/shop/external/quote", "POST"],
  ["/api/shop/external/pay", "POST"],
  ["/api/shop/stripe/intent", "POST"],
  ["/api/notifications/push/subscribe", "POST"],
])("rejects sibling-origin and originless cookie mutations at %s", async (path, method) => {
  for (const originHeader of [null, "https://herald.realms.party", "null"]) {
    const headers: Record<string, string> = { cookie: "session=example", "content-type": "text/plain" };
    if (originHeader) headers.origin = originHeader;
    const response = await routeIdentityRequest(
      new Request(origin + path, { method, headers, body: "{}" }),
      env,
      auth,
      platform,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "invalid_origin" });
  }
  expect(handlers.devices).not.toHaveBeenCalled();
  expect(handlers.chat).not.toHaveBeenCalled();
});

it("accepts app-origin mutations and leaves operator routes to bearer authentication", async () => {
  const response = await routeIdentityRequest(
    new Request(origin + "/api/devices", { method: "POST", headers: { origin }, body: "{}" }),
    env,
    auth,
    platform,
  );
  expect(response.status).toBe(200);
  expect(handlers.devices).toHaveBeenCalledOnce();
  const denied = await routeIdentityRequest(
    new Request(origin + "/api/devices/bots", { method: "POST" }),
    env,
    auth,
    platform,
  );
  expect(denied.status).toBe(401);
});

it.each([
  "/api/operator/chat-retention",
  "/api/operator/seal-codes",
  "/api/operator/devices/unapproved",
  "/api/operator/devices/remove-unapproved",
])("answers an operator POST at %s without an Origin by its token, never by the origin rule", async (path) => {
  for (const authorization of [undefined, "Bearer wrong"]) {
    const response = await routeIdentityRequest(
      new Request(origin + path, { method: "POST", headers: authorization ? { authorization } : {}, body: "{}" }),
      env,
      auth,
      platform,
    );
    expect([response.status, await response.json()]).toEqual([401, { error: "unauthorized" }]);
  }
});

it("requires bearer operator auth on GET /api/operator/seal-codes", async () => {
  for (const authorization of [undefined, "Bearer wrong"]) {
    const response = await routeIdentityRequest(
      new Request(origin + "/api/operator/seal-codes", {
        method: "GET",
        headers: authorization ? { authorization } : {},
      }),
      env,
      auth,
      platform,
    );
    expect([response.status, await response.json()]).toEqual([401, { error: "unauthorized" }]);
  }
});

it("routes GET /api/shop/stripe/intent/:id to the Stripe payment status handler and exempts the Stripe webhook from same-origin", async () => {
  const signedOutAuth = { api: { getSession: async () => null } } as unknown as IdentityAuth;
  const status = await routeIdentityRequest(
    new Request(origin + "/api/shop/stripe/intent/pi_test_1", { method: "GET" }),
    env,
    signedOutAuth,
    platform,
  );
  expect([status.status, await status.json()]).toEqual([401, { error: "unauthorized" }]);

  const webhook = await routeIdentityRequest(
    new Request(origin + "/api/shop/stripe/webhook", { method: "POST", body: "{}" }),
    env,
    signedOutAuth,
    platform,
  );
  expect([webhook.status, await webhook.json()]).toEqual([503, { error: "stripe_disabled" }]);
});

const BROWSER = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";

it("answers the session without waiting for its browser's record, and still writes that record", async () => {
  const user = { id: "user-1", realmsId: "0xabc" };
  const sessionAuth = {
    handler: async () => Response.json({ user, session: { userId: user.id } }),
  } as unknown as IdentityAuth;
  let finishWrite = () => {};
  const writes: unknown[][] = [];
  env.DB = {
    prepare: () => ({
      bind: (...values: unknown[]) => ({
        run: () => {
          writes.push(values);
          return new Promise<void>((resolve) => (finishWrite = resolve));
        },
      }),
    }),
  } as unknown as D1Database;
  const afterResponse: Promise<unknown>[] = [];

  const response = await routeIdentityRequest(
    new Request(origin + "/api/auth/get-session", { headers: { cookie: `realms-identity.browser=${BROWSER}` } }),
    env,
    sessionAuth,
    { ...platform, afterResponse: (work) => void afterResponse.push(work) },
  );

  expect(await response.json()).toEqual({ user, session: { userId: user.id } });
  expect(writes).toEqual([[user.realmsId, BROWSER]]);
  finishWrite();
  await expect(Promise.all(afterResponse)).resolves.toHaveLength(1);
});

it("only opens the two staging game endpoints to the exact game origin", async () => {
  const game = "https://zkube.dev-realms.party";
  const call = (path: string, source: string, headers = "Content-Type", method = "POST") =>
    routeIdentityRequest(
      new Request(env.BASE_URL + path, {
        method: "OPTIONS",
        headers: { origin: source, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers },
      }),
      env,
      auth,
      platform,
    );
  expect((await call("/api/device", game)).status).toBe(403);
  env = { ...env, ENVIRONMENT: "staging" };
  expect((await call("/api/device", game)).status).toBe(403);
  env = { ...env, BASE_URL: "https://play.dev-realms.party" };
  for (const path of ["/api/challenge", "/api/device"]) {
    const preflight = await call(path, game);
    expect(preflight.status).toBe(204);
    expect(Object.fromEntries(preflight.headers)).toEqual({
      "access-control-allow-origin": game,
      "access-control-allow-methods": "POST",
      "access-control-allow-headers": "Content-Type",
      "cache-control": "no-store",
      vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
    });
    for (const source of [
      "null",
      "https://sibling.dev-realms.party",
      game + ".example.org",
      "https://zkube.realms.party",
    ]) {
      const response = await call(path, source);
      expect(response.status).toBe(403);
      expect(response.headers.has("access-control-allow-origin")).toBe(false);
    }
    expect((await call(path, game, "content-type, authorization")).status).toBe(403);
    expect((await call(path, game, "content-type", "GET")).status).toBe(403);
    const bad = await routeIdentityRequest(
      new Request(env.BASE_URL + path, { method: "POST", headers: { origin: game } }),
      env,
      auth,
      platform,
    );
    expect(bad.status).toBe(400);
    expect(bad.headers.get("access-control-allow-origin")).toBe(game);
    expect(bad.headers.get("access-control-allow-credentials")).toBeNull();
    expect(bad.headers.get("cache-control")).toBe("no-store");
  }
  for (const path of [
    "/api/devices",
    "/api/game/registration/options",
    "/api/game/registration/finish",
    "/api/game/devices/revoke",
  ]) {
    const denied = await routeIdentityRequest(
      new Request(env.BASE_URL + path, { method: "POST", headers: { origin: game } }),
      env,
      auth,
      platform,
    );
    expect(denied.status).toBe(403);
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
  }
});
