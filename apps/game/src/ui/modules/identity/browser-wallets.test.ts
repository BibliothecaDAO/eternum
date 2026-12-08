import { afterEach, expect, it, vi } from "vitest";

import { readBrowserWallets } from "./browser-wallets";

const BRAAVOS_ACCOUNT = "0x0777000000000000000000000000000000000000000000000000000000000001";
const BRAMBLE_ACCOUNT = "0x0888000000000000000000000000000000000000000000000000000000000002";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reads the wallets that answer and gives up on an extension that never answers, after three seconds", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("starknet_argentX", { request: () => new Promise(() => {}) });
  vi.stubGlobal("starknet_braavos", { request: async () => [BRAAVOS_ACCOUNT] });
  vi.stubGlobal("starknet_bramble", { request: async () => [BRAMBLE_ACCOUNT] });
  const read = readBrowserWallets();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await read).toEqual([
    { extension: "braavos", address: BRAAVOS_ACCOUNT },
    { extension: "bramble", address: BRAMBLE_ACCOUNT },
  ]);
});
