import react from "@vitejs/plugin-react";
import { globSync, readFileSync } from "node:fs";
import path from "path";
import wasm from "vite-plugin-wasm";
import { defineConfig } from "vitest/config";
import { resolveRendererViteAliases } from "./build/renderer-vite-config";
import { ASSET_CHECK_FILES } from "./vitest.assets.files";
import { FileTimeBudget } from "./scripts/vitest-file-budget.mjs";
import { SceneReachBudget } from "./scripts/vitest-scene-budget.mjs";
import { realEngineTests } from "../../tooling/vitest/real-engine-tests";

/** Every client test file's setup, whatever pool runs it. */
export const CLIENT_TEST_SETUP = [
  "../../tooling/vitest/wait-budget.ts",
  "./src/setupTests.ts",
  "./src/test-isolation/own-machine-only.setup.ts",
  "./src/test-isolation/page-timers.setup.ts",
  "./src/test-isolation/react-roots.setup.ts",
];

const NODE_TEST_FILES = [
  "src/three/**/*.test.ts",
  "src/three/**/__tests__/*.test.ts",
  "build/**/*.test.ts",
  "scripts/**/*.test.mjs",
];

const PAGE_TEST_FILES = [
  "build/opening-mist.test.ts",
  "src/three/map-finish.test.ts",
  "src/three/ui/**/*.test.ts",
  "src/three/game-ui/*.test.ts",
  "src/three/world-words.test.ts",
  "src/three/scenes/worldmap-order-tip.test.ts",
  "src/three/managers/hover-label-manager.test.ts",
  "src/three/map-plates/count-press.test.ts",
  "src/three/map-plates/map-plate-layer.test.ts",
  "src/three/launcher/*.test.ts",
  "src/three/managers/army-manager.defeated.test.ts",
  "src/three/managers/army-manager.arrivals.test.ts",
  "src/three/managers/structure-manager.view.test.ts",
  "src/three/scenes/worldmap-land-loading.test.ts",
  "src/three/scenes/hexception-village-life.test.ts",
  "src/three/utils/project-hex-east-edge.test.ts",
];

const testsAskingForAPage = () =>
  globSync(NODE_TEST_FILES, { cwd: __dirname }).filter((file) =>
    readFileSync(path.join(__dirname, file), "utf8").includes("@vitest-environment jsdom"),
  );

const inPool = <Pool extends "vmThreads" | "threads">(pool: Pool, files: string[]) =>
  files.map((file): [string, Pool] => [path.join(__dirname, file), pool]);

function workerCap(cap: string | undefined) {
  return cap ? { maxWorkers: Number(cap), minWorkers: 1 } : {};
}

export default defineConfig({
  plugins: [react(), wasm(), realEngineTests()],
  json: { stringify: true },
  test: {
    // The asset and CLI checks run through vitest.assets.config.ts (`pnpm verify:assets`) where the artefacts
    // they check are produced; the PR gate stays a behaviour suite.
    exclude: ["**/node_modules/**", "**/dist/**", ...ASSET_CHECK_FILES],
    env: {},
    globals: true,
    // The shared machine caps test workers with VITEST_MAX_WORKERS, which vitest 2 does not read (only
    // VITEST_MAX_FORKS/THREADS), so local runs took every core but one. Unset, as on CI, vitest keeps its default.
    ...workerCap(process.env.VITEST_MAX_WORKERS),
    // Each file gets a fresh vm context in a long-lived worker instead of a fresh process: spawning a process,
    // loading vitest and building jsdom for each of ~940 files was most of the suite's time. A vm context keeps
    // what it loaded until the worker ends, so a worker past the limit is replaced (4 workers peaked at 10.6 GB
    // summed RSS without it, 6.8 GB with it).
    reporters: ["default", new FileTimeBudget(), new SceneReachBudget()],
    sequence: { shuffle: { files: false, tests: true }, seed: 1 },
    pool: "vmThreads",
    server: { deps: { inline: [/node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?three\//] } },
    poolMatchGlobs: [
      ...inPool("vmThreads", [...PAGE_TEST_FILES, ...testsAskingForAPage()]),
      ...inPool("threads", NODE_TEST_FILES),
    ],
    poolOptions: { vmThreads: { memoryLimit: "1GB" } },
    // A test's `window` is jsdom's own here, so jsdom's requestAnimationFrame no longer runs on the faked setTimeout:
    // frames advance with the fake clock only when faked by name.
    fakeTimers: {
      toFake: [
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
        "setImmediate",
        "clearImmediate",
        "Date",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ],
    },
    environment: "jsdom",
    environmentMatchGlobs: [
      ...PAGE_TEST_FILES.map((glob): [string, "jsdom"] => [glob, "jsdom"]),
      ...NODE_TEST_FILES.map((glob): [string, "node"] => [glob, "node"]),
    ],
    // The vm pool's file boundary comes after the common setup, which gives jsdom its performance timeline.
    setupFiles: [
      "./scripts/vitest-file-cpu.setup.mjs",
      ...CLIENT_TEST_SETUP,
      "./src/test-isolation/file-boundary.setup.ts",
    ],
    css: true,
  },
  resolve: {
    // react-router-dom names its ESM build only under Node's `module-sync` condition, which Vite 5 does not set, and
    // a vm context cannot load the CommonJS build it falls back to (that build requires an .mjs file).
    conditions: ["module-sync"],
    dedupe: ["three"],
    alias: [
      ...resolveRendererViteAliases(),
      ...Object.entries({
        "@/assets": path.resolve(__dirname, "./public/assets"),
        "@": path.resolve(__dirname, "./src"),
        "@bibliothecadao/eternum/automation": path.resolve(__dirname, "../../packages/core/src/automation/index.ts"),
        "@bibliothecadao/eternum/game-sync": path.resolve(__dirname, "../../packages/core/src/sync/index.ts"),
        "@bibliothecadao/eternum/game-client": path.resolve(__dirname, "../../packages/core/src/client/index.ts"),
        "@bibliothecadao/eternum/shard": path.resolve(__dirname, "../../packages/core/src/client/shard-reader.ts"),
        "@bibliothecadao/eternum/biome": path.resolve(__dirname, "../../packages/core/src/utils/biome/biome.ts"),
        "@bibliothecadao/eternum/troop-stamina": path.resolve(
          __dirname,
          "../../packages/core/src/managers/troop-stamina.ts",
        ),
        "@bibliothecadao/eternum/expeditions": path.resolve(__dirname, "../../packages/core/src/utils/expeditions.ts"),
        "@bibliothecadao/eternum/starknet-wallet-grant": path.resolve(
          __dirname,
          "../../packages/core/src/utils/starknet-wallet-grant.ts",
        ),
        "@bibliothecadao/eternum": path.resolve(__dirname, "../../packages/core/src/index.ts"),
        "@bibliothecadao/provider/errors": path.resolve(
          __dirname,
          "../../packages/provider/src/classify-transaction-error.ts",
        ),
        "@bibliothecadao/provider": path.resolve(__dirname, "../../packages/provider/src/index.ts"),
        "@bibliothecadao/types/terrain": path.resolve(__dirname, "../../packages/types/src/terrain.ts"),
        "@bibliothecadao/types": path.resolve(__dirname, "../../packages/types/src/index.ts"),
      }).map(([find, replacement]) => ({ find, replacement })),
    ],
  },
});
