import { readFileSync, writeFileSync } from "node:fs";
import { hash } from "starknet";
import { NATIVE_RELEASES } from "../../../../deploy/release/native-release";
import { nativeBalanceIdentity } from "../schema/balance.gen";

const artifact = new URL("../target/dev/world_native_Games.contract_class.json", import.meta.url);
const schemaFile = new URL("../schema/schema.json", import.meta.url);
const pin = new URL("../shard-pins.json", import.meta.url);

interface ShardPins {
  gamesClassHash: string;
  schema: string;
  balanceSince: number;
  balance: string;
}

const SHARD_PARTS = ["gamesClassHash", "schema"] as const;
const BALANCE_PARTS = ["balanceSince", "balance"] as const;

const built: ShardPins = {
  gamesClassHash: hash.computeSierraContractClassHash(JSON.parse(readFileSync(artifact, "utf8"))),
  schema: (JSON.parse(readFileSync(schemaFile, "utf8")) as { identity: string }).identity,
  balanceSince: NATIVE_RELEASES.frontier.since,
  balance: nativeBalanceIdentity,
};
const pinned = JSON.parse(readFileSync(pin, "utf8")) as ShardPins;
console.log(JSON.stringify({ built, pinned }));

const differences = (parts: readonly (keyof ShardPins)[]) =>
  parts
    .filter((part) => built[part] !== pinned[part])
    .map((part) => `${part}: built ${built[part]}, pinned ${pinned[part]}`);

if (process.argv.includes("--write")) writeFileSync(pin, `${JSON.stringify(built, null, 2)}\n`);
else {
  const shard = differences(SHARD_PARTS);
  const balance = differences(BALANCE_PARTS);
  const refusals = [
    ...(shard.length > 0
      ? [
          `${shard.join("; ")}. A running shard keeps its Games class and its schema, so no release changes them; only a new shard repins them.`,
        ]
      : []),
    ...(balance.length > 0
      ? [
          `${balance.join("; ")}. Releases since ${pinned.balanceSince} run the pinned balance numbers. Keep them, or set NATIVE_RELEASES.frontier.since to this release (games pinned below it leave the client) and repin.`,
        ]
      : []),
  ];
  if (refusals.length > 0)
    throw new Error(`${refusals.join(" ")} Repin: bun contracts/l3/world-native/scripts/pin-shard.ts --write.`);
}
