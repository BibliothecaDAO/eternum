import { expect, it, vi } from "vitest";
import { joinDevice, removeDevice } from "./device-change";

const signature = ["0x5", "0x6"] as const;
const join = { chainId: "0x1", realmsId: "0x4dcc", deviceKey: "0xdead", signature };
const removal = { chainId: "0x1", account: "0x123", deviceKey: "0xdead", signature };
const reverted = (reason: string) => new Error("shard_invoke_reverted", { cause: reason });
const joinRefusedWith = (error: Error) => joinDevice({ joinDevice: vi.fn().mockRejectedValue(error) }, join);
const accountWith = (revokeDevice: ReturnType<typeof vi.fn>, deployed = true) => ({
  isDeployed: vi.fn(async () => deployed),
  revokeDevice,
});
const removalRefusedWith = (error: Error) => removeDevice(accountWith(vi.fn().mockRejectedValue(error)), removal);

it("sends the guardian's approval to Games under the player's Realms id", async () => {
  const operator = { joinDevice: vi.fn().mockResolvedValue({}) };
  expect(await joinDevice(operator, join)).toEqual({ deviceKey: "0xdead" });
  expect(operator.joinDevice).toHaveBeenCalledExactlyOnceWith("0x4dcc", "0xdead", ["0x5", "0x6"]);
});

it("sends the guardian's removal to the player's account", async () => {
  const operator = accountWith(vi.fn().mockResolvedValue({}));
  expect(await removeDevice(operator, removal)).toEqual({ deviceKey: "0xdead" });
  expect(operator.revokeDevice).toHaveBeenCalledExactlyOnceWith("0x123", "0xdead", ["0x5", "0x6"]);
});

it("names a full account, and leaves any other failure to be tried again", async () => {
  await expect(joinRefusedWith(reverted("Error message: device limit"))).rejects.toMatchObject({
    status: 409,
    code: "device_limit",
  });
  for (const refusedWith of [joinRefusedWith, removalRefusedWith])
    await expect(refusedWith(new Error("shard_receipt_unavailable"))).rejects.toThrow("shard_receipt_unavailable");
});

it("names a moved counter, for a join as for a removal", async () => {
  for (const refusedWith of [joinRefusedWith, removalRefusedWith])
    await expect(refusedWith(reverted("Error message: invalid guardian signature"))).rejects.toMatchObject({
      status: 409,
      code: "device_counter_moved",
    });
});

it("answers a device the account does not hold as removed, and sends nothing to an account never made", async () => {
  expect(await removalRefusedWith(reverted("Error message: unknown device"))).toEqual({ deviceKey: "0xdead" });
  const neverMade = accountWith(vi.fn(), false);
  expect(await removeDevice(neverMade, removal)).toEqual({ deviceKey: "0xdead" });
  expect(neverMade.isDeployed).toHaveBeenCalledExactlyOnceWith("0x123");
  expect(neverMade.revokeDevice).not.toHaveBeenCalled();
});
