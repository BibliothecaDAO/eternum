import { expect, it, vi } from "vitest";
import { shortString } from "starknet";
import { routeIdentityRequest } from "./routes";
import { handleAccountsHealth } from "./health";
import type { IdentityEnv } from "./env";
import type { IdentityAuth } from "./auth";

it("checks account storage and chat SQL without a session, exposing no rows and failing loudly", async () => {
  const all = vi.fn(async () => ({ results: [{ id: "private" }] }));
  const health = vi.fn(async () => ({ success: true }));
  const env = {
    DB: { prepare: () => ({ all, first: async () => "0x1" }) },
    CHAT_ROOM: { idFromName: vi.fn((name) => name), get: () => ({ health }) },
  } as unknown as IdentityEnv;
  const read = (path: string) =>
    routeIdentityRequest(
      new Request("https://play.test" + path),
      env,
      {} as IdentityAuth,
      {} as Parameters<typeof routeIdentityRequest>[3],
    );
  for (const path of ["/api/health/accounts", "/api/chat/health"]) {
    const response = await read(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ success: true });
  }
  expect(env.CHAT_ROOM.idFromName).toHaveBeenCalledWith("world:global");
  all.mockRejectedValue(new Error("storage failed"));
  health.mockRejectedValue(new Error("object unavailable"));
  for (const path of ["/api/health/accounts", "/api/chat/health"]) {
    const response = await read(path);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ success: false });
  }
});

it("is down on a permanent chain while the relay takes no device, and never asks the relay on Season 1's chain", async () => {
  const takesDevices = vi.fn(async () => true);
  const statusOn = async (chainId: string | null) => {
    const db = { prepare: () => ({ all: async () => ({ results: [] }), first: async () => chainId }) };
    const env = { DB: db, VALUE_RELAY: { takesDevices } } as unknown as Parameters<typeof handleAccountsHealth>[0];
    return (await handleAccountsHealth(env)).status;
  };
  const permanent = shortString.encodeShortString("REALMS_DEV");
  expect(await statusOn(permanent)).toBe(200);
  takesDevices.mockResolvedValueOnce(false);
  expect(await statusOn(permanent)).toBe(503);
  takesDevices.mockRejectedValueOnce(new Error("relay unreachable"));
  expect(await statusOn(permanent)).toBe(503);
  expect(takesDevices.mock.calls).toEqual([[permanent], [permanent], [permanent]]);
  expect(await statusOn("0x1")).toBe(200);
  expect(await statusOn(null)).toBe(200);
  expect(takesDevices).toHaveBeenCalledTimes(3);
});
