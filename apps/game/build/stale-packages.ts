import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

export const REBUILD_PACKAGES = "pnpm run build:packages";

const builtPackages = (repo: string): string[] => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8"));
  const script: string = manifest.scripts["build:packages"];
  return [...script.matchAll(/--dir \.\/packages\/([\w-]+) build/g)].map(([, name]) => name!);
};

const newestChangeIn = (dir: string): number =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce((newest, entry) => Math.max(newest, fs.statSync(path.join(entry.parentPath, entry.name)).mtimeMs), 0);

const isBuiltBeforeItsSources = (packageDir: string): boolean => {
  const dist = path.join(packageDir, "dist");
  return !fs.existsSync(dist) || newestChangeIn(path.join(packageDir, "src")) > newestChangeIn(dist);
};

export const stalePackagesProblem = (repo: string): string | null => {
  const stale = builtPackages(repo).filter((name) => isBuiltBeforeItsSources(path.join(repo, "packages", name)));
  if (!stale.length) return null;
  return `Workspace packages built before their sources last changed: ${stale.join(", ")}. Run ${REBUILD_PACKAGES} at the repository root, then start the dev server again.`;
};

export const refuseStalePackages = (repo: string): Plugin => ({
  name: "refuse-stale-packages",
  apply: "serve",
  configResolved() {
    const problem = stalePackagesProblem(repo);
    if (problem) throw new Error(problem);
  },
});
