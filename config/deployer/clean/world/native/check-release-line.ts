import { execFileSync } from "node:child_process";
import { NATIVE_RELEASES } from "../../../../../deploy/release/native-release";
import { assertBalanceSince } from "./artifacts";

const RELEASE_LINE = "deploy/release/native-release.ts";
const BALANCE = "contracts/l3/world-native/schema/balance.gen.ts";

const root = new URL("../../../../../", import.meta.url);
const git = (...args: string[]): string => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

function requireFullHistory(): void {
  if (git("rev-parse", "--is-shallow-repository") !== "false")
    throw new Error(
      "The release line check reads each registered release from git history, and this checkout is shallow: fetch it whole (git fetch --unshallow).",
    );
}

function openingCommit(releaseId: number): string {
  const opened = git("log", "--reverse", "--format=%H", `-Srelease: ${releaseId},`, "--", RELEASE_LINE).split("\n")[0];
  if (!opened) throw new Error(`No commit in this history opens Frontier release ${releaseId} in ${RELEASE_LINE}.`);
  return opened;
}

function balanceRunBy(releaseId: number): string {
  const lastCommit = `${openingCommit(releaseId + 1)}^`;
  const balance = git("show", `${lastCommit}:${BALANCE}`).match(/nativeBalanceIdentity = "([0-9a-f]+)"/)?.[1];
  if (!balance) throw new Error(`Release ${releaseId}'s balance numbers are unreadable at ${lastCommit}.`);
  return balance;
}

function releaseBalancesSince(since: number, releaseId: number): Record<string, string> {
  const releases = Array.from({ length: Math.max(0, releaseId - since) }, (_, index) => since + index);
  return Object.fromEntries(releases.map((id) => [String(id), balanceRunBy(id)]));
}

requireFullHistory();
const { release: releaseId, since } = NATIVE_RELEASES.frontier;
const releaseBalances = releaseBalancesSince(since, releaseId);
assertBalanceSince({ releaseId }, { native: { releaseBalances } });
console.log(JSON.stringify({ releaseId, since, releaseBalances }));
