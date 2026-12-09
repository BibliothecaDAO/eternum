#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const ROOT = resolve(import.meta.dirname, "..");
const BASELINE = resolve(import.meta.dirname, "production-exports-baseline.json");

const SOURCES = {
  "apps/game": "src",
  "apps/realms": "server",
  "apps/value-relay": "src",
  "apps/launch-service": "src",
  "apps/admin": "src",
  "apps/guardian": "src",
  "apps/status-monitor": "src",
  "packages/ammv2-sdk": "src",
  "packages/chain": "src",
  "packages/core": "src",
  "packages/db": "src",
  "packages/identity": "src",
  "packages/notifications": "src",
  "packages/provider": "src",
  "packages/types": "src",
  "packages/value-ledger": "src",
};

const KNIP_ARGUMENTS = [
  "dlx",
  "knip@5.80.0",
  "--config",
  "knip.config.ts",
  "--production",
  "--include",
  "exports,files",
  "--reporter",
  "json",
  "--no-exit-code",
];

const SOURCE_CODE = new RegExp(
  `^(${Object.entries(SOURCES)
    .map(([workspace, source]) => `${workspace}/${source}/`)
    .join("|")})`,
);
const TEST_SUPPORT =
  /(^|\/)(testing|test-utils|test-isolation|fixtures)\/|(fixtures?|test-support|harness|testing|mock)[^/]*$|setupTests\.ts$/;

const isSourceCode = (file) => SOURCE_CODE.test(file);

export function exportsOnlyTestsReach(report) {
  const counts = [
    ...report.files.filter((file) => isSourceCode(file) && !TEST_SUPPORT.test(file)).map((file) => [file, 1]),
    ...report.issues
      .filter((issue) => isSourceCode(issue.file) && issue.exports.length > 0)
      .map((issue) => [issue.file, issue.exports.length]),
  ];
  return Object.fromEntries(counts.sort(([a], [b]) => a.localeCompare(b)));
}

export function filesGainingExports(counts, baseline) {
  return Object.keys(counts).filter((file) => counts[file] > (baseline[file] ?? 0));
}

const runtimeTargets = (exports) =>
  Object.values(exports ?? {}).flatMap((target) =>
    typeof target === "string"
      ? [target]
      : Object.entries(target)
          .filter(([condition, path]) => condition !== "types" && typeof path === "string")
          .map(([, path]) => path),
  );

export function exportsKnipCannotTrace({ exports, outDir, tracked }) {
  const builtInto = outDir === undefined ? null : `${posix.normalize(outDir)}/`;
  return runtimeTargets(exports)
    .map((target) => posix.normalize(target))
    .filter((target) => !tracked.has(target) && !(builtInto && target.startsWith(builtInto)));
}

const resolvedOutDir = (workspace) => {
  const directory = resolve(ROOT, workspace);
  const { config } = ts.readConfigFile(resolve(directory, "tsconfig.json"), ts.sys.readFile);
  const { outDir } = ts.parseJsonConfigFileContent(config, ts.sys, directory).options;
  return outDir === undefined ? undefined : posix.relative(directory, outDir);
};

const packageSettings = (workspace) => ({
  exports: JSON.parse(readFileSync(resolve(ROOT, workspace, "package.json"), "utf8")).exports,
  outDir: resolvedOutDir(workspace),
  tracked: new Set(execFileSync("git", ["ls-files"], { cwd: resolve(ROOT, workspace), encoding: "utf8" }).split("\n")),
});

export const packageExportsKnipCannotTrace = () =>
  Object.keys(SOURCES)
    .filter((workspace) => workspace.startsWith("packages/"))
    .flatMap((workspace) =>
      exportsKnipCannotTrace(packageSettings(workspace)).map((target) => `${workspace}/${target}`),
    );

const readReport = () =>
  JSON.parse(
    execFileSync("pnpm", KNIP_ARGUMENTS, {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=8192" },
    })
      .trim()
      .split("\n")
      .at(-1),
  );

const lowered = (counts, baseline) =>
  Object.fromEntries(
    Object.entries(baseline)
      .map(([file, count]) => [file, Math.min(count, counts[file] ?? 0)])
      .filter(([, count]) => count > 0),
  );

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const untraced = packageExportsKnipCannotTrace();
  for (const target of untraced) {
    console.error(
      `${target}: knip cannot trace this package export to its source, so every file behind it counts as reached only by tests; name the folder it is built into as outDir in the package's tsconfig`,
    );
  }
  if (untraced.length > 0) process.exit(1);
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
  console.log(`${total} exports in ${Object.keys(counts).length} source files reached only by tests, none new`);
}
