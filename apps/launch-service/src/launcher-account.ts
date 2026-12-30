import { botRealmsId } from "@realms-world/identity/account";
import { approveBotDevice, joinRealmsAccount, deviceKeyOf } from "@bibliothecadao/eternum/realms-account";
import { LAUNCHER_LABEL, rpcAt, serviceResponseFailure, type ShardDirectory } from "@realms-world/value-ledger";
import { readLaunchShard } from "./executor";
import type { LaunchEnv } from "./env";

export async function joinLauncherAccount(
  env: Pick<LaunchEnv, "IDENTITY_HTTP" | "BASE_URL" | "OPERATOR_TOKEN" | "LAUNCH_DEPLOYER_PRIVATE_KEY">,
  directory: ShardDirectory,
  chainId: string,
): Promise<string> {
  const { shard } = await readLaunchShard(directory, chainId);
  const account = await joinRealmsAccount({
    provider: rpcAt(shard.rpcUrl) as unknown as Parameters<typeof joinRealmsAccount>[0]["provider"],
    shard,
    realmsId: botRealmsId(LAUNCHER_LABEL),
    device: deviceKeyOf(env.LAUNCH_DEPLOYER_PRIVATE_KEY),
    approve: approveBotDevice(
      {
        url: new URL("/api", env.BASE_URL).href,
        operatorToken: env.OPERATOR_TOKEN,
        send: (url, init) => env.IDENTITY_HTTP.fetch(url, init),
        refused: (response) => serviceResponseFailure("launcher_approval_refused", response),
      },
      LAUNCHER_LABEL,
      shard.contracts.games,
    ),
  });
  return account.address;
}
