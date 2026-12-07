import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { GRAPHICS_QUALITIES } from "../src/three/graphics-preferences.ts";
import { buildClient, startClient } from "./client-playtest/client-server.mjs";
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

const DESKTOP = ["--viewport", "1920x1080"];

const scenario = (name, steps, playtestArgs = []) => ({ name, steps, playtestArgs });

const PLANS = {
  local: {
    iterations: 3,
    scenarios: [scenario("lab-game", "lab-perf-session"), scenario("biomes-lab", "biomes-lab-perf")],
  },
  device: { iterations: 3, scenarios: [] },
  "device-profile": { iterations: 1, scenarios: [], profileEntry: true },
  "device-layers": { iterations: 3, scenarios: [], labScenarios: ["ethereal-depths", "deep-grown"] },
  "device-chat": { iterations: 3, scenarios: [], labScenarios: ["busy-chat"] },
  "lab-map": { iterations: 3, scenarios: [scenario("lab-game", "lab-perf-session")] },
  "frame-budget": {
    iterations: 3,
    scenarios: ["webgpu-auto", "webgpu-force-webgl"].flatMap((mode) => [
      scenario(`actions-${mode}`, "frame-budget", ["--renderer-modes", mode]),
      scenario(`census-${mode}`, "frame-census", ["--renderer-modes", mode, "--iterations", "1"]),
      scenario(`day-turn-${mode}`, "lab-day-turn", ["--renderer-modes", mode]),
    ]),
  },
  "frame-census": {
    iterations: 3,
    scenarios: ["webgpu-auto", "webgpu-force-webgl"].map((mode) =>
      scenario(`census-${mode}`, "frame-census", ["--renderer-modes", mode]),
    ),
  },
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

export function readBenchmarkOptions(argv, callerDir = process.cwd(), env = process.env) {
  const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index === -1 ? fallback : argv[index + 1];
  };
  const plan = option("--plan", null);
  if (!PLANS[plan]) throw new Error(`--plan takes ${Object.keys(PLANS).join(", ")}, not "${plan}"`);
  return {
    plan,
    baseUrl: option("--base-url", null),
    iterations: option("--iterations", String(PLANS[plan].iterations)),
    outRoot: resolve(callerDir, option("--out", join(REPO_ROOT, ".context/perf-bench"))),
    port: Number(option("--port", String(DEFAULT_PORT))),
    cdpUrl: option("--cdp", env.PLAYTEST_CDP ?? null),
    heapMinutes: Number(option("--heap-minutes", "10")),
    games: option("--games", null)?.split(",") ?? null,
    awayMinutes: (option("--away-minutes", null)?.split(",") ?? []).map(Number),
    graphics: seededGraphicsChoice(option("--graphics", null), option("--shadows", null)),
    labStills: option("--lab-stills", null)?.split(",") ?? [],
    coldLinks: shaderCacheOff(option("--shader-cache", null)),
    forwarded: forwardedArguments(argv),
  };
}

const OWN_OPTIONS = new Set([
  "--plan",
  "--base-url",
  "--iterations",
  "--out",
  "--port",
  "--cdp",
  "--heap-minutes",
  "--games",
  "--away-minutes",
  "--graphics",
  "--shadows",
  "--lab-stills",
  "--shader-cache",
]);

function seededGraphicsChoice(quality, shadows) {
  if (quality !== null && !GRAPHICS_QUALITIES.includes(quality))
    throw new Error(`--graphics takes ${GRAPHICS_QUALITIES.join(", ")}, not "${quality}"`);
  if (shadows !== null && !["on", "off"].includes(shadows))
    throw new Error(`--shadows takes on or off, not "${shadows}"`);
  if (shadows !== null && quality === null) throw new Error("--shadows is seeded with a quality: give --graphics too");
  return quality === null ? null : { quality, shadows: shadows !== "off" };
}

function shaderCacheOff(choice) {
  if (choice !== null && !["on", "off"].includes(choice))
    throw new Error(`--shader-cache takes on or off, not "${choice}"`);
  return choice === "off";
}

function forwardedArguments(argv) {
  const forwarded = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (OWN_OPTIONS.has(argv[index])) index += 1;
    else forwarded.push(argv[index]);
  }
  return forwarded;
}

export function planPasses({ plan }) {
  return PLANS[plan].scenarios.map(({ name, steps, playtestArgs }) => ({ name, scenario: name, steps, playtestArgs }));
}

async function main(argv) {
  const owner = createRunOwner();
  installCancellation(owner);
  const options = readBenchmarkOptions(argv, process.env.INIT_CWD ?? process.cwd());
  const benchDir = allocateRunDirectory(options.outRoot, `bench-${options.plan}`);
  const startedAt = new Date().toISOString();
  const passes = [];
  const record = (pass) => {
    passes.push(pass);
    writeBenchmark({ benchDir, options, passes, startedAt });
  };
  try {
    if (options.plan.startsWith("device")) await runOnTheDevice({ owner, benchDir, options, record });
    else await runPlaytestPasses({ owner, benchDir, options, record });
  } finally {
    await owner.releaseAll();
    console.log(`${writeBenchmark({ benchDir, options, passes, startedAt })}\n\n${benchDir}`);
  }
  process.exitCode = passes.every((pass) => pass.exitCode === 0) ? 0 : 1;
}

const runOnTheDevice = async ({ owner, benchDir, options, record }) =>
  runDevicePasses({
    owner,
    record,
    benchDir,
    cdpUrl: options.cdpUrl,
    baseUrl: options.baseUrl ?? "https://play.dev-realms.party",
    iterations: Number(options.iterations),
    heapMinutes: options.heapMinutes,
    games: options.games,
    awayMinutes: options.awayMinutes,
    labScenarios: PLANS[options.plan].labScenarios ?? null,
    profileEntry: PLANS[options.plan].profileEntry === true,
    graphics: options.graphics,
    labStills: options.labStills,
    coldLinks: options.coldLinks,
    distDir: options.forwarded.includes("--client-at-origin") ? await buildClient({ owner, runDir: benchDir }) : null,
  });

async function runPlaytestPasses({ owner, benchDir, options, record }) {
  const baseUrl = options.baseUrl ?? (await startClient({ owner, port: options.port, runDir: benchDir })).baseUrl;
  for (const pass of planPasses(options)) {
    owner.throwIfCancelled();
    record(await runPass({ owner, pass, baseUrl, benchDir, options }));
  }
}

async function runPass({ owner, pass, baseUrl, benchDir, options }) {
  const out = join(benchDir, pass.name);
  const exitCode = await runPlaytest(owner, [
    PLAYTEST,
    "--steps",
    pass.steps,
    ...pass.playtestArgs,
    ...options.forwarded,
    ...(givesRendererModes(pass, options) ? [] : ["--renderer-modes", "webgpu-auto"]),
    "--iterations",
    options.iterations,
    "--base-url",
    baseUrl,
    "--out",
    out,
    ...(options.forwarded.includes("--viewport") ? [] : DESKTOP),
    ...(options.cdpUrl ? ["--cdp", options.cdpUrl] : []),
  ]);
  const [runName] = existsSync(out) ? readdirSync(out) : [];
  const runDir = runName ? join(out, runName) : null;
  const iterations = runDir ? readPassTranscripts(runDir).map(measureIteration) : [];
  return { ...pass, runDir, exitCode, iterations, summary: summarizePass(iterations) };
}

const givesRendererModes = (pass, options) => [...pass.playtestArgs, ...options.forwarded].includes("--renderer-modes");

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
    ...passes.map((pass) => (options.plan.startsWith("device") ? formatDevicePass(pass) : formatPassTable(pass))),
  ].join("\n\n");
  writeFileSync(join(benchDir, "benchmark.txt"), `${table}\n`);
  return table;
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
