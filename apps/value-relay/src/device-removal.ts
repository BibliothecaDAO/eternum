import { Schema } from "effect";
import { isContractRevert } from "@realms-world/value-ledger";
import { ShardOperator, type ShardTarget } from "@realms-world/value-ledger/shard";

const Felt = Schema.String.pipe(Schema.check(Schema.isPattern(/^0x[0-9a-f]{1,64}$/i)));

export const DeviceRemoval = Schema.Struct({
  chainId: Felt,
  account: Felt,
  deviceKey: Felt,
  signature: Schema.Tuple([Felt, Felt]),
});
export type DeviceRemoval = typeof DeviceRemoval.Type;

export async function removeDevice(target: ShardTarget, { account, deviceKey, signature }: DeviceRemoval) {
  try {
    await new ShardOperator(target).revokeDevice(account, deviceKey, signature);
  } catch (error) {
    if (!isContractRevert(error, "unknown device")) throw error;
  }
  return { deviceKey };
}
