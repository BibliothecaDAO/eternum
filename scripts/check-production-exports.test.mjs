import assert from "node:assert/strict";
import { test } from "node:test";

import {
  exportsKnipCannotTrace,
  exportsOnlyTestsReach,
  filesGainingExports,
  packageExportsKnipCannotTrace,
} from "./check-production-exports.mjs";

test("counts each source file's exports that only tests reach, an app's or a package's, and a file only tests import as one, leaving out files with none, test support and tools", () => {
  const report = {
    files: [
      "apps/game/src/hooks/use-pending-orders.ts",
      "apps/game/src/three/scenes/worldmap-test-harness.ts",
      "apps/game/src/testing/frontier/deep-test-read.ts",
      "apps/game/src/ui/features/frontier/deep/deep-site-fixtures.ts",
      "apps/game/scripts/live-data/read.mjs",
      "apps/realms/server/fixtures/shard-world.ts",
      "apps/realms/server/workerd-harness.ts",
      "apps/realms/scripts/rehearsal.ts",
      "packages/provider/scripts/contract-refusals.mjs",
    ],
    issues: [
      { file: "apps/game/src/b.ts", exports: [{ name: "helper" }, { name: "SIZE" }], types: [] },
      { file: "apps/game/src/a.ts", exports: [{ name: "only" }], types: [] },
      { file: "apps/game/src/c.ts", exports: [], types: [{ name: "Shape" }] },
      { file: "apps/game/scripts/tool.mjs", exports: [{ name: "run" }], types: [] },
      { file: "apps/realms/server/shop.ts", exports: [{ name: "readOnlyByTests" }], types: [] },
      { file: "apps/value-relay/src/relay.ts", exports: [{ name: "alsoOnlyByTests" }], types: [] },
      { file: "packages/core/src/shared.ts", exports: [{ name: "packageOnlyByTests" }], types: [] },
    ],
  };
  assert.deepEqual(exportsOnlyTestsReach(report), {
    "apps/game/src/a.ts": 1,
    "apps/game/src/b.ts": 2,
    "apps/game/src/hooks/use-pending-orders.ts": 1,
    "apps/realms/server/shop.ts": 1,
    "apps/value-relay/src/relay.ts": 1,
    "packages/core/src/shared.ts": 1,
  });
});

test("refuses a file that gains such an export, and a new file that has one, but not one that loses some", () => {
  const baseline = { "apps/game/src/a.ts": 2, "apps/game/src/b.ts": 1 };
  const counts = { "apps/game/src/a.ts": 1, "apps/game/src/b.ts": 2, "apps/game/src/new.ts": 1 };
  assert.deepEqual(filesGainingExports(counts, baseline), ["apps/game/src/b.ts", "apps/game/src/new.ts"]);
  assert.deepEqual(filesGainingExports({ "apps/game/src/a.ts": 2 }, baseline), []);
});

test("finds a package's built runtime exports knip cannot trace to their source, while its tsconfig names no outDir they are built into", () => {
  const exports = {
    ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
    "./account": { import: "./dist/account.js" },
    "./guard": "./guard.js",
  };
  const tracked = new Set(["guard.js", "src/index.ts", "src/account.ts"]);
  assert.deepEqual(exportsKnipCannotTrace({ exports, outDir: undefined, tracked }), [
    "dist/index.js",
    "dist/account.js",
  ]);
  assert.deepEqual(exportsKnipCannotTrace({ exports, outDir: "./dist", tracked }), []);
  assert.deepEqual(
    exportsKnipCannotTrace({
      exports: { ".": { types: "./dist/index.d.ts", default: "./src/index.ts" } },
      outDir: undefined,
      tracked,
    }),
    [],
  );
});

test("every package the check holds lets knip trace its exports to their source", () => {
  assert.deepEqual(packageExportsKnipCannotTrace(), []);
});
