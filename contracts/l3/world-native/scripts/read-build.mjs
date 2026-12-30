import { readFile } from "node:fs/promises";
import { feltLengths } from "./felt-length.mjs";

export const FRONTIER_BUILD = "target/dev";
export const BLITZ_BUILD = "target/blitz/dev";

export async function readContractAbi(root, target, contract) {
  return JSON.parse(await readFile(new URL(`${target}/world_native_${contract}.contract_class.json`, root), "utf8"))
    .abi;
}

export async function readLogicBuild(root, target, logicClasses) {
  const artifacts = Object.fromEntries(
    await Promise.all(
      logicClasses.map(async ({ name, contract }) => [name, await readContractAbi(root, target, contract)]),
    ),
  );
  const types = new Map();
  for (const item of Object.values(artifacts).flat()) addType(types, item, target);
  return { artifacts, types, feltLength: feltLengths(types) };
}

export function addType(types, item, source) {
  if (item.type !== "struct" && item.type !== "enum") return;
  if (types.has(item.name) && JSON.stringify(types.get(item.name)) !== JSON.stringify(item))
    throw new Error(`Conflicting ABI type ${item.name} in ${source}`);
  types.set(item.name, item);
}
