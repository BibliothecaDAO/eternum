import { execFileSync } from "node:child_process";
import { NATIVE_RELEASES, RELEASE_NAMES, type ReleaseName } from "../../../../../deploy/release/native-release";
import {
  type ArchivedDefinition,
  type ArchiveStep,
  type ReleaseFile,
  rewrittenReleases,
} from "../../../../../contracts/l3/world-native/codec/release-definition";
import { assertBalanceSince } from "./artifacts";

const RELEASE_LINE = "deploy/release/native-release.ts";
const BALANCE = "contracts/l3/world-native/schema/balance.gen.ts";
const SCHEMA = "contracts/l3/world-native/schema";
const ARCHIVE = `${SCHEMA}/release-definitions.json`;
const CURRENT_FILES = [`${SCHEMA}/release-definition.json`, `${SCHEMA}/blitz-release-definition.json`];

const root = new URL("../../../../../", import.meta.url);
const git = (...args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function requireFullHistory(): void {
  if (git("rev-parse", "--is-shallow-repository") !== "false")
    throw new Error(
      "The release line check reads each registered release from git history, and this checkout is shallow: fetch it whole (git fetch --unshallow).",
    );
}

function requireConsecutiveReleases(): void {
  const shipped = RELEASE_NAMES.map((name) => NATIVE_RELEASES[name].release);
  if (shipped.some((release, index) => release !== shipped[0]! + index))
    throw new Error(
      `${RELEASE_LINE} ships releases ${shipped.join(", ")}: every family takes the next id, in the table's order`,
    );
}

function releaseAt(commit: string, name: ReleaseName): number | undefined {
  const table = git("show", `${commit}:${RELEASE_LINE}`);
  const release = table.match(new RegExp(`\\b${name}: \\{[^}]*\\brelease: (\\d+),`))?.[1];
  return release === undefined ? undefined : Number(release);
}

function balanceAt(commit: string): string {
  const balance = git("show", `${commit}:${BALANCE}`).match(/nativeBalanceIdentity = "([0-9a-f]+)"/)?.[1];
  if (!balance) throw new Error(`The balance numbers are unreadable at ${commit}.`);
  return balance;
}

function closingBalancesSince(name: ReleaseName): Record<string, string> {
  const { since, release } = NATIVE_RELEASES[name];
  const commits = git("log", "--reverse", "--format=%H", "-Grelease: [0-9]+,", "--", RELEASE_LINE).split("\n");
  const balances: Record<string, string> = {};
  for (const [index, commit] of commits.entries()) {
    const shipped = releaseAt(commit, name);
    const next = commits[index + 1];
    if (shipped === undefined || shipped < since || shipped >= release) continue;
    balances[String(shipped)] = balanceAt(next ? `${next}^` : "HEAD");
  }
  return balances;
}

function jsonAt<T>(commit: string, path: string): T | undefined {
  if (!git("ls-tree", "--name-only", commit, "--", path)) return undefined;
  return JSON.parse(git("show", `${commit}:${path}`)) as T;
}

function archiveSteps(): ArchiveStep[] {
  const commits = git("log", "--first-parent", "--reverse", "--format=%H", "HEAD", "--", ARCHIVE).split("\n");
  return commits.map((commit) => ({
    commit: commit.slice(0, 11),
    archive: jsonAt<ArchivedDefinition[]>(commit, ARCHIVE)!,
    heldBefore: CURRENT_FILES.flatMap((path) => jsonAt<ReleaseFile>(`${commit}^1`, path) ?? []),
  }));
}

function requireArchivedReleasesKept(): void {
  const refusals = rewrittenReleases(archiveSteps());
  if (refusals.length > 0)
    throw new Error(
      `A chain that registered a release keeps the numbers it registered, so its archived definition never changes:\n${refusals.join("\n")}\nRestore ${ARCHIVE} and the current definitions from the landing branch, then regenerate (bun contracts/l3/world-native/scripts/balance-modules.ts), so the outgoing release is archived as the line held it.`,
    );
}

requireFullHistory();
requireConsecutiveReleases();
requireArchivedReleasesKept();
for (const name of RELEASE_NAMES) {
  const { family, release: releaseId, since } = NATIVE_RELEASES[name];
  const releaseBalances = closingBalancesSince(name);
  const releases = Object.fromEntries(
    Object.keys(releaseBalances).map((id) => [id, { schema: "", family, previous: 0 }]),
  );
  assertBalanceSince({ releaseId, family }, { native: { releaseBalances, releases } });
  console.log(JSON.stringify({ name, releaseId, since, releaseBalances }));
}
