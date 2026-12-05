import { readFileSync, writeFileSync } from "node:fs";
import { hash } from "starknet";

const artifact = new URL("../target/dev/world_native_Games.contract_class.json", import.meta.url);
const schemaFile = new URL("../schema/schema.json", import.meta.url);
const pin = new URL("../shard-pins.json", import.meta.url);

interface ShardPins {
  gamesClassHash: string;
  schema: string;
}

const built: ShardPins = {
  gamesClassHash: hash.computeSierraContractClassHash(JSON.parse(readFileSync(artifact, "utf8"))),
  schema: (JSON.parse(readFileSync(schemaFile, "utf8")) as { identity: string }).identity,
};
const pinned = JSON.parse(readFileSync(pin, "utf8")) as ShardPins;
console.log(JSON.stringify({ built, pinned }));
if (process.argv.includes("--write")) writeFileSync(pin, `${JSON.stringify(built, null, 2)}\n`);
else {
  const differing = (Object.keys(built) as (keyof ShardPins)[]).filter((part) => built[part] !== pinned[part]);
  if (differing.length > 0)
    throw new Error(
      `${differing.map((part) => `${part}: built ${built[part]}, pinned ${pinned[part]}`).join("; ")}. A running shard keeps its Games class and its schema, so no release changes them; only a new shard repins them (bun contracts/l3/world-native/scripts/pin-shard.ts --write).`,
    );
}
