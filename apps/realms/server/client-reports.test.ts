import {
  SLOW_TAP_BYTES,
  SLOW_TAP_PATH,
  VISIT_REPORT_BYTES,
  VISIT_REPORT_PATH,
  type SlowTap,
  type VisitReport,
} from "@realms-world/identity";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { IdentityAuth } from "./auth";
import type { IdentityEnv } from "./env";
import { routeIdentityRequest } from "./routes";

const origin = "https://play.realms.party";
const slowTap: SlowTap = {
  control: "Send",
  command: "Explore",
  page: "/g/map",
  touch: true,
  ms: 1_610,
  steps: [{ name: "settled", ms: 1_610 }],
};
const visit: VisitReport = {
  engine: "webgl2-fallback",
  fallbackReason: "webgpu-silent-fallback",
  phone: true,
  startMs: 9_400,
  longestFrameMs: 5_100,
  frames: 3_600,
  slowFrames: 72,
};

const post = (path: string, body: string, { from = origin, withinBudget = true } = {}) =>
  routeIdentityRequest(
    new Request(origin + path, { method: "POST", body, headers: { origin: from } }),
    {
      BASE_URL: origin,
      PUBLIC_RATE_LIMIT: { limit: async () => ({ success: withinBudget }) },
    } as unknown as IdentityEnv,
    {} as IdentityAuth,
    {} as Parameters<typeof routeIdentityRequest>[3],
  );

afterEach(() => vi.restoreAllMocks());

describe.each([
  { event: "slow_tap", path: SLOW_TAP_PATH, report: slowTap, bytes: SLOW_TAP_BYTES, wrong: { ms: "slow" } },
  { event: "visit", path: VISIT_REPORT_PATH, report: visit, bytes: VISIT_REPORT_BYTES, wrong: { engine: "0x1" } },
])("a $event report", ({ event, path, report, bytes, wrong }) => {
  it("is written to the Worker's log, with nothing its shape does not hold", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    expect((await post(path, JSON.stringify({ ...report, account: "0x1" }))).status).toBe(204);

    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ event, ...report }]);
  });

  it("is refused unlogged when malformed, oversized, foreign or repeated", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    expect((await post(path, "{")).status).toBe(400);
    expect((await post(path, JSON.stringify({ ...report, ...wrong }))).status).toBe(400);
    expect((await post(path, JSON.stringify({ ...report, more: "x".repeat(bytes) }))).status).toBe(400);
    expect((await post(path, JSON.stringify(report), { from: "https://elsewhere.test" })).status).toBe(403);
    expect((await post(path, JSON.stringify(report), { withinBudget: false })).status).toBe(429);

    expect(log).not.toHaveBeenCalled();
  });
});
