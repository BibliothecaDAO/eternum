import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { startClient } from "./client-playtest/client-server.mjs";
import {
  formatPassTable,
  measureIteration,
  readPassTranscripts,
  summarizePass,
} from "./client-playtest/perf-report.mjs";
import { createRunOwner } from "./client-playtest/run-owner.mjs";
import { formatDevicePass, runDevicePasses } from "./client-playtest/device-bench.mjs";
import { allocateRunDirectory } from "./run-client-playtest.mjs";

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPTS_DIR, "../../..");
const PLAYTEST = join(SCRIPTS_DIR, "run-client-playtest.mjs");
const DEFAULT_PORT = 4196;
const LONG_SESSION_MINUTES = 180;

const SHAPES = {
  desktop: ["--viewport", "1920x1080"],
  phone: [
    "--viewport",
    "390x844",
    "--device-scale",
    "3",
    "--cpu-throttle",
    "4",
    "--gpu",
    "low-power",
    "--network",
    "9,170",
  ],
  "low-end": [
    "--viewport",
    "360x740",
    "--device-scale",
    "2",
    "--cpu-throttle",
    "6",
    "--gpu",
    "low-power",
    "--network",
    "9,170",
  ],
};

const scenario = (name, steps, playtestArgs = []) => ({ name, steps, playtestArgs });

const PLANS = {
  local: {
    iterations: 3,
    scenarios: [
      scenario("lab-game", "lab-perf-session"),
      scenario("terrain-lab", "terrain-lab-perf"),
      scenario("terrain-lab-dressed", "terrain-lab-dressed-perf"),
    ],
  },
  device: { iterations: 3, scenarios: [] },
  "lab-map": { iterations: 3, scenarios: [scenario("lab-game", "lab-perf-session")] },
  dev: {
    iterations: 3,
    scenarios: [
      scenario("live-map", "player-perf-session"),
      scenario("live-map-pwa", "player-perf-session", ["--channel", "pwa"]),
    ],
  },
  equip: { iterations: 3, scenarios: [scenario("cosmetics-equip", "cosmetics-equip")] },
  resume: { iterations: 3, scenarios: [scenario("resume", "resume")] },
  "resume-long": { iterations: 1, scenarios: [scenario("resume-long", "resume-long")] },
  "other-tab": { iterations: 3, scenarios: [scenario("other-tab", "other-tab")] },
  "other-device": { iterations: 3, scenarios: [scenario("other-device", "other-device", ["--other-device"])] },
  "long-session": {
    iterations: 1,
    scenarios: [scenario("live-map-long", "perf-session", ["--session-minutes", String(LONG_SESSION_MINUTES)])],
  },
  "reload-watch": { iterations: 1, scenarios: [scenario("live-map-watch", "reload-watch")] },
  "lab-reload-watch": { iterations: 1, scenarios: [scenario("lab-game-watch", "lab-reload-watch")] },
};

export function readBenchmarkOptions(argv, callerDir = process.cwd()) {
  const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index === -1 ? fallback : argv[index + 1];
  };
  const plan = option("--plan", null);
  if (!PLANS[plan]) throw new Error(`--plan takes ${Object.keys(PLANS).join(", ")}, not "${plan}"`);
  const shapes = option("--shapes", Object.keys(SHAPES).join(",")).split(",");
  const unknownShapes = shapes.filter((shape) => !SHAPES[shape]);
  if (unknownShapes.length) throw new Error(`--shapes takes ${Object.keys(SHAPES).join(", ")}, not "${unknownShapes}"`);
  return {
    plan,
    shapes,
    baseUrl: option("--base-url", null),
    iterations: option("--iterations", String(PLANS[plan].iterations)),
    outRoot: resolve(callerDir, option("--out", join(REPO_ROOT, ".context/perf-bench"))),
    port: Number(option("--port", String(DEFAULT_PORT))),
    cdpUrl: option("--cdp", null),
    heapMinutes: Number(option("--heap-minutes", "10")),
    forwarded: forwardedArguments(argv),
  };
}

const OWN_OPTIONS = new Set([
  "--plan",
  "--shapes",
  "--base-url",
  "--iterations",
  "--out",
  "--port",
  "--cdp",
  "--heap-minutes",
]);

function forwardedArguments(argv) {
  const forwarded = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (OWN_OPTIONS.has(argv[index])) index += 1;
    else forwarded.push(argv[index]);
  }
  return forwarded;
}

export function planPasses({ plan, shapes }) {
  return PLANS[plan].scenarios.flatMap(({ name, steps, playtestArgs }) =>
    shapes.map((shape) => ({ name: `${name}-${shape}`, scenario: name, shape, steps, playtestArgs })),
  );
}

async function main(argv) {
  const owner = createRunOwner();
  installCancellation(owner);
  const options = readBenchmarkOptions(argv, process.env.INIT_CWD ?? process.cwd());
  const benchDir = allocateRunDirectory(options.outRoot, `bench-${options.plan}`);
  const startedAt = new Date().toISOString();
  const passes = [];
  try {
    if (options.plan === "device") passes.push(...(await runOnTheDevice(options)));
    else passes.push(...(await runPlaytestPasses({ owner, benchDir, options })));
  } finally {
    await owner.releaseAll();
    writeBenchmark({ benchDir, options, passes, startedAt });
  }
  process.exitCode = passes.every((pass) => pass.exitCode === 0) ? 0 : 1;
}

const runOnTheDevice = (options) =>
  runDevicePasses({
    cdpUrl: options.cdpUrl,
    baseUrl: options.baseUrl ?? "https://play.dev-realms.party",
    iterations: Number(options.iterations),
    heapMinutes: options.heapMinutes,
  });

async function runPlaytestPasses({ owner, benchDir, options }) {
  const baseUrl = options.baseUrl ?? (await startClient({ owner, port: options.port, runDir: benchDir })).baseUrl;
  const passes = [];
  for (const pass of planPasses(options)) {
    owner.throwIfCancelled();
    passes.push(await runPass({ owner, pass, baseUrl, benchDir, options }));
  }
  return passes;
}

async function runPass({ owner, pass, baseUrl, benchDir, options }) {
  const out = join(benchDir, pass.name);
  const exitCode = await runPlaytest(owner, [
    PLAYTEST,
    "--steps",
    pass.steps,
    "--iterations",
    options.iterations,
    "--renderer-modes",
    "webgpu-auto",
    "--base-url",
    baseUrl,
    "--out",
    out,
    ...SHAPES[pass.shape],
    ...pass.playtestArgs,
    ...options.forwarded,
  ]);
  const [runName] = existsSync(out) ? readdirSync(out) : [];
  const runDir = runName ? join(out, runName) : null;
  const iterations = runDir ? readPassTranscripts(runDir).map(measureIteration) : [];
  return { ...pass, runDir, exitCode, iterations, summary: summarizePass(iterations) };
}

function runPlaytest(owner, args) {
  const child = spawn(process.execPath, args, { cwd: SCRIPTS_DIR, stdio: "inherit" });
  const withdraw = owner.onCancel(() => child.kill("SIGTERM"));
  return new Promise((resolveExit) =>
    child.once("exit", (code, signal) => {
      withdraw();
      resolveExit(code ?? (signal ? 128 : 1));
    }),
  );
}

function writeBenchmark({ benchDir, options, passes, startedAt }) {
  const benchmark = {
    plan: options.plan,
    source: describeSource(),
    startedAt,
    finishedAt: new Date().toISOString(),
    passes,
  };
  writeFileSync(join(benchDir, "benchmark.json"), `${JSON.stringify(benchmark, null, 2)}\n`);
  const table = [
    `benchmark ${options.plan} on ${benchmark.source.commit} (${startedAt}); values are median [min-max] n=runs`,
    ...passes.map((pass) => (options.plan === "device" ? formatDevicePass(pass) : formatPassTable(pass))),
  ].join("\n\n");
  writeFileSync(join(benchDir, "benchmark.txt"), `${table}\n`);
  console.log(`${table}\n\n${benchDir}`);
}

function describeSource() {
  const git = (...args) => spawnSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).stdout.trim();
  return { commit: git("rev-parse", "HEAD"), changed: git("status", "--porcelain").split("\n").filter(Boolean) };
}

function installCancellation(owner) {
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => owner.cancel(signal));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
