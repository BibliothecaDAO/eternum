import { Schema } from "effect";
import { isContractRevert } from "@realms-world/value-ledger";
import type { ShardOperator } from "@realms-world/value-ledger/shard";
import { PlayerRequestError } from "./player-request";

const Felt = Schema.String.pipe(Schema.check(Schema.isPattern(/^0x[0-9a-f]{1,64}$/i)));

export const DeviceJoin = Schema.Struct({
  chainId: Felt,
  realmsId: Felt,
  deviceKey: Felt,
  signature: Schema.Tuple([Felt, Felt]),
});
export type DeviceJoin = typeof DeviceJoin.Type;

const REFUSALS = [
  ["device limit", "device_limit"],
  ["invalid guardian signature", "device_counter_moved"],
] as const;

export async function joinDevice(
  operator: Pick<ShardOperator, "joinDevice">,
  { realmsId, deviceKey, signature }: DeviceJoin,
) {
  try {
    await operator.joinDevice(realmsId, deviceKey, signature);
  } catch (error) {
    const refusal = REFUSALS.find(([reason]) => isContractRevert(error, reason));
    throw refusal ? new PlayerRequestError(409, refusal[1]) : error;
  }
  return { deviceKey };
}
