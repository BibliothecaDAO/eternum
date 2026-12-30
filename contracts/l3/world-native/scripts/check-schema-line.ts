import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { NativeSchema } from "../codec/schema";
import { schemaGrowthRefusals } from "../codec/schema-growth";
import grownFrom from "../schema/grown-from.json";
import schemaJson from "../schema/schema.json";
import { GROWN_FROM, schemasRunOnEveryChain } from "./stored-layouts";

const SCHEMA = "contracts/l3/world-native/schema/schema.json";
const root = new URL("../../../../", import.meta.url);
const git = (...args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).trim();

function schemaOfIdentity(identity: string): NativeSchema {
  const commits = git("log", "--reverse", "--format=%H", `-S${identity}`, "--", SCHEMA).split("\n");
  const schema = commits[0] && (JSON.parse(git("show", `${commits[0]}:${SCHEMA}`)) as NativeSchema);
  if (!schema || schema.identity !== identity)
    throw new Error(`No commit in this history holds schema ${identity} (a shallow checkout: git fetch --unshallow)`);
  return schema;
}

const current = schemaJson as unknown as NativeSchema;
const schemasRun = schemasRunOnEveryChain(fileURLToPath(new URL("contracts/l3/stored-layouts", root)));
for (const identity of schemasRun) {
  const refusals = schemaGrowthRefusals(schemaOfIdentity(identity), current);
  if (refusals.length > 0)
    throw new Error(
      `The schema no longer reads a chain on ${identity}:\n${refusals.map((line) => `- ${line}`).join("\n")}`,
    );
}
if (JSON.stringify(grownFrom) !== JSON.stringify(schemasRun))
  throw new Error(
    `${GROWN_FROM} is not the list of schemas the chain records in contracts/l3/stored-layouts name (${schemasRun.join(", ")}): write a chain's record with bun contracts/l3/world-native/scripts/stored-layouts.ts --write CHAIN, which rewrites it`,
  );
console.log(JSON.stringify({ schema: current.identity, grownFrom: schemasRun }));
