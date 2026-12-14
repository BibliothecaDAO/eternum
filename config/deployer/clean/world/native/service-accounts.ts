import type { Account } from "starknet";
import { botRealmsId, realmsAccountAddress, type DeviceChange } from "../../../../../packages/identity/src/account";
import { waitForSuccess } from "../../shared/declare";
import type { NativeWorld, ServiceAccount } from "./types";

export type ApproveServiceDevice = (label: string, change: DeviceChange) => Promise<string[]>;

export const serviceAccountAddress = (label: string, originClass: string, games: string): string =>
  realmsAccountAddress(botRealmsId(label), originClass, games);

export async function joinServiceAccount(
  local: Pick<NativeWorld, "authentication" | "games">,
  owner: Account,
  { role, label, deviceKey }: ServiceAccount,
  approve: ApproveServiceDevice,
  submitted: (hash: string) => void,
): Promise<void> {
  const contractAddress = local.games.address;
  const realmsId = botRealmsId(label);
  const account = serviceAccountAddress(label, local.authentication.account_class, contractAddress);
  const chainId = await owner.getChainId();
  const signature = await approve(label, { chainId, account, action: "ADD", deviceKey, counter: 1 });
  const result = await owner.execute(
    [
      { contractAddress, entrypoint: "join", calldata: [realmsId, deviceKey, ...signature] },
      { contractAddress, entrypoint: role, calldata: [account] },
    ],
    { tip: 0 },
  );
  submitted(result.transaction_hash);
  await waitForSuccess(owner, result.transaction_hash);
}
