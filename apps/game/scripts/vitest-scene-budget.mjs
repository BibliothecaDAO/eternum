import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { importedAtOnce, importsOf, named, pathTo, reachOf } from "./vitest-module-graph.mjs";

const BASELINE = fileURLToPath(new URL("./scene-reach-baseline.json", import.meta.url));
const SCENE_FOLDERS = ["src/three/", "build/", "scripts/"];

const isThreeModule = (mod) => (mod.id ?? "").includes("/node_modules/three/");

const isPageTest = (file) => !SCENE_FOLDERS.some((folder) => file.startsWith(folder));

const isTestFile = (mod) => /\.test\.[jt]sx?$/.test(mod.id ?? "");

const importedByTheRun = (mod) => (isTestFile(mod) ? importsOf(mod) : importedAtOnce(mod));

const readBaseline = () => new Set(JSON.parse(readFileSync(BASELINE, "utf8")));

function testsLoadingThree(files, graph) {
  const loading = new Map();
  for (const file of files) {
    const name = named(file.filepath);
    const mod = graph.getModuleById(file.filepath);
    if (!mod || !isPageTest(name)) continue;
    if ([...reachOf(mod, importedByTheRun)].some(isThreeModule)) loading.set(name, mod);
  }
  return loading;
}

function writeLowerBaseline(baseline, ran, loading) {
  const kept = [...baseline].filter((file) => !ran.has(file) || loading.has(file));
  writeFileSync(BASELINE, `${JSON.stringify(kept.sort(), null, 2)}\n`);
  console.log(`scene reach baseline: ${baseline.size} -> ${kept.length} test files that load three.js`);
}

function reportNewcomers(newcomers) {
  console.error(
    `These tests of pages, hooks or configs now load three.js, the renderer, through the import chain shown:\n` +
      newcomers.map(([file, mod]) => `  ${pathTo(mod, isThreeModule, importedByTheRun).join(" -> ")}`).join("\n") +
      `\nMove the plain fact the page reads (a path, a colour, a reader of game facts) out of src/three, ` +
      `as MODE_MODEL_PATHS and biome-colors did.`,
  );
  process.exitCode = 1;
}

export class SceneReachBudget {
  onInit(ctx) {
    this.graph = ctx.server.moduleGraph;
  }

  onFinished(files = []) {
    const baseline = readBaseline();
    const loading = testsLoadingThree(files, this.graph);
    const newcomers = [...loading].filter(([file]) => !baseline.has(file));
    if (newcomers.length > 0) return reportNewcomers(newcomers);
    if (process.env.SCENE_REACH_BASELINE === "write")
      writeLowerBaseline(baseline, new Set(files.map((file) => named(file.filepath))), loading);
  }
}
