import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isPermanentChain } from "../../../../packages/identity/src/account";
import { REGISTERED, SCHEMAS_RUN } from "../../../../deploy/release/native-release";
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

type ChainRecord = Layouts & { [REGISTERED]?: number; [SCHEMAS_RUN]?: string[] };

export interface StoredLayouts {
  shipped: Layouts;
  directory: string;
}

export function checkEveryChain(layouts: StoredLayouts): string[] {
  const chains = readdirSync(layouts.directory).map((file) => file.replace(/\.json$/, ""));
  for (const chain of chains) requireRecorded(chain, layouts);
  return chains;
}

export function writeLayout(chain: string, { shipped, directory }: StoredLayouts): void {
  requirePermanent(chain);
  const recorded = readRecord(directory, chain);
  if (recorded) requireReadable(chain, recorded, shipped);
  writeRecord(directory, chain, { ...sorted(shipped), ...deploysIn(recorded) });
}

export function writeRegistered(
  chain: string,
  release: number,
  { directory, schema }: Pick<StoredLayouts, "directory"> & { schema: string },
): void {
  requirePermanent(chain);
  if (!Number.isSafeInteger(release) || release < 1) throw new Error(`${release} is not a release id`);
  const recorded = readRecord(directory, chain);
  if (!recorded) throw new Error(`${chain} records no storage yet: run ${COMMAND} --write ${chain} first`);
  const schemas = recorded[SCHEMAS_RUN] ?? [];
  writeRecord(directory, chain, {
    ...recorded,
    [REGISTERED]: release,
    [SCHEMAS_RUN]: schemas.includes(schema) ? schemas : [...schemas, schema],
  });
}

export function schemasRunOnEveryChain(directory: string): string[] {
  const records = readdirSync(directory)
    .sort()
    .flatMap((file) => readRecord(directory, file.replace(/\.json$/, ""))?.[SCHEMAS_RUN] ?? []);
  return [...new Set(records)];
}

function deploysIn(record: ChainRecord | undefined): Pick<ChainRecord, typeof REGISTERED | typeof SCHEMAS_RUN> {
  return {
    ...(record?.[REGISTERED] === undefined ? {} : { [REGISTERED]: record[REGISTERED] }),
    ...(record?.[SCHEMAS_RUN] === undefined ? {} : { [SCHEMAS_RUN]: record[SCHEMAS_RUN] }),
  };
}

function writeRecord(directory: string, chain: string, record: object): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(recordOf(directory, chain), `${JSON.stringify(record, null, 2)}\n`);
}

export function requireRecorded(chain: string, { shipped, directory }: StoredLayouts): void {
  if (!isPermanent(chain)) return;
  const recorded = readRecord(directory, chain);
  if (recorded) requireReadable(chain, recorded, shipped);
  if (!recorded || JSON.stringify(sorted(recorded)) !== JSON.stringify(sorted(shipped)))
    throw new Error(
      `The storage recorded for ${chain} is not the storage this commit ships: run ${COMMAND} --write ${chain} and commit the file`,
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

function readRecord(directory: string, chain: string): ChainRecord | undefined {
  const path = recordOf(directory, chain);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as ChainRecord) : undefined;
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

export const GROWN_FROM = "contracts/l3/world-native/schema/grown-from.json";

function main([mode, chain, ...extra]: string[]): void {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const layouts = { shipped: layoutsIn(root), directory: join(root, "contracts/l3/stored-layouts") };
  if (mode === undefined) console.log(JSON.stringify({ recorded: checkEveryChain(layouts) }));
  else if (mode === "--write" && chain && !extra.length) writeLayout(chain, layouts);
  else if (mode === "--recorded" && chain && !extra.length) requireRecorded(chain, layouts);
  else if (mode === "--registered" && chain && extra.length === 1)
    writeRegistered(chain, Number(extra[0]), { ...layouts, schema: schemaOf(root) });
  else throw new Error(`Usage: ${COMMAND} [--write CHAIN | --recorded CHAIN | --registered CHAIN RELEASE]`);
  if (mode === "--write" || mode === "--registered")
    writeFileSync(join(root, GROWN_FROM), `${JSON.stringify(schemasRunOnEveryChain(layouts.directory), null, 2)}\n`);
}

const schemaOf = (root: string): string =>
  (JSON.parse(readFileSync(join(root, "contracts/l3/world-native/schema/schema.json"), "utf8")) as { identity: string })
    .identity;

if (import.meta.main) main(process.argv.slice(2));
