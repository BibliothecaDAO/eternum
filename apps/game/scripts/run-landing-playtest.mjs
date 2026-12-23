import { spawn } from "node:child_process";
import { closeSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { startClient } from "./client-playtest/client-server.mjs";
import { freeMemoryMb } from "./client-playtest/free-memory.mjs";
import { startLabApi } from "./client-playtest/lab-api.mjs";
import { createRunOwner } from "./client-playtest/run-owner.mjs";
import { STEP_SETS } from "./client-playtest/steps.mjs";
import { FIRST_WIN_SETS } from "./client-playtest/steps/first-win.mjs";
import { allocateRunDirectory } from "./run-client-playtest.mjs";
import { PANEL_SWEEP_VIEWPORTS, panelSweepParts } from "./run-panel-sweep.mjs";
import { verifyPwaBuild } from "./verify-pwa-build.mjs";

export const LANDING_SCENARIOS = [
  "lab-oath-vitriol",
  "lab-supply-post",
  "lab-veil-boss",
  "lab-scouts",
  "lab-town",
  "lab-oath-slots",
  "lab-actions-oath-pick",
  "lab-actions-oath-replace",
  "lab-actions-refills",
  "lab-oath-decline",
  "lab-oath-battle-target",
  "lab-deep-grown",
  "lab-deep-battle-target",
  "lab-deep-army-battle",
  "lab-realm-world",
  "lab-race",
  "lab-panels",
  "lab-cosmetics",
  "lab-hud-sheets",
  "lab-high-ground",
  "lab-nature-places",
  "lab-spire",
  "lab-ethereal-1",
  "lab-rings-surface",
  "lab-way-down",
  "lab-share-cards",
  "lab-translated",
];

const VIEWPORTS = ["1920x1080", "390x844"];
const SCENARIO_VIEWPORTS = {
  ...Object.fromEntries(Object.keys(FIRST_WIN_SETS).map((scenario) => [scenario, ["1440x900", "390x844"]])),
  "lab-beasts": ["1440x900", "390x844"],
  "lab-actions-oath-pick": ["1440x900", "390x844"],
  "lab-actions-refills": ["1440x900", "390x844"],
  "lab-cosmetics": ["1440x900", "390x844"],
  "lab-deep-take": ["1440x900", "384x832"],
  "lab-rings-surface": ["1440x900", "384x832"],
  "lab-rings-veil": ["1440x900", "384x832"],
  "lab-rings-hollow": ["1440x900", "384x832"],
  "lab-realm-world": ["1440x900", "390x844"],
  "lab-hud-sheets": ["360x800", "390x844", "768x1024"],
  "lab-share-cards": ["1920x1080"],
  "lab-translated": ["1440x900"],
  "lab-way-down": ["1440x900", "390x844"],
};
const WEBGL = "webgpu-force-webgl";
const WEBGPU = "webgpu-auto";
const WEBGPU_SCENARIOS = ["lab-high-ground", "lab-rings-surface"];
const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const RUNNER = join(SCRIPTS_DIR, "run-client-playtest.mjs");
const PANEL_SWEEP_RUNNER = join(SCRIPTS_DIR, "run-panel-sweep.mjs");
const PANEL_SWEEP = "panel-sweep";
const PANEL_SWEEP_PARTS = 2;
const DEFAULT_OUT = resolve(SCRIPTS_DIR, "../../../.context/playtest");
const STOP_GRACE_MS = 5_000;
const CORES_PER_RUN = 2;
const SWEEP_MEMORY_MB = 4_000;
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
  return { scenarios: named.length > 0 ? named : LANDING_SCENARIOS, outRoot, width };
}

const panelSweepRuns = (runDir) =>
  PANEL_SWEEP_VIEWPORTS.flatMap((viewport) =>
    panelSweepParts(PANEL_SWEEP_PARTS).map((panels, index) => ({
      scenario: `${PANEL_SWEEP} ${index + 1}/${PANEL_SWEEP_PARTS}`,
      viewport,
      panels,
      memoryMb: SWEEP_MEMORY_MB,
      out: join(runDir, PANEL_SWEEP, viewport, String(index + 1)),
    })),
  );

export const landingRuns = (scenarios, runDir) => [
  ...(scenarios === LANDING_SCENARIOS ? panelSweepRuns(runDir) : []),
  ...scenarios.flatMap((scenario) => scenarioRuns(scenario, WEBGL, join(runDir, scenario))),
  ...scenarios
    .filter((scenario) => WEBGPU_SCENARIOS.includes(scenario))
    .flatMap((scenario) => scenarioRuns(scenario, WEBGPU, join(runDir, `${scenario}-webgpu`))),
];

const scenarioRuns = (scenario, rendererMode, out) =>
  (SCENARIO_VIEWPORTS[scenario] ?? VIEWPORTS).map((viewport) => ({
    scenario,
    viewport,
    rendererMode,
    memoryMb: SCENE_MEMORY_MB,
    out: join(out, viewport),
  }));

const nameRun = ({ scenario, viewport, rendererMode }) =>
  `${scenario} at ${viewport}${rendererMode === WEBGPU ? " on WebGPU" : ""}`;

const playOnce = (play, run) =>
  Promise.resolve()
    .then(() => play(run))
    .catch((error) => {
      console.error(`${nameRun(run)} did not play: ${error.message}`);
      return 1;
    });

export async function playEach(runs, { width, roomMb }, play, shouldStop = () => false) {
  const verdicts = [];
  const playing = new Map();
  for (const [index, run] of runs.entries()) {
    while (!mayStart(run, [...playing.keys()], { width, roomMb })) await Promise.race(playing.values());
    if (shouldStop()) break;
    const played = playOnce(play, run).then((status) => {
      verdicts[index] = { ...run, status };
      playing.delete(run);
    });
    playing.set(run, played);
  }
  await Promise.all(playing.values());
  return verdicts.filter(Boolean);
}

function mayStart(run, playing, { width, roomMb }) {
  if (playing.length === 0) return true;
  const heldMb = playing.reduce((total, { memoryMb }) => total + memoryMb, 0);
  return playing.length < width && heldMb + run.memoryMb <= roomMb;
}

export function judgeLanding(verdicts, unansweredReads = []) {
  const failed = verdicts.filter(({ status }) => status !== 0);
  const failures = [
    ...failed.map((run) => `${nameRun(run)} (exit ${run.status})`),
    ...unansweredReads.map((read) => `a lab page asked for ${read}, which client-playtest/lab-api.mjs does not answer`),
  ];
  return { failures, status: failures.length === 0 ? 0 : 1 };
}

export function buildPanelSweepArgs(baseUrl, { viewport, panels, out }) {
  const where = ["--target", "local", "--base-url", baseUrl];
  return [PANEL_SWEEP_RUNNER, ...where, "--viewports", viewport, "--only", panels.join(","), "--out", out];
}

function buildScenarioArgs(baseUrl, { scenario, viewport, rendererMode, out }) {
  const playOnce = ["--iterations", "1", "--renderer-modes", rendererMode];
  return [RUNNER, "--base-url", baseUrl, "--steps", scenario, "--viewport", viewport, ...playOnce, "--out", out];
}

const buildRunArgs = (baseUrl, run) =>
  run.panels ? buildPanelSweepArgs(baseUrl, run) : buildScenarioArgs(baseUrl, run);

async function main(argv) {
  const options = readLandingOptions(argv, process.env.INIT_CWD ?? process.cwd());
  const owner = createRunOwner();
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => owner.cancel(signal));
  const runDir = allocateRunDirectory(options.outRoot, "landing");
  let verdicts = [];
  let stopped = null;
  let unansweredReads = [];
  let roomMb = null;
  try {
    const api = await startLabApi(owner);
    const client = await startClient({ owner, runDir, apiOrigin: api.origin });
    await requireInstallableApp(client.distDir);
    const play = (run) => playRun({ owner, run, args: buildRunArgs(client.baseUrl, run), proxy: api.origin });
    roomMb = freeMemoryMb();
    console.log(`${roomMb} MB of memory free for the runs, ${options.width} at once at most`);
    const runs = landingRuns(options.scenarios, runDir);
    verdicts = await playEach(runs, { width: options.width, roomMb }, play, () => owner.cancelledBy);
    unansweredReads = [...api.unanswered];
    owner.throwIfCancelled();
  } catch (error) {
    stopped = error.message;
  } finally {
    await owner.releaseAll();
  }
  writeLandingVerdict({ options, roomMb, runDir, stopped, verdicts, unansweredReads });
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

function writeLandingVerdict({ options, roomMb, runDir, stopped, verdicts, unansweredReads }) {
  const judged = judgeLanding(verdicts, unansweredReads);
  const failures = stopped ? [`stopped: ${stopped}`, ...judged.failures] : judged.failures;
  const status = stopped ? 1 : judged.status;
  const verdict = {
    scenarios: options.scenarios,
    viewports: VIEWPORTS,
    width: options.width,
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
