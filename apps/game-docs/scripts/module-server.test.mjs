import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import fg from "fast-glob";

import { createModuleServer } from "../module-server.mjs";

const app = fileURLToPath(new URL("..", import.meta.url));

test("a module server loads a page's module without watching a file", async () => {
  const server = await createModuleServer();
  try {
    const { docsDir } = await server.ssrLoadModule(join(app, "paths.ts"));
    assert.equal(docsDir, join(app, "docs"));
    assert.deepEqual(server.watcher.getWatched(), {});
    assert.ok(!process.getActiveResourcesInfo().includes("FSEventWrap"));
  } finally {
    await server.close();
  }
});

test("the docs start Vite through the module server alone", () => {
  const starters = fg
    .sync(["*.{mjs,ts}", "scripts/*.mjs", "docs/**/*.{ts,tsx}"], { cwd: app })
    .filter((file) => /\bcreateServer\b[^;]*(from|import\()\s*"vite"/.test(readFileSync(join(app, file), "utf8")));
  assert.deepEqual(starters, ["module-server.mjs"]);
});
