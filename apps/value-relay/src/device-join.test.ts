import { expect, it, vi } from "vitest";
import { joinDevice } from "./device-join";

const join = { chainId: "0x1", realmsId: "0x4dcc", deviceKey: "0xdead", signature: ["0x5", "0x6"] as const };
const reverted = (reason: string) => new Error("shard_invoke_reverted", { cause: reason });

it("sends the guardian's approval to Games under the player's Realms id", async () => {
  const operator = { joinDevice: vi.fn() };
  expect(await joinDevice(operator, join)).toEqual({ deviceKey: "0xdead" });
  expect(operator.joinDevice).toHaveBeenCalledExactlyOnceWith("0x4dcc", "0xdead", ["0x5", "0x6"]);
});

it("names a full account and a moved counter, and leaves any other failure to be tried again", async () => {
  const refusedWith = (error: Error) => joinDevice({ joinDevice: vi.fn().mockRejectedValue(error) }, join);
  await expect(refusedWith(reverted("Error message: device limit"))).rejects.toMatchObject({
    status: 409,
    code: "device_limit",
  });
  await expect(refusedWith(reverted("Error message: invalid guardian signature"))).rejects.toMatchObject({
    status: 409,
    code: "device_counter_moved",
  });
  await expect(refusedWith(new Error("shard_receipt_unavailable"))).rejects.toThrow("shard_receipt_unavailable");
});
