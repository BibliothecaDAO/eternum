import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { startClient } from "./client-playtest/client-server.mjs";
import { FIRST_WIN_SETS } from "./client-playtest/steps/first-win.mjs";
import { freeMemoryMb } from "./client-playtest/free-memory.mjs";
import { startLabApi } from "./client-playtest/lab-api.mjs";
import { createRunOwner } from "./client-playtest/run-owner.mjs";
import { STEP_SETS } from "./client-playtest/steps.mjs";
import { allocateRunDirectory } from "./run-client-playtest.mjs";
import { verifyPwaBuild } from "./verify-pwa-build.mjs";

const WEBGL = "webgpu-force-webgl";
const WEBGPU = "webgpu-auto";
const DESKTOP = "1920x1080";
const LAPTOP = "1440x900";
const PHONE = "390x844";
const NARROW_PHONE = "384x832";

export const MOST_LANDING_PLAYS = 16;

export const LANDING_PLAYS = [
  { scenario: "lab-first-ten", viewport: LAPTOP },
  { scenario: "lab-first-ten", viewport: PHONE },
  { scenario: "lab-actions-oath-pick", viewport: PHONE },
  { scenario: "lab-oath-decline", viewport: PHONE },
  { scenario: "lab-oath-slots", viewport: PHONE },
  { scenario: "lab-oath-battle-target", viewport: DESKTOP },
  { scenario: "lab-supply-post", viewport: DESKTOP },
  { scenario: "lab-veil-boss", viewport: PHONE },
  { scenario: "lab-army-keys", viewport: PHONE },
  { scenario: "lab-deep-army-battle", viewport: PHONE },
  { scenario: "lab-way-down", viewport: PHONE },
  { scenario: "lab-rings-surface", viewport: LAPTOP, rendererMode: WEBGPU },
  { scenario: "lab-cosmetics", viewport: PHONE },
  { scenario: "lab-low-budget", viewport: PHONE, rendererMode: WEBGPU },
  { scenario: "lab-low-floor", viewport: PHONE },
  { scenario: "lab-translated", viewport: LAPTOP },
];

const VIEWPORTS = [DESKTOP, PHONE];
const SCENARIO_VIEWPORTS = {
  "lab-day-watch": [LAPTOP, PHONE],
  "lab-day-turn": [LAPTOP, PHONE],
  ...Object.fromEntries(Object.keys(FIRST_WIN_SETS).map((scenario) => [scenario, [LAPTOP, PHONE]])),
  "lab-first-ten": [LAPTOP, PHONE],
  "lab-beasts": [LAPTOP, PHONE],
  "lab-actions-oath-pick": [LAPTOP, PHONE],
  "lab-actions-refills": [LAPTOP, PHONE],
  "lab-deep-army-battle": [DESKTOP, PHONE, "360x740"],
  "lab-camp-fight": [DESKTOP, PHONE, "360x740"],
  "lab-relic-forecasts": [DESKTOP, PHONE, "360x740"],
  "lab-army-keys": [LAPTOP, PHONE],
  "lab-cosmetics": [LAPTOP, PHONE],
  "lab-low-budget": [PHONE],
  "lab-low-floor": [PHONE],
  "lab-meadow": [LAPTOP, PHONE],
  "lab-pet-win": [LAPTOP, PHONE],
  "lab-nature-places": [LAPTOP, PHONE],
  "lab-fishing": [LAPTOP, PHONE],
  "lab-fishing-swap": [LAPTOP, PHONE],
  "lab-deep-take": [LAPTOP, NARROW_PHONE],
  "lab-rings-surface": [LAPTOP, NARROW_PHONE],
  "lab-rings-veil": [LAPTOP, NARROW_PHONE],
  "lab-rings-hollow": [LAPTOP, NARROW_PHONE],
  "lab-realm-world": [LAPTOP, PHONE],
  "lab-hud-sheets": ["360x800", PHONE, "768x1024"],
  "lab-share-cards": [DESKTOP],
  "lab-translated": [LAPTOP],
  "lab-round-trips": [LAPTOP, PHONE],
  "lab-way-down": [LAPTOP, PHONE],
};
const WEBGPU_SCENARIOS = ["lab-high-ground", "lab-low-budget", "lab-rings-surface", "lab-round-trips"];

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const RUNNER = join(SCRIPTS_DIR, "run-client-playtest.mjs");
const DEFAULT_OUT = resolve(SCRIPTS_DIR, "../../../.context/playtest");
const STOP_GRACE_MS = 5_000;
const CORES_PER_RUN = 2;
const SCENE_MEMORY_MB = 1_500;

export const defaultWidth = (cores = availableParallelism()) => Math.max(1, Math.floor(cores / CORES_PER_RUN));

export function readLandingOptions(argv, callerDir = process.cwd()) {
  const named = [];
  let outRoot = DEFAULT_OUT;
  let width = defaultWidth();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--out") outRoot = resolve(callerDir, argv[++index]);
    else if (argument === "--width") width = Number(argv[++index]);
    else if (argument.startsWith("--"))
      throw new Error(`playtest:landing takes scenario names, --out and --width, not ${argument}`);
    else named.push(argument);
  }
  if (!Number.isInteger(width) || width < 1) throw new Error("--width must be a whole number of runs, at least 1");
  const unknown = named.filter((scenario) => !STEP_SETS[scenario]);
  if (unknown.length > 0) throw new Error(`no playtest step list is named ${unknown.join(", ")}`);
  return { plays: named.length > 0 ? named.flatMap(playsOf) : LANDING_PLAYS, outRoot, width };
}

const playsOf = (scenario) =>
  [WEBGL, ...(WEBGPU_SCENARIOS.includes(scenario) ? [WEBGPU] : [])].flatMap((rendererMode) =>
    (SCENARIO_VIEWPORTS[scenario] ?? VIEWPORTS).map((viewport) => ({ scenario, viewport, rendererMode })),
  );

export const landingRuns = (plays, runDir) =>
  plays.map(({ scenario, viewport, rendererMode = WEBGL }) => ({
    scenario,
    viewport,
    rendererMode,
    out: join(runDir, rendererMode === WEBGPU ? `${scenario}-webgpu` : scenario, viewport),
  }));

export const runsAtOnce = (width, roomMb) => Math.max(1, Math.min(width, Math.floor(roomMb / SCENE_MEMORY_MB)));

const nameRun = ({ scenario, viewport, rendererMode }) =>
  `${scenario} at ${viewport}${rendererMode === WEBGPU ? " on WebGPU" : ""}`;

const playOnce = (play, run) =>
  Promise.resolve()
    .then(() => play(run))
    .catch((error) => {
      console.error(`${nameRun(run)} did not play: ${error.message}`);
      return 1;
    });

export async function playEach(runs, width, play, shouldStop = () => false) {
  const verdicts = [];
  const waiting = [...runs.entries()];
  const playInTurn = async () => {
    while (waiting.length > 0 && !shouldStop()) {
      const [index, run] = waiting.shift();
      verdicts[index] = { ...run, status: await playOnce(play, run) };
    }
  };
  await Promise.all(Array.from({ length: width }, playInTurn));
  return verdicts.filter(Boolean);
}

export function judgeLanding(verdicts, unansweredReads = []) {
  const failed = verdicts.filter(({ status }) => status !== 0);
  const failures = [
    ...failed.map((run) => `${nameRun(run)} (exit ${run.status})`),
    ...unansweredReads.map((read) => `a lab page asked for ${read}, which client-playtest/lab-api.mjs does not answer`),
  ];
  return { failures, status: failures.length === 0 ? 0 : 1 };
}

function buildRunArgs(baseUrl, { scenario, viewport, rendererMode, out }) {
  const playOnce = ["--iterations", "1", "--renderer-modes", rendererMode];
  return [RUNNER, "--base-url", baseUrl, "--steps", scenario, "--viewport", viewport, ...playOnce, "--out", out];
}

async function main(argv) {
  const options = readLandingOptions(argv, process.env.INIT_CWD ?? process.cwd());
  const owner = createRunOwner();
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => owner.cancel(signal));
  const runDir = allocateRunDirectory(options.outRoot, "landing");
  let verdicts = [];
  let stopped = null;
  let unansweredReads = [];
  let roomMb = null;
  let width = null;
  try {
    const api = await startLabApi(owner);
    const client = await startClient({ owner, runDir, apiOrigin: api.origin });
    await requireInstallableApp(client.distDir);
    const play = (run) => playRun({ owner, run, args: buildRunArgs(client.baseUrl, run), proxy: api.origin });
    roomMb = freeMemoryMb();
    width = runsAtOnce(options.width, roomMb);
    console.log(`${roomMb} MB of memory free for the runs, ${width} at once`);
    verdicts = await playEach(landingRuns(options.plays, runDir), width, play, () => owner.cancelledBy);
    unansweredReads = [...api.unanswered];
    owner.throwIfCancelled();
  } catch (error) {
    stopped = error.message;
  } finally {
    await owner.releaseAll();
  }
  writeLandingVerdict({ width, roomMb, runDir, stopped, verdicts, unansweredReads });
}

async function requireInstallableApp(distDir) {
  const { failures } = await verifyPwaBuild(distDir);
  if (failures.length > 0) throw new Error(`the installed app's files: ${failures.join("; ")}`);
}

function playRun({ owner, run, args, proxy }) {
  const { out } = run;
  mkdirSync(out, { recursive: true });
  const log = openSync(join(out, "run.log"), "w");
  const startedAt = Date.now();
  const child = spawn(process.execPath, args, {
    env: { ...process.env, AGENT_BROWSER_PROXY: proxy },
    stdio: ["ignore", log, log],
  });
  closeSync(log);
  const exited = new Promise((resolveExit) => child.once("exit", (code) => resolveExit(code ?? 1))).then((status) => {
    console.log(`${nameRun(run)}: exit ${status} in ${Math.round((Date.now() - startedAt) / 1000)} s`);
    return status;
  });
  const stop = () => {
    if (child.exitCode !== null || child.signalCode !== null) return exited;
    const grace = AbortSignal.timeout(STOP_GRACE_MS);
    const kill = () => child.kill("SIGKILL");
    grace.addEventListener("abort", kill, { once: true });
    child.kill("SIGTERM");
    return exited.finally(() => grace.removeEventListener("abort", kill));
  };
  const release = owner.adopt(`playtest ${nameRun(run)}`, stop);
  const withdraw = owner.onCancel(() => void stop());
  return exited.finally(() => {
    withdraw();
    void release();
  });
}

function writeLandingVerdict({ width, roomMb, runDir, stopped, verdicts, unansweredReads }) {
  const judged = judgeLanding(verdicts, unansweredReads);
  const failures = stopped ? [`stopped: ${stopped}`, ...judged.failures] : judged.failures;
  const status = stopped ? 1 : judged.status;
  const verdict = {
    width,
    roomMb,
    verdicts,
    failures,
    status,
  };
  writeFileSync(join(runDir, "verdicts.json"), `${JSON.stringify(verdict, null, 2)}\n`);
  console.log(JSON.stringify({ runDir, ok: status === 0, failures }, null, 2));
  process.exitCode = status;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
