import { SLOW_TAP_BYTES, SLOW_TAP_PATH, type SlowTap } from "@realms-world/identity";
import { afterEach, expect, it, vi } from "vitest";

import type { IdentityAuth } from "./auth";
import type { IdentityEnv } from "./env";
import { routeIdentityRequest } from "./routes";

const origin = "https://play.realms.party";
const tap: SlowTap = {
  control: "Send",
  command: "Explore",
  page: "/g/map",
  touch: true,
  ms: 1_610,
  steps: [{ name: "settled", ms: 1_610 }],
};

const post = (body: string, { from = origin, withinBudget = true } = {}) =>
  routeIdentityRequest(
    new Request(origin + SLOW_TAP_PATH, { method: "POST", body, headers: { origin: from } }),
    {
      BASE_URL: origin,
      PUBLIC_RATE_LIMIT: { limit: async () => ({ success: withinBudget }) },
    } as unknown as IdentityEnv,
    {} as IdentityAuth,
    {} as Parameters<typeof routeIdentityRequest>[3],
  );

afterEach(() => vi.restoreAllMocks());

it("writes a slow tap to the Worker's log, with nothing the report's shape does not hold", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});

  expect((await post(JSON.stringify({ ...tap, account: "0x1" }))).status).toBe(204);

  expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ event: "slow_tap", ...tap }]);
});

it("refuses a malformed, oversized, foreign or repeated report without logging it", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});

  expect((await post("{")).status).toBe(400);
  expect((await post(JSON.stringify({ ...tap, ms: "slow" }))).status).toBe(400);
  expect((await post(JSON.stringify({ ...tap, control: "x".repeat(SLOW_TAP_BYTES) }))).status).toBe(400);
  expect((await post(JSON.stringify(tap), { from: "https://elsewhere.test" })).status).toBe(403);
  expect((await post(JSON.stringify(tap), { withinBudget: false })).status).toBe(429);

  expect(log).not.toHaveBeenCalled();
});
