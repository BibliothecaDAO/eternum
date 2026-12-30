import { CallData, type Account, type BlockIdentifier, type RpcProvider } from "starknet";
import { isClassDeclared, waitForSuccess } from "../../shared/declare";
import { releaseRegistration } from "./artifacts";
import type { NativeWorld } from "./types";

export async function registerNativeRelease(
  local: NativeWorld,
  account: Account,
  submitted: (hash: string) => void,
): Promise<void> {
  if (
    BigInt(local.release.migrationClassHash) !== 0n &&
    !(await isClassDeclared(account, local.release.migrationClassHash))
  )
    throw new Error("NATIVE_MIGRATION_NOT_DECLARED: declare the migration class before registering the release");
  const codec = new CallData(local.games.sierra.abi);
  const previous = await latestReleaseOfFamily(local, account, "latest");
  const result = await account.execute(
    {
      contractAddress: local.games.address,
      entrypoint: "register_release",
      calldata: codec.compile("register_release", releaseRegistration(local.release, local.schema, previous)),
    },
    { tip: 0 },
  );
  submitted(result.transaction_hash);
  await waitForSuccess(account, result.transaction_hash);
}

export async function latestReleaseOfFamily(
  local: NativeWorld,
  provider: Pick<RpcProvider, "callContract">,
  block: BlockIdentifier,
): Promise<number> {
  const entrypoint = "latest_release_of";
  const raw = await provider.callContract(
    { contractAddress: local.games.address, entrypoint, calldata: [String(local.release.family)] },
    block,
  );
  return Number(new CallData(local.games.sierra.abi).parse(entrypoint, raw));
}
