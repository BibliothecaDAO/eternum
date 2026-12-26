import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import schema from "../../../contracts/l3/world-native/schema/schema.json";
import { NATIVE_RELEASES, RELEASE_NAMES } from "../../release/native-release";
import { committedPin } from "../../release/release-pins";
import { ADMIN_ACCESS } from "../admin-access";
import { requireHeraldLoad } from "../box";
import { accountIdentity, type Keys } from "../chain";
import { requireCloudflareResources, setUpDirectory } from "../cloudflare";
import { seconds, validateInputs, type SeasonDates } from "../dates";
import { PublicError } from "../errors";
import { existingAssets, hasEveryAsset } from "../ledger";
import { currentSecrets, identityInputSecrets, Platform, workers, workerSecrets, type Secrets } from "../platform";
import { setUpInputs } from "../private-steps";
import type { PrivateStore } from "../private-store";
import { command, CommandFailure } from "../process";
import { requireServiceKeys } from "../service-keys";
import { root, type Inputs, type Target } from "../settings";
import { BLITZ_UNDECIDED, checkGloryCommand, listExpiries, type Change, type ChangeSettings } from "./steps";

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
  return [
    ...commitNeeds(change, store),
    ...privateNeeds(change, store),
    ...bucketNeeds(change),
    ...archiveNeeds(change),
    ...gloryNeeds(change),
  ];
}

function commitNeeds({ target }: Change, store: PrivateStore): Need[] {
  return [
    ["this checkout", requireCommitted],
    ["Herald's load test", async () => requireHeraldLoad(await checkoutCommit())],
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
    ["Blitz", () => requireBlitzDecision(settings)],
    ["Cloudflare", () => requireCloudflareResources(new Platform(target, inputs(), store, false))],
    ["Workers' secrets", () => requireWorkerSecrets(new Platform(target, inputs(), store, false))],
  ];
}

const bucketNeeds = ({ environment }: Change): Need[] =>
  environment === "production"
    ? [["the backup bucket's rules, read with wrangler's own login", () => command(listExpiries)]]
    : [];

const archiveNeeds = ({ settings: { archives } }: Change): Need[] => [
  ["Season 1's archive", () => requireChecksums(archives.seasonOne)],
  ["Season 0's archive", () => requireChecksums(archives.seasonZero)],
  ["the Devcon list", () => JSON.parse(readFileSync(archives.devconHolders, "utf8"))],
];

const gloryNeeds = (change: Change): Need[] =>
  change.environment === "production"
    ? [["Season 1's Glory as this commit carries it", () => requireCarriedGlory(change)]]
    : [];

const CHECK_GLORY = "pnpm --dir apps/realms season-one-carry check-glory, with the three archives";

const checkoutCommit = async () => (await command({ argv: ["git", "rev-parse", "HEAD"] })).trim();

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
  if (!hasEveryAsset(existingAssets(target))) throw new PublicError("it lacks a contract the season uses");
}

function requireNextSeason(inputs: Inputs, target: Target) {
  validateInputs(inputs, target);
  requireDatesAhead(inputs, Date.now());
}

export function requireDatesAhead({ frontierStart, frontierEnd }: SeasonDates, now: number) {
  if (seconds(frontierStart) * 1000 <= now)
    throw new PublicError(`inputs.json holds a season that has begun, ${frontierStart} to ${frontierEnd}`);
}

export function requireBlitzDecision({ blitz }: Pick<ChangeSettings, "blitz">) {
  if (typeof blitz !== "boolean") throw new PublicError(BLITZ_UNDECIDED);
}

function requireCredentials(store: PrivateStore, inputs: Inputs) {
  const secrets = currentSecrets(store, inputs);
  if (!secrets?.operator) throw new PublicError("secrets.json holds no operator token");
  identityInputSecrets(inputs, secrets);
}

export function requireReplacedKey(store: Pick<PrivateStore, "read">, replaced: string) {
  const secrets = store.read<Secrets>("secrets.json");
  const key = secrets?.deviceGuardian ?? secrets?.guardian;
  if (!key || BigInt(accountIdentity(key).publicKey) !== BigInt(replaced))
    throw new PublicError("replacedGuardianKey in season-change.json is not the key in use");
}

export async function requireWorkerSecrets(platform: Pick<Platform, "store" | "inputs" | "secretsPresent">) {
  const { store, inputs } = platform;
  const secrets = currentSecrets(store, inputs)!;
  const sentByThePublish = new Set(Object.keys(identityInputSecrets(inputs, secrets)));
  const present = await Promise.all(
    workers.map((worker) => {
      const all = workerSecrets(worker, inputs, secrets, store.read<Keys>("keys.json")!, store.read(ADMIN_ACCESS));
      const own = Object.entries(all).filter(([name]) => worker.id !== "identity" || !sentByThePublish.has(name));
      return platform.secretsPresent(worker, Object.fromEntries(own));
    }),
  );
  const lacking = workers.filter((_, index) => !present[index]).map(({ id }) => id);
  if (lacking.length) throw new PublicError(`${lacking.join(", ")} lack one this commit gives them: run setup --apply`);
}

async function requireCarriedGlory(change: Pick<Change, "settings">) {
  try {
    await command(checkGloryCommand(change));
  } catch (error) {
    const reported = error instanceof CommandFailure ? error.stdout.trim().split("\n") : [];
    throw new PublicError(`${reported.at(-1) || "the archives cannot be read"}. Every difference: ${CHECK_GLORY}`);
  }
}

const requireChecksums = (directory: string) =>
  command({ argv: ["sha256sum", "--check", "--quiet", "SHA256SUMS"], cwd: directory });
