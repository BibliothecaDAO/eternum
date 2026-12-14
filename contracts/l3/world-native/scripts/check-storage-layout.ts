import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  commitsOfTheChainLine,
  requireFullHistory,
} from "../../../../config/deployer/clean/world/native/release-history";
import { layoutRefusals, storageLayout, type StorageLayout } from "./storage-layout";

const root = new URL("../../../../", import.meta.url);
const UPGRADED_IN_PLACE = {
  Games: [
    "contracts/l3/world-native/src",
    "contracts/l3/world-native/storage/src",
    "contracts/l3/player-account/src/games.cairo",
  ],
  "A player's account": ["contracts/l3/player-account/src/realms_account.cairo"],
};
const SOURCES = Object.values(UPGRADED_IN_PLACE).flat();
type Layouts = Record<keyof typeof UPGRADED_IN_PLACE, StorageLayout>;

function layoutsIn(checkout: string): Layouts {
  return Object.fromEntries(
    Object.entries(UPGRADED_IN_PLACE).map(([contract, sources]) => [contract, layoutOf(checkout, sources)]),
  ) as Layouts;
}

function layoutOf(checkout: string, sources: string[]): StorageLayout {
  const files = sources.flatMap((source) => (source.endsWith(".cairo") ? [source] : cairoFilesIn(checkout, source)));
  return storageLayout(Object.fromEntries(files.map((file) => [file, readFileSync(join(checkout, file), "utf8")])));
}

function cairoFilesIn(checkout: string, folder: string): string[] {
  return readdirSync(join(checkout, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".cairo"))
    .map((file) => join(folder, file));
}

function layoutsAt(commit: string): Layouts {
  const checkout = mkdtempSync(join(tmpdir(), "storage-layout-"));
  try {
    const archive = execFileSync("git", ["archive", commit, ...SOURCES], {
      cwd: root,
      maxBuffer: 1 << 28,
    });
    execFileSync("tar", ["-x", "-C", checkout], { input: archive });
    return layoutsIn(checkout);
  } finally {
    rmSync(checkout, { recursive: true });
  }
}

requireFullHistory();
const current = layoutsIn(fileURLToPath(root));
const contracts = Object.keys(UPGRADED_IN_PLACE) as (keyof Layouts)[];
const commits = commitsOfTheChainLine(SOURCES);
for (const commit of commits) {
  const served = layoutsAt(commit);
  const refusals = contracts.flatMap((contract) =>
    layoutRefusals(served[contract], current[contract]).map((refusal) => `${contract}: ${refusal}`),
  );
  if (refusals.length > 0)
    throw new Error(
      `A chain may hold storage written by commit ${commit}, and this code no longer reads it:\n${refusals.map((line) => `- ${line}`).join("\n")}\nAdd a new field beside the old one instead, or fold the commits that have not landed into one.`,
    );
}
console.log(
  JSON.stringify({
    storageVariables: Object.fromEntries(
      contracts.map((contract) => [contract, Object.keys(current[contract]).length]),
    ),
    compared: commits.length,
  }),
);
