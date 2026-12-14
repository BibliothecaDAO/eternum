import { execFileSync } from "node:child_process";
import { NATIVE_RELEASES, RELEASE_NAMES, type ReleaseName } from "../../../../../deploy/release/native-release";

export const RELEASE_LINE = "deploy/release/native-release.ts";

const root = new URL("../../../../../", import.meta.url);
export const git = (...args: string[]): string =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

export function requireFullHistory(): void {
  if (git("rev-parse", "--is-shallow-repository") !== "false")
    throw new Error(
      "This check reads each registered release from git history, and this checkout is shallow: fetch it whole (git fetch --unshallow).",
    );
}

function numberAt(commit: string, name: ReleaseName, field: "release" | "since"): number | undefined {
  const table = git("show", `${commit}:${RELEASE_LINE}`);
  const value = table.match(new RegExp(`\\b${name}: \\{[^}]*\\b${field}: (\\d+),`))?.[1];
  return value === undefined ? undefined : Number(value);
}

const releaseCommits = () =>
  git("log", "--reverse", "--format=%H", "-Grelease: [0-9]+,", "--", RELEASE_LINE).split("\n");

function openingCommitOfTheChainLine(): string {
  const oldest = RELEASE_NAMES.reduce((a, b) => (NATIVE_RELEASES[b].since < NATIVE_RELEASES[a].since ? b : a));
  const { since } = NATIVE_RELEASES[oldest];
  const opening = releaseCommits().find((commit) => numberAt(commit, oldest, "since") === since);
  if (!opening) throw new Error(`No commit opens the ${oldest} line at release ${since}: commit ${RELEASE_LINE} first`);
  return opening;
}

export function commitsOfTheChainLine(files: string[]): string[] {
  const opening = openingCommitOfTheChainLine();
  const changes = git("log", "--format=%H", `${opening}..HEAD`, "--", ...files);
  return [opening, ...(changes ? changes.split("\n") : [])];
}

export function closingCommitsSince(name: ReleaseName): Record<string, string> {
  const { since, release } = NATIVE_RELEASES[name];
  const commits = releaseCommits();
  const closings: Record<string, string> = {};
  for (const [index, commit] of commits.entries()) {
    const shipped = numberAt(commit, name, "release");
    const next = commits[index + 1];
    if (shipped === undefined || shipped < since || shipped >= release) continue;
    closings[String(shipped)] = next ? `${next}^` : "HEAD";
  }
  return closings;
}
