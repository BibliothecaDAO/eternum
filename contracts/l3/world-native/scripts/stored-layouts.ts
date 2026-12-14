import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isPermanentChain } from "../../../../packages/identity/src/account";
import { layoutRefusals, storageLayout, type StorageLayout } from "./storage-layout";

const COMMAND = "bun contracts/l3/world-native/scripts/stored-layouts.ts";
const UPGRADED_IN_PLACE = {
  Games: [
    "contracts/l3/world-native/src",
    "contracts/l3/world-native/storage/src",
    "contracts/l3/player-account/src/games.cairo",
  ],
  "A player's account": ["contracts/l3/player-account/src/realms_account.cairo"],
};
const CONTRACTS = Object.keys(UPGRADED_IN_PLACE) as (keyof typeof UPGRADED_IN_PLACE)[];

export type Layouts = Record<keyof typeof UPGRADED_IN_PLACE, StorageLayout>;

export interface StoredLayouts {
  shipped: Layouts;
  directory: string;
}

export function checkEveryChain({ shipped, directory }: StoredLayouts): string[] {
  const chains = readdirSync(directory).map((file) => file.replace(/\.json$/, ""));
  for (const chain of chains) requireReadable(chain, readRecord(directory, chain)!, shipped);
  return chains;
}

export function writeLayout(chain: string, { shipped, directory }: StoredLayouts): void {
  requirePermanent(chain);
  const recorded = readRecord(directory, chain);
  if (recorded) requireReadable(chain, recorded, shipped);
  mkdirSync(directory, { recursive: true });
  writeFileSync(recordOf(directory, chain), `${JSON.stringify(sorted(shipped), null, 2)}\n`);
}

export function requireRecorded(chain: string, { shipped, directory }: StoredLayouts): void {
  if (!isPermanent(chain)) return;
  const recorded = readRecord(directory, chain);
  if (recorded) requireReadable(chain, recorded, shipped);
  if (!recorded || JSON.stringify(sorted(recorded)) !== JSON.stringify(sorted(shipped)))
    throw new Error(
      `The storage recorded for ${chain} is not the storage this commit ships: run ${COMMAND} --write ${chain} and commit the file before this deploy`,
    );
}

export function layoutsIn(checkout: string): Layouts {
  return Object.fromEntries(
    CONTRACTS.map((contract) => [contract, layoutOf(checkout, UPGRADED_IN_PLACE[contract])]),
  ) as Layouts;
}

function requireReadable(chain: string, recorded: Layouts, shipped: Layouts): void {
  const refusals = CONTRACTS.flatMap((contract) =>
    layoutRefusals(recorded[contract], shipped[contract]).map((refusal) => `- ${contract}: ${refusal}`),
  );
  if (refusals.length > 0)
    throw new Error(
      `${chain} holds storage this code no longer reads:\n${refusals.join("\n")}\nAdd a new field beside the old one instead.`,
    );
}

function requirePermanent(chain: string): void {
  if (!isPermanent(chain)) throw new Error(`${chain} is not a permanent chain: only those are upgraded in place`);
}

const isPermanent = (chain: string) => isPermanentChain(`0x${Buffer.from(chain, "ascii").toString("hex")}`);
const recordOf = (directory: string, chain: string) => join(directory, `${chain}.json`);

function readRecord(directory: string, chain: string): Layouts | undefined {
  const path = recordOf(directory, chain);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Layouts) : undefined;
}

const sorted = (layouts: Layouts) =>
  Object.fromEntries(
    CONTRACTS.map((contract) => [
      contract,
      Object.fromEntries(Object.entries(layouts[contract]).sort(([a], [b]) => (a < b ? -1 : 1))),
    ]),
  );

function layoutOf(checkout: string, sources: string[]): StorageLayout {
  const files = sources.flatMap((source) => (source.endsWith(".cairo") ? [source] : cairoFilesIn(checkout, source)));
  return storageLayout(Object.fromEntries(files.map((file) => [file, readFileSync(join(checkout, file), "utf8")])));
}

function cairoFilesIn(checkout: string, folder: string): string[] {
  return readdirSync(join(checkout, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".cairo"))
    .sort()
    .map((file) => join(folder, file));
}

function main([mode, chain, ...extra]: string[]): void {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const layouts = { shipped: layoutsIn(root), directory: join(root, "contracts/l3/stored-layouts") };
  if (mode === undefined) console.log(JSON.stringify({ readable: checkEveryChain(layouts) }));
  else if (mode === "--write" && chain && !extra.length) writeLayout(chain, layouts);
  else if (mode === "--recorded" && chain && !extra.length) requireRecorded(chain, layouts);
  else throw new Error(`Usage: ${COMMAND} [--write CHAIN | --recorded CHAIN]`);
}

if (import.meta.main) main(process.argv.slice(2));
