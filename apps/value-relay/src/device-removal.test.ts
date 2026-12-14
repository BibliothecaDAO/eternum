import { beforeEach, expect, it, vi } from "vitest";
import { removeDevice } from "./device-removal";

const revokeDevice = vi.fn();
const operator = { revokeDevice };
const removal = { chainId: "0x1", account: "0x123", deviceKey: "0xdead", signature: ["0x5", "0x6"] as const };
const reverted = (reason: string) => new Error("shard_invoke_reverted", { cause: reason });
beforeEach(() => revokeDevice.mockReset());

it("sends the guardian's removal to the player's account", async () => {
  expect(await removeDevice(operator, removal)).toEqual({ deviceKey: "0xdead" });
  expect(revokeDevice).toHaveBeenCalledExactlyOnceWith("0x123", "0xdead", ["0x5", "0x6"]);
});

it("answers a device already off the account as removed, and any other refusal as a failure", async () => {
  revokeDevice.mockRejectedValueOnce(reverted("Error message: unknown device"));
  expect(await removeDevice(operator, removal)).toEqual({ deviceKey: "0xdead" });
  revokeDevice.mockRejectedValueOnce(reverted("Error message: invalid guardian signature"));
  await expect(removeDevice(operator, removal)).rejects.toThrow("shard_invoke_reverted");
});
