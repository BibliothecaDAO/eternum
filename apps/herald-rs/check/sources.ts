import { readFileSync } from "node:fs";
import { join } from "node:path";

const ENTRIES = ["apps/herald-rs/tables.ts", "apps/herald-rs/check/check.ts", "apps/herald-rs/check/check-load.ts"];

function loadedSources(root: string, scratch: string): string[] {
  const metafile = join(scratch, "sources-meta.json");
  const build = Bun.spawnSync(
    ["bun", "build", ...ENTRIES, "--target=bun", `--metafile=${metafile}`, `--outdir=${join(scratch, "sources")}`],
    { cwd: root, stderr: "pipe" },
  );
  if (build.exitCode !== 0) throw new Error(`bun build of the harness failed: ${build.stderr.toString()}`);
  const inputs = Object.keys(JSON.parse(readFileSync(metafile, "utf8")).inputs as Record<string, unknown>);
  return inputs
    .filter((source) => !source.includes("node_modules"))
    .map((source) => source.replace(/^packages\/([^/]+)\/dist\/.*$/, "packages/$1/src/"));
}

function kindPaths(root: string): string[] {
  const config = readFileSync(join(root, "flow.toml"), "utf8");
  const kind = config.slice(config.indexOf("[kind.herald-rs]"));
  const paths = kind.match(/^paths = "([^"]*)"/m);
  if (!paths) throw new Error("flow.toml gives the herald-rs kind no paths");
  return paths[1]!.split(/\s+/);
}

export function uncoveredSources(root: string, scratch: string): string[] {
  const paths = kindPaths(root);
  const uncovered = loadedSources(root, scratch).filter((source) => !paths.some((path) => source.startsWith(path)));
  return [...new Set(uncovered)];
}
