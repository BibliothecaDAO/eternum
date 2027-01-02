#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const TABLE = "packages/core/src/sync/herald-routes.ts";
const READ_THE_COSIGNERS_OWN_HEALTH = new Set([
  "apps/value-relay/src/cosigner.ts",
  "deploy/athanor/cosigner/alerts.ts",
]);
const NOT_READERS = {
  "apps/frontier-projection/": "Herald itself and its check",
  "apps/web/": "its own pages live under /games",
  "apps/game/src/lab/": "answers as Herald in the lab",
  "apps/game/src/shell/lab/": "answers as Herald in the lab",
  "apps/game-docs/docs/utils/public-data.ts": "prints examples; public-data.test.mjs holds them to the table",
};

export const tableRoutes = (table) => {
  const routes = [...table.matchAll(/\bpath: "([^"]+)"/g)].map(([, path]) => path);
  if (routes.length === 0) throw new Error(`${TABLE} names no routes`);
  return routes;
};

const fixedStart = (path) => path.split(":")[0];

const addressPattern = (start) =>
  new RegExp(`(?:["'\`}]|https?://[\\w.:-]+)${start}${start.endsWith("/") ? "" : "(?=[\"'\`?]|\\$\\{)"}`);

export const findHandWrittenAddresses = (files, routes) => {
  const patterns = [...new Set(routes.map(fixedStart))].map((start) => ({ start, pattern: addressPattern(start) }));
  return files.flatMap(({ path, text }) => {
    const refused = patterns.filter(({ start }) => start !== "/health" || !READ_THE_COSIGNERS_OWN_HEALTH.has(path));
    return text
      .split("\n")
      .flatMap((line, index) =>
        refused.some(({ pattern }) => pattern.test(line)) ? [{ path, line: index + 1, text: line.trim() }] : [],
      );
  });
};

export const isReaderSource = (path) =>
  /\.tsx?$/.test(path) &&
  !/\.test\.tsx?$|\.gen\.ts$/.test(path) &&
  path !== TABLE &&
  !Object.keys(NOT_READERS).some((prefix) => path.startsWith(prefix));

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const committed = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const files = committed
    .filter((path) => isReaderSource(path) && existsSync(path))
    .map((path) => ({ path, text: readFileSync(path, "utf8") }));
  const findings = findHandWrittenAddresses(files, tableRoutes(readFileSync(TABLE, "utf8")));
  for (const { path, line, text } of findings)
    console.error(`${path}:${line}: ${text}  ← read Herald through readHerald or heraldUrl (${TABLE})`);
  if (findings.length > 0) process.exit(1);
  console.log(`no TypeScript writes a Herald address outside ${TABLE} (${files.length} files)`);
}
