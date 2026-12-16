import { join } from "node:path";
import { nodeProvider } from "../../../config/deployer/clean/shared/node-provider";
import { waitForSuccess } from "../../../config/deployer/clean/shared/declare";
import { createMadaraAccount } from "../../../config/deployer/clean/shared/madara-account";
import type { NativeWorldManifest } from "../../../config/deployer/clean/world/native/types";
import { assertProviderChain } from "../../../packages/chain/chain-guard.js";
import { readShardManifest } from "../../../packages/chain/shard-manifest.js";
import { replaceKey, type GamesKeys, type KeyRole } from "./key-replacement";

async function main(): Promise<void> {
  const [directory, role, publishedGuardian, leaked] = process.argv.slice(2);
  const { RPC_URL, DEPLOYER_ACCOUNT_ADDRESS, DEPLOYER_PRIVATE_KEY } = process.env;
  if (
    !directory ||
    !isKeyRole(role) ||
    !publishedGuardian ||
    !RPC_URL ||
    !DEPLOYER_ACCOUNT_ADDRESS ||
    !DEPLOYER_PRIVATE_KEY
  )
    throw new Error(
      "Usage: bun replace-key.ts RUN_DIRECTORY guardian|randomness PUBLISHED_GUARDIAN [LEAKED_PUBLIC_KEY]",
    );
  const manifest = readShardManifest<NativeWorldManifest>(join(directory, "native-world.json"));
  const provider = nodeProvider(RPC_URL);
  await assertProviderChain(provider, manifest, "RPC_URL");
  const owner = createMadaraAccount(provider, DEPLOYER_ACCOUNT_ADDRESS, DEPLOYER_PRIVATE_KEY);
  await replaceKey(role, leaked, {
    directory,
    games: gamesKeys(manifest.world.address, owner),
    publishedGuardian,
    report: (event) => console.log(JSON.stringify(event)),
  });
}

const isKeyRole = (role: string | undefined): role is KeyRole => role === "guardian" || role === "randomness";

function gamesKeys(contractAddress: string, owner: ReturnType<typeof createMadaraAccount>): GamesKeys {
  const read = (entrypoint: string) => owner.callContract({ contractAddress, entrypoint, calldata: [] }, "latest");
  return {
    guardian: async () => (await read("authentication"))[2]!,
    randomness: async () => {
      const [x, y] = await read("vrf_public_key");
      return { x: x!, y: y! };
    },
    replace: async (entrypoint, calldata) => {
      const { transaction_hash } = await owner.execute({ contractAddress, entrypoint, calldata }, { tip: 0 });
      await waitForSuccess(owner, transaction_hash);
      return transaction_hash;
    },
  };
}

await main();
