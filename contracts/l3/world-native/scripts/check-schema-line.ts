import { execFileSync } from "node:child_process";
import type { NativeSchema } from "../codec/schema";
import { schemaGrowthRefusals } from "../codec/schema-growth";
import grownFrom from "../schema/grown-from.json";
import schemaJson from "../schema/schema.json";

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
for (const identity of grownFrom) {
  const refusals = schemaGrowthRefusals(schemaOfIdentity(identity), current);
  if (refusals.length > 0)
    throw new Error(
      `The schema no longer reads a chain on ${identity}:\n${refusals.map((line) => `- ${line}`).join("\n")}`,
    );
}
console.log(JSON.stringify({ schema: current.identity, grownFrom }));
