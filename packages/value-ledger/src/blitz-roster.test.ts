import { expect, it } from "vitest";
import { recordedRoster, recordedRosterSize } from "./blitz-roster";

it("reads a game's recorded roster from the Games contract's storage, and none for a game without one", async () => {
  const storage: Record<string, string> = {
    "0x6500fdde3287c6d3e13385d1ebc9ec501fa5f80d4d4ded55059ce06bebae144": "0x2",
    "0x7590416af00a7172a2d60a7ddf50570a13dee7d0f3239524284e45ca3165d3b": "0x11",
    "0x846a6929cc7b0f4830f8c2553d6a5e32e8851f8eadf317ca86879e01a063fa": "0x22",
  };
  const provider = {
    getStorageAt: async (contract: unknown, key: unknown) =>
      (contract === "0xabc" && storage[`0x${BigInt(key as bigint).toString(16)}`]) || "0x0",
  };
  expect(await recordedRoster(provider, "0xabc", 9)).toEqual([0x11n, 0x22n]);
  expect(await recordedRosterSize(provider, "0xabc", 9)).toBe(2);
  expect(await recordedRoster(provider, "0xabc", 8)).toEqual([]);
});
