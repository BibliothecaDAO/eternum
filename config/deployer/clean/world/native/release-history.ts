import { execFileSync } from "node:child_process";
import { NATIVE_RELEASES, type ReleaseName } from "../../../../../deploy/release/native-release";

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

function releaseAt(commit: string, name: ReleaseName): number | undefined {
  const table = git("show", `${commit}:${RELEASE_LINE}`);
  const release = table.match(new RegExp(`\\b${name}: \\{[^}]*\\brelease: (\\d+),`))?.[1];
  return release === undefined ? undefined : Number(release);
}

export function closingCommitsSince(name: ReleaseName): Record<string, string> {
  const { since, release } = NATIVE_RELEASES[name];
  const commits = git("log", "--reverse", "--format=%H", "-Grelease: [0-9]+,", "--", RELEASE_LINE).split("\n");
  const closings: Record<string, string> = {};
  for (const [index, commit] of commits.entries()) {
    const shipped = releaseAt(commit, name);
    const next = commits[index + 1];
    if (shipped === undefined || shipped < since || shipped >= release) continue;
    closings[String(shipped)] = next ? `${next}^` : "HEAD";
  }
  return closings;
}
