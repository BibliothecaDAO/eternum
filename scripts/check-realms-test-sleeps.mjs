#!/usr/bin/env node
import ts from "typescript";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SLEEP_CALLS } from "../apps/game/scripts/fixed-wait-guards.mjs";

const BASELINE = resolve(import.meta.dirname, "realms-test-sleeps-baseline.json");
const SLEEPS = new Set(SLEEP_CALLS);

export const isRealmsTest = (path) => /^apps\/realms\/.*\.test\.(ts|mjs)$/.test(path);

export function realSleeps(files) {
  return files.flatMap(({ path, text }) => {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const found = [];
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && SLEEPS.has(node.expression.text))
        found.push({ path, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
      ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
  });
}

export function sleepsPerFile(sleeps) {
  const counts = {};
  for (const { path } of sleeps) counts[path] = (counts[path] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

export function filesGainingSleeps(counts, baseline) {
  return Object.keys(counts).filter((path) => counts[path] > (baseline[path] ?? 0));
}

export const lowered = (counts, baseline) =>
  Object.fromEntries(
    Object.entries(baseline)
      .map(([path, count]) => [path, Math.min(count, counts[path] ?? 0)])
      .filter(([, count]) => count > 0),
  );

const committedTests = () =>
  execFileSync("git", ["ls-files", "-z", "apps/realms"], { encoding: "utf8" })
    .split("\0")
    .filter((path) => isRealmsTest(path) && existsSync(path))
    .map((path) => ({ path, text: readFileSync(path, "utf8") }));

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const sleeps = realSleeps(committedTests());
  const counts = sleepsPerFile(sleeps);
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const gaining = filesGainingSleeps(counts, baseline);
  for (const path of gaining) {
    const lines = sleeps.filter((sleep) => sleep.path === path).map(({ line }) => line);
    console.error(
      `${path}:${lines.join(",")}: ${counts[path]} real sleeps (was ${baseline[path] ?? 0}); move the Worker's clock with testClock from server/workerd-harness.ts, or wait on what the test expects with waitUntil`,
    );
  }
  if (gaining.length > 0) process.exit(1);
  if (process.argv.includes("--write-baseline"))
    writeFileSync(BASELINE, `${JSON.stringify(lowered(counts, baseline), null, 2)}\n`);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  console.log(`${total} real sleeps in ${Object.keys(counts).length} apps/realms test files, none new`);
}
