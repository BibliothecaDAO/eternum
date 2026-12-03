#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const BASELINE = resolve(import.meta.dirname, "production-exports-baseline.json");

const SOURCES = {
  "apps/game": "src",
  "apps/realms": "server",
  "apps/herald": "src",
  "apps/value-relay": "src",
  "apps/launch-service": "src",
  "apps/admin": "src",
  "apps/guardian": "src",
  "apps/status-monitor": "src",
};

const knipArguments = (workspace) => [
  "dlx",
  "knip@5.80.0",
  "--config",
  "knip.config.ts",
  "--production",
  "--include",
  "exports,files",
  "--workspace",
  workspace,
  "--reporter",
  "json",
  "--no-exit-code",
];

const APP_CODE = new RegExp(
  `^(${Object.entries(SOURCES)
    .map(([workspace, source]) => `${workspace}/${source}/`)
    .join("|")})`,
);
const TEST_SUPPORT =
  /(^|\/)(testing|test-utils|test-isolation|fixtures)\/|(fixtures?|test-support|test-harness|testing|mock)[^/]*$|setupTests\.ts$/;

const isAppCode = (file) => APP_CODE.test(file);

export function exportsOnlyTestsReach(report) {
  const counts = [
    ...report.files.filter((file) => isAppCode(file) && !TEST_SUPPORT.test(file)).map((file) => [file, 1]),
    ...report.issues
      .filter((issue) => isAppCode(issue.file) && issue.exports.length > 0)
      .map((issue) => [issue.file, issue.exports.length]),
  ];
  return Object.fromEntries(counts.sort(([a], [b]) => a.localeCompare(b)));
}

export function filesGainingExports(counts, baseline) {
  return Object.keys(counts).filter((file) => counts[file] > (baseline[file] ?? 0));
}

const readWorkspaceReport = (workspace) =>
  JSON.parse(
    execFileSync("pnpm", knipArguments(workspace), {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=8192" },
    })
      .trim()
      .split("\n")
      .at(-1),
  );

const ownReport = (workspace) => {
  const report = readWorkspaceReport(workspace);
  const owns = (file) => file.startsWith(`${workspace}/${SOURCES[workspace]}/`);
  return { files: report.files.filter(owns), issues: report.issues.filter((issue) => owns(issue.file)) };
};

const readReport = () => {
  const reports = Object.keys(SOURCES).map(ownReport);
  return { files: reports.flatMap((report) => report.files), issues: reports.flatMap((report) => report.issues) };
};

const lowered = (counts, baseline) =>
  Object.fromEntries(
    Object.entries(baseline)
      .map(([file, count]) => [file, Math.min(count, counts[file] ?? 0)])
      .filter(([, count]) => count > 0),
  );

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const counts = exportsOnlyTestsReach(readReport());
  const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
  const gaining = filesGainingExports(counts, baseline);
  for (const file of gaining) {
    console.error(
      `${file}: ${counts[file]} exports no production code imports, a whole file counting as one (was ${baseline[file] ?? 0}); test through the code that uses it, or delete it`,
    );
  }
  if (gaining.length > 0) process.exit(1);
  if (process.argv.includes("--write-baseline")) {
    writeFileSync(BASELINE, `${JSON.stringify(lowered(counts, baseline), null, 2)}\n`);
  }
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  console.log(`${total} exports in ${Object.keys(counts).length} app files reached only by tests, none new`);
}
