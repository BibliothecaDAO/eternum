import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import schema from "../../../contracts/l3/world-native/schema/schema.json";
import { NATIVE_RELEASES, RELEASE_NAMES } from "../../release/native-release";
import { committedPin } from "../../release/release-pins";
import { accountIdentity, type Keys } from "../chain";
import { requireCloudflareResources, setUpDirectory } from "../cloudflare";
import { seconds, validateInputs, type SeasonDates } from "../dates";
import { PublicError } from "../errors";
import { existingAssets } from "../ledger";
import { currentSecrets, identityInputSecrets, Platform, type Secrets } from "../platform";
import { setUpInputs } from "../private-steps";
import type { PrivateStore } from "../private-store";
import { command } from "../process";
import { requireServiceKeys } from "../service-keys";
import { root, type Inputs, type Target } from "../settings";
import type { Change } from "./steps";

export type Need = [what: string, check: () => unknown];

const RELEASE_RECORD = `
import json, sys
from pathlib import Path
import deploy
try:
    deploy.refuse_unrecorded_release(sys.argv[1], Path("/nonexistent"), json.load(sys.stdin))
except deploy.DeploymentRefused as refusal:
    print(refusal)
`;

export async function missing(needs: Need[]): Promise<string[]> {
  const found = await Promise.all(
    needs.map(async ([what, check]) => {
      try {
        await check();
        return [];
      } catch (error) {
        return [`${what}: ${error instanceof PublicError ? error.message : "missing or unreadable"}`];
      }
    }),
  );
  return found.flat();
}

export const operatorTokenHash = (store: PrivateStore) =>
  createHash("sha256")
    .update(store.read<Secrets>("secrets.json")?.operator ?? "")
    .digest("hex");

export function needsOf(change: Change, store: PrivateStore): Need[] {
  return [...commitNeeds(change, store), ...privateNeeds(change, store), ...archiveNeeds(change)];
}

function commitNeeds({ target }: Change, store: PrivateStore): Need[] {
  return [
    ["this checkout", requireCommitted],
    ["service keys", () => requireServiceKeys(target, store.read<Keys>("keys.json")!)],
    ["storage record", () => requireStorageRecord(target.chainName)],
    ["release record", () => requireReleaseRecord(target.chainName)],
    ["pinned classes", requirePins],
    ["address book", () => requireAssets(target)],
  ];
}

function privateNeeds({ environment, target, directory, settings }: Change, store: PrivateStore): Need[] {
  const inputs = () => setUpInputs(store, environment);
  return [
    ["private directory", () => setUpDirectory(directory)],
    ["season dates and inputs", () => requireNextSeason(inputs(), target)],
    ["service credentials", () => requireCredentials(store, inputs())],
    ["guardian key", () => requireReplacedKey(store, settings.replacedGuardianKey)],
    ["Cloudflare", () => requireCloudflare(new Platform(target, inputs(), store, false))],
  ];
}

const archiveNeeds = ({ settings: { archives } }: Change): Need[] => [
  ["Season 1's archive", () => requireChecksums(archives.seasonOne)],
  ["Season 0's archive", () => requireChecksums(archives.seasonZero)],
  ["the Devcon list", () => JSON.parse(readFileSync(archives.devconHolders, "utf8"))],
];

async function requireCommitted() {
  const changed = await command({ argv: ["git", "status", "--porcelain", "--untracked-files=all"] });
  if (changed.trim()) throw new PublicError("it has changes that no commit holds");
}

export async function requireStorageRecord(chain: string) {
  const script = "contracts/l3/world-native/scripts/stored-layouts.ts";
  try {
    await command({ argv: ["bun", "--no-env-file", script, "--recorded", chain] });
  } catch {
    throw new PublicError(
      `contracts/l3/stored-layouts/${chain}.json is not the storage this commit ships: bun ${script} --write ${chain}`,
    );
  }
}

export async function requireReleaseRecord(chain: string) {
  const releases = RELEASE_NAMES.map((name) => ({
    releaseId: NATIVE_RELEASES[name].release,
    schema: schema.identity,
  }));
  const refusal = await command({
    argv: ["python3", "-B", "-c", RELEASE_RECORD, chain],
    cwd: join(root, "deploy/athanor/scripts"),
    input: JSON.stringify({ releases }),
  });
  if (refusal.trim()) throw new PublicError(refusal.trim());
}

function requirePins() {
  const unpinned = RELEASE_NAMES.filter((name) => committedPin(name).release !== NATIVE_RELEASES[name].release);
  if (unpinned.length) throw new PublicError(`${unpinned.join(", ")} pins another release than this commit ships`);
}

function requireAssets(target: Target) {
  const { ledger, lords, chests, cosmetics } = existingAssets(target);
  if (!ledger || !lords || !chests || !cosmetics) throw new PublicError("it lacks a contract the season uses");
}

function requireNextSeason(inputs: Inputs, target: Target) {
  validateInputs(inputs, target);
  requireDatesAhead(inputs, Date.now());
}

export function requireDatesAhead({ frontierStart, frontierEnd }: SeasonDates, now: number) {
  if (seconds(frontierStart) * 1000 <= now)
    throw new PublicError(`inputs.json holds a season that has begun, ${frontierStart} to ${frontierEnd}`);
}

function requireCredentials(store: PrivateStore, inputs: Inputs) {
  const secrets = currentSecrets(store, inputs);
  if (!secrets?.operator) throw new PublicError("secrets.json holds no operator token");
  identityInputSecrets(inputs, secrets);
}

function requireReplacedKey(store: PrivateStore, replaced: string) {
  const key = store.read<Secrets>("secrets.json")?.deviceGuardian;
  if (!key || BigInt(accountIdentity(key).publicKey) !== BigInt(replaced))
    throw new PublicError("replacedGuardianKey in season-change.json is not the key in use");
}

async function requireCloudflare(platform: Platform) {
  await requireCloudflareResources(platform);
  if (!(await platform.guardianKeysPresent())) throw new PublicError("the guardian Worker lacks a private key");
}

const requireChecksums = (directory: string) =>
  command({ argv: ["sha256sum", "--check", "--quiet", "SHA256SUMS"], cwd: directory });
