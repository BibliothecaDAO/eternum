import type { Account } from "starknet";
import { botRealmsId, playerAccountOn, type DeviceChange } from "../../../../../packages/identity/src/account";
import { waitForSuccess } from "../../shared/declare";
import type { NativeWorld, ServiceAccount } from "./types";

export type ApproveServiceDevice = (label: string, change: DeviceChange) => Promise<string[]>;

export async function joinServiceAccount(
  local: Pick<NativeWorld, "authentication" | "games">,
  owner: Account,
  { role, label, deviceKey }: ServiceAccount,
  approve: ApproveServiceDevice,
  submitted: (hash: string) => void,
): Promise<void> {
  const contractAddress = local.games.address;
  const realmsId = botRealmsId(label);
  const chainId = await owner.getChainId();
  const { account_class: accountClassHash, guardian_public_key: guardianPublicKey } = local.authentication;
  const chain = { chainId, accountClassHash, guardianPublicKey, contracts: { games: contractAddress } };
  const account = playerAccountOn(chain, realmsId);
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
