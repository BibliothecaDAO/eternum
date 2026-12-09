#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const BACKOFF_HELPER = "packages/types/src/retry.ts";
const SOURCE = /^(apps|packages|deploy|scripts|config)\/.*\.(?:[cm]?[jt]sx?)$/;
const TEST = /\.test\.[cm]?[jt]sx?$|\/test-utils\/|\/tests?\//;
const DOUBLING_WAIT =
  /\b2\s*\*\*\s*\(?\s*[\w.]*(?:attempt|fail|retr|tries)|Math\.pow\(\s*2\s*,\s*\(?\s*[\w.]*(?:attempt|fail|retr|tries)/gi;

export function findHandWrittenBackoffs(files) {
  return files.flatMap(({ path, text }) =>
    [...text.matchAll(DOUBLING_WAIT)].map((match) => ({
      path,
      line: text.slice(0, match.index).split("\n").length,
    })),
  );
}

const committedSources = () =>
  execFileSync("git", ["ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\0")
    .filter(
      (path) => SOURCE.test(path) && !TEST.test(path) && !path.includes("node_modules/") && path !== BACKOFF_HELPER,
    )
    .map((path) => ({ path, text: readFileSync(path, "utf8") }));

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const findings = findHandWrittenBackoffs(committedSources());
  for (const { path, line } of findings) {
    console.error(`${path}:${line}: a retry doubles its own wait; take it from backoff (${BACKOFF_HELPER})`);
  }
  if (findings.length > 0) process.exit(1);
  console.log("every doubling retry wait comes from backoff");
}
