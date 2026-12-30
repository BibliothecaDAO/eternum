import { expect, it } from "vitest";
import { recordedRosterSize } from "./blitz-roster";

it("reads how many players a game's recorded roster holds from the Games contract's storage, and none for a game without one", async () => {
  const storage: Record<string, string> = {
    "0x6500fdde3287c6d3e13385d1ebc9ec501fa5f80d4d4ded55059ce06bebae144": "0x2",
  };
  const provider = {
    getStorageAt: async (contract: unknown, key: unknown) =>
      (contract === "0xabc" && storage[`0x${BigInt(key as bigint).toString(16)}`]) || "0x0",
  };
  expect(await recordedRosterSize(provider, "0xabc", 9)).toBe(2);
  expect(await recordedRosterSize(provider, "0xabc", 8)).toBe(0);
});
