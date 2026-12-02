import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, createServer } from "vite";
import { afterEach, expect, it } from "vitest";
import { REBUILD_PACKAGES, refuseStalePackages, stalePackagesProblem } from "./stale-packages";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const EARLIER = new Date("2026-12-01T08:00:00Z");
const LATER = new Date("2026-12-01T12:00:00Z");

const writeAt = async (file: string, when: Date) => {
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(file, "x");
  await utimes(file, when, when);
};

async function repository() {
  const repo = await mkdtemp(join(tmpdir(), "stale-packages-"));
  roots.push(repo);
  await writeFile(
    join(repo, "package.json"),
    JSON.stringify({
      scripts: { "build:packages": "pnpm --dir ./packages/chain build && pnpm --dir ./packages/core build" },
    }),
  );
  for (const name of ["chain", "core", "db"]) {
    await writeAt(join(repo, "packages", name, "src", "nested", "index.ts"), EARLIER);
    await writeAt(join(repo, "packages", name, "dist", "index.js"), LATER);
  }
  await writeFile(join(repo, "index.html"), "<h1>game</h1>");
  return repo;
}

it("passes packages built after their sources last changed", async () => {
  expect(stalePackagesProblem(await repository())).toBeNull();
});

it("names each package built before a source file changed, or never built, with the command that rebuilds them", async () => {
  const repo = await repository();
  await writeAt(join(repo, "packages/core/src/nested/deeper/rules.ts"), new Date("2026-12-01T13:00:00Z"));
  await rm(join(repo, "packages/chain/dist"), { recursive: true });
  await writeAt(join(repo, "packages/db/src/index.ts"), new Date("2026-12-01T13:00:00Z"));

  expect(stalePackagesProblem(repo)).toBe(
    `Workspace packages built before their sources last changed: chain, core. Run ${REBUILD_PACKAGES} at the repository root, then start the dev server again.`,
  );
});

it("refuses to start the dev server on stale packages, and leaves a build alone", async () => {
  const repo = await repository();
  await writeAt(join(repo, "packages/core/src/index.ts"), new Date("2026-12-01T13:00:00Z"));
  const config = {
    root: repo,
    configFile: false as const,
    envFile: false,
    logLevel: "silent" as const,
    plugins: [refuseStalePackages(repo)],
  };

  await expect(createServer({ ...config, server: { watch: null } })).rejects.toThrow(REBUILD_PACKAGES);
  await expect(build({ ...config, build: { outDir: join(repo, "out"), write: false } })).resolves.toBeDefined();
});
