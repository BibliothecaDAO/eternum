import { hash } from "starknet";
import type { NativePlan, NativeWorld, NativeWorldManifest } from "./types";
import type { ShardRecord } from "../../../../../apps/herald/src/shard-manifest";
import { nativeBalanceIdentity } from "../../../../../contracts/l3/world-native/schema/balance.gen";

export function buildNativeManifest(
  local: NativeWorld,
  report: { before: NativePlan; after: NativePlan },
  shard: ShardRecord,
): NativeWorldManifest {
  const games = local.games;
  const abis = new Map(
    [games, ...local.logic]
      .flatMap(({ sierra }) => sierra.abi)
      .filter((entry) => entry.type !== "impl")
      .map((entry) => [entry.name, entry]),
  );
  return {
    world: {
      address: games.address,
      class_hash: games.classHash,
      seed: local.seed,
      name: "Eternum Games",
      entrypoints: games.sierra.abi
        .flatMap((item) => (item.type === "interface" ? item.items : item.type === "function" ? [item] : []))
        .map((item) => item.name),
      abi: games.sierra.abi,
    },
    contracts: [
      {
        address: games.address,
        class_hash: games.classHash,
        selector: hash.getSelectorFromName("games"),
        init_calldata: games.constructorCalldata,
      },
    ],
    abis: [...abis.values()],
    shard,
    native: {
      version: 2,
      deploymentBlock: local.previous?.native.deploymentBlock ?? report.before.blockNumber,
      activeSchema: local.schema.identity,
      schemas: { ...local.previous?.native.schemas, [local.schema.identity]: local.schema },
      gamesClassHash: games.classHash,
      verifierClassHash: local.verifier.classHash,
      migrationClassHash: local.release.migrationClassHash,
      releaseId: local.release.releaseId,
      releases: { ...local.previous?.native.releases, ...report.after.releases },
      releaseBalances: { ...local.previous?.native.releaseBalances, [local.release.releaseId]: nativeBalanceIdentity },
      logic: Object.fromEntries(local.logic.map(({ name, classHash }) => [name, classHash])),
    },
  };
}
