import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const HEAVIEST = 30;
const ROOT = process.cwd();

const named = (id) => relative(ROOT, id.split("?")[0]);

const importsOf = (mod) => [...(mod.ssrImportedModules ?? []), ...(mod.importedModules ?? [])];

const reachOf = (start) => {
  const seen = new Set();
  const stack = [start];
  while (stack.length > 0) {
    const mod = stack.pop();
    if (!mod?.id || seen.has(mod)) continue;
    seen.add(mod);
    stack.push(...importsOf(mod));
  }
  return seen;
};

const bytesOf = (mod) => (mod.ssrTransformResult ?? mod.transformResult)?.code.length ?? 0;

const fileCost = (file, graph) => {
  const reach = graph.getModuleById(file.filepath) ? reachOf(graph.getModuleById(file.filepath)) : new Set();
  return {
    file: named(file.filepath),
    pool: file.pool,
    collect: Math.round(file.collectDuration ?? 0),
    setup: Math.round(file.setupDuration ?? 0),
    environment: Math.round(file.environmentLoad ?? 0),
    prepare: Math.round(file.prepareDuration ?? 0),
    tests: Math.round(file.result?.duration ?? 0),
    modules: reach.size,
    kilobytes: Math.round([...reach].reduce((sum, mod) => sum + bytesOf(mod), 0) / 1024),
    reach,
  };
};

const sharedCost = (costs) => {
  const byModule = new Map();
  for (const { reach } of costs)
    for (const mod of reach) {
      const entry = byModule.get(mod) ?? { module: named(mod.id), files: 0, kilobytes: bytesOf(mod) / 1024 };
      entry.files += 1;
      byModule.set(mod, entry);
    }
  return [...byModule.values()]
    .map((entry) => ({
      ...entry,
      evaluated: Math.round(entry.files * entry.kilobytes),
      kilobytes: Math.round(entry.kilobytes),
    }))
    .sort((a, b) => b.evaluated - a.evaluated);
};

const sum = (costs, key) => Math.round(costs.reduce((total, cost) => total + cost[key], 0) / 1000);

const printHeaviest = (costs, shared) => {
  console.log(
    `\nImport cost over ${costs.length} files (s, summed): collect ${sum(costs, "collect")}, setup ${sum(costs, "setup")}, environment ${sum(costs, "environment")}, prepare ${sum(costs, "prepare")}, tests ${sum(costs, "tests")}`,
  );
  console.log(`\nHeaviest ${HEAVIEST} files by collect (ms collect, modules, KB of code evaluated):`);
  for (const cost of costs.slice(0, HEAVIEST))
    console.log(
      `  ${String(cost.collect).padStart(6)} ${String(cost.modules).padStart(5)} ${String(cost.kilobytes).padStart(6)}  ${cost.file}`,
    );
  console.log(`\nModules by code evaluated across files (KB x files):`);
  for (const entry of shared.slice(0, HEAVIEST))
    console.log(
      `  ${String(entry.evaluated).padStart(8)} ${String(entry.files).padStart(5)} x ${String(entry.kilobytes).padStart(5)}  ${entry.module}`,
    );
};

export default class ImportCost {
  onInit(ctx) {
    this.graph = ctx.server.moduleGraph;
  }

  onFinished(files = []) {
    const costs = files.map((file) => fileCost(file, this.graph)).sort((a, b) => b.collect - a.collect);
    const shared = sharedCost(costs);
    printHeaviest(costs, shared);
    if (process.env.IMPORT_COST_OUT)
      writeFileSync(
        process.env.IMPORT_COST_OUT,
        `${JSON.stringify({ files: costs.map(({ reach, ...cost }) => cost), modules: shared }, null, 2)}\n`,
      );
  }
}

const runsAsCommand = process.argv[1] === fileURLToPath(import.meta.url);

if (runsAsCommand) {
  const reporter = `--reporter=./${relative(ROOT, fileURLToPath(import.meta.url))}`;
  spawn("node", ["./scripts/run-vitest.mjs", "--reporter=default", reporter, ...process.argv.slice(2)], {
    stdio: "inherit",
  }).on("exit", (code) => process.exit(code ?? 1));
}
