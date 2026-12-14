import { Schema } from "effect";
import { isContractRevert } from "@realms-world/value-ledger";
import type { ShardOperator } from "@realms-world/value-ledger/shard";

const Felt = Schema.String.pipe(Schema.check(Schema.isPattern(/^0x[0-9a-f]{1,64}$/i)));

export const DeviceRemoval = Schema.Struct({
  chainId: Felt,
  account: Felt,
  deviceKey: Felt,
  signature: Schema.Tuple([Felt, Felt]),
});
export type DeviceRemoval = typeof DeviceRemoval.Type;

export async function removeDevice(
  operator: Pick<ShardOperator, "revokeDevice">,
  { account, deviceKey, signature }: DeviceRemoval,
) {
  try {
    await operator.revokeDevice(account, deviceKey, signature);
  } catch (error) {
    if (!isContractRevert(error, "unknown device")) throw error;
  }
  return { deviceKey };
}
