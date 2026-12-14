import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  closingCommitsSince,
  requireFullHistory,
} from "../../../../config/deployer/clean/world/native/release-history";
import { RELEASE_NAMES } from "../../../../deploy/release/native-release";
import { layoutRefusals, storageLayout, type StorageLayout } from "./storage-layout";

const root = new URL("../../../../", import.meta.url);
const WORLD = "contracts/l3/world-native";
const SOURCES = ["src", "storage/src"];

function layoutIn(checkout: string): StorageLayout {
  const files = SOURCES.flatMap((folder) =>
    readdirSync(join(checkout, WORLD, folder), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".cairo"))
      .map((file) => join(folder, file)),
  );
  return storageLayout(
    Object.fromEntries(files.map((file) => [file, readFileSync(join(checkout, WORLD, file), "utf8")])),
  );
}

function layoutAt(commit: string): StorageLayout {
  const checkout = mkdtempSync(join(tmpdir(), "storage-layout-"));
  try {
    const archive = execFileSync("git", ["archive", commit, ...SOURCES.map((folder) => `${WORLD}/${folder}`)], {
      cwd: root,
      maxBuffer: 1 << 28,
    });
    execFileSync("tar", ["-x", "-C", checkout], { input: archive });
    return layoutIn(checkout);
  } finally {
    rmSync(checkout, { recursive: true });
  }
}

requireFullHistory();
const current = layoutIn(fileURLToPath(root));
const closings = Object.assign({}, ...RELEASE_NAMES.map(closingCommitsSince)) as Record<string, string>;
for (const [release, commit] of Object.entries(closings)) {
  const refusals = layoutRefusals(layoutAt(commit), current);
  if (refusals.length > 0)
    throw new Error(
      `A chain holds storage written by release ${release}, and this code no longer reads it:\n${refusals.map((line) => `- ${line}`).join("\n")}\nAdd a new field beside the old one instead.`,
    );
}
console.log(JSON.stringify({ storageVariables: Object.keys(current).length, releases: Object.keys(closings) }));
