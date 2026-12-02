import { afterEach, expect, it, vi } from "vitest";

import { readBrowserWallets } from "./browser-wallets";

const BRAAVOS_ACCOUNT = "0x0777000000000000000000000000000000000000000000000000000000000001";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reads the wallets that answer and gives up on an extension that never answers, after three seconds", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("starknet_argentX", { request: () => new Promise(() => {}) });
  vi.stubGlobal("starknet_braavos", { request: async () => [BRAAVOS_ACCOUNT] });
  const read = readBrowserWallets();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await read).toEqual([{ extension: "braavos", address: BRAAVOS_ACCOUNT }]);
});
