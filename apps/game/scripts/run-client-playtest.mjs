import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import https from "node:https";
import { availableParallelism, loadavg, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createBrowserSession,
  openPageDevTools,
  recordRpcSends,
  serveModelOverrides,
  setViewport,
  touchAtPhoneWidth,
  VIEWPORT,
} from "./client-playtest/browser-session.mjs";
import {
  APP_STORE_PAGE_EXPRESSION,
  appStorePageProblem,
  CHANNELS,
  launchUrlIn,
  presentAsChannel,
  presentAsSmallPhone,
} from "./client-playtest/channel.mjs";
import { clickToResultTable } from "./client-playtest/click-latency.mjs";
import { serveClientAtOrigin } from "./client-playtest/client-at-origin.mjs";
import { sourceLocator } from "./client-playtest/source-locator.mjs";
import { buildClient, startClient } from "./client-playtest/client-server.mjs";
import { DESKTOP_MIN_WIDTH, MAP_SHARE_EXPRESSION } from "./client-playtest/hud-layout.mjs";
import {
  assertInTargetGame,
  buildLabGameUrl,
  buildLabPageUrl,
  buildPlayerHomeUrl,
  buildPlaytestUrl,
  collectBrowserErrors,
  collectFrameSpikes,
  deriveBootMetrics,
  evaluatePlaytestSummary,
  failed,
  hasLabPageFinished,
  LAB_PAGE_READY_WATCH,
  RENDERER_MODES,
  selectPlaytestGame,
  summarizePlaytestResults,
  summarizeRpcSends,
  summarizeStep,
} from "./client-playtest/evidence.mjs";
import {
  drewOn,
  findIntegratedGpu,
  resolveBrowserExecutable,
  writeIntegratedGpuLauncher,
} from "./client-playtest/integrated-gpu.mjs";
import {
  continuePastTheDaySummary,
  answerStandingPrompts,
  ENTRY_DAY_SUMMARY_WAIT_MS,
  continueWithoutWallet,
  enterAsPlayer,
  signInIfSignedOut,
} from "./client-playtest/player-entry.mjs";
import { restorePasskeys } from "./client-playtest/passkeys.mjs";
import { holdProfiles } from "./client-playtest/profile-lock.mjs";
import { Cancelled, createRunOwner } from "./client-playtest/run-owner.mjs";
import { STEP_SETS } from "./client-playtest/steps.mjs";
import { readUntil, watchFor } from "./client-playtest/wait.mjs";
import { GAME_PLAYABLE } from "./proof-wait.mjs";
import { STAGING_ORIGIN } from "../src/config/app-address.ts";

/**
 * The client playtest: builds and serves the client as players get it, plays it in a browser on the machine's GPU as a
 * spectator or a signed-in player, judges every step by what a player would see, and leaves the evidence in a new
 * directory each time. Everything it starts has one owner and is released on every exit, a signal included; nothing it
 * wrote is ever overwritten.
 */

const SCRIPTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPTS_DIR, "../../..");
const PROBE_PATH = join(SCRIPTS_DIR, "client-playtest/probe.js");
const DEFAULTS = { iterations: 3, rendererModes: RENDERER_MODES, timeoutMs: 30_000 };
const POLL_INTERVAL_MS = 500;
const LOAD_SAMPLE_MS = 5_000;
const MEMORY_ARGS = ["--enable-precise-memory-info"];
/** The GPU the page draws on: the machine's default, or its integrated one (`--gpu low-power`, integrated-gpu.mjs). */
const GPUS = ["default", "low-power"];

/** The integrated GPU and a launcher, written in the run's directory, that runs the browser seeing only it. */
function prepareIntegratedGpu(runDir) {
  const gpu = findIntegratedGpu();
  const launcher = writeIntegratedGpuLauncher(join(runDir, "integrated-gpu-browser.sh"), {
    browser: resolveBrowserExecutable(),
    gpu,
  });
  return { gpu, launcher };
}

/** The command's options, refused when they cannot describe a run. Paths are taken from where the command was run. */
export function readPlaytestOptions(argv, callerDir = process.cwd(), env = process.env) {
  const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index === -1 ? fallback : argv[index + 1];
  };
  const integer = (name, fallback, minimum) => {
    const value = Number(option(name, String(fallback)));
    if (!Number.isInteger(value) || value < minimum)
      throw new Error(`${name} must be an integer of at least ${minimum}`);
    return value;
  };
  const positiveNumber = (name, fallback) => {
    const value = Number(option(name, String(fallback)));
    if (!(value > 0)) throw new Error(`${name} must be a number above 0`);
    return value;
  };
  const rendererModes = option("--renderer-modes", DEFAULTS.rendererModes.join(","))
    .split(",")
    .map((mode) => mode.trim())
    .filter(Boolean);
  const unknownModes = rendererModes.filter((mode) => !RENDERER_MODES.includes(mode));
  if (rendererModes.length === 0 || unknownModes.length > 0) {
    throw new Error(`--renderer-modes takes ${RENDERER_MODES.join(" and/or ")}, not "${unknownModes.join(",")}"`);
  }
  const player = option("--player", null);
  if (player !== null && !/^[^@\s]+@[^@\s]+$/.test(player)) throw new Error(`--player takes an email, not "${player}"`);
  const storageState = option("--storage-state", null);
  const passkeys = option("--passkeys", null);
  if (passkeys && !player) throw new Error("--passkeys requires --player");
  const otherDevice = argv.includes("--other-device");
  if (otherDevice && !player) throw new Error("--other-device plays the --player's own account on a second browser");
  const ally = otherDevice ? player : option("--ally", null);
  if (ally !== null && !/^[^@\s]+@[^@\s]+$/.test(ally)) throw new Error(`--ally takes an email, not "${ally}"`);
  if (ally && !player) throw new Error("--ally plays beside --player");
  if (ally && ally === player && !otherDevice) throw new Error("--ally is a second account, not the --player");
  const allyStorageState = option("--ally-storage-state", null);
  if (allyStorageState && !ally) throw new Error("--ally-storage-state requires --ally");
  const clientAtOrigin = argv.includes("--client-at-origin");
  if (clientAtOrigin && !option("--base-url", null)) throw new Error("--client-at-origin requires --base-url");
  if (clientAtOrigin && option("--model-override", null) !== null)
    throw new Error("--client-at-origin already serves the whole client: run it without --model-override");
  const stepSet = option("--steps", player ? "player" : "spectator");
  if (!STEP_SETS[stepSet]) {
    throw new Error(`--steps takes ${Object.keys(STEP_SETS).join(", ")}, not "${stepSet}"`);
  }
  if (playsTwoPlayers(stepSet) !== Boolean(ally))
    throw new Error(
      `--steps ${stepSet} ${ally ? "plays one player: run it without --ally" : "plays two players: pass --ally"}`,
    );

  const send = sendOf(option("--send", null), argv.includes("--send-held"));
  if (Boolean(send) !== sendsFromWallet(stepSet))
    throw new Error(
      send ? `--steps ${stepSet} sends nothing: run it without --send` : `--steps ${stepSet} sends: pass --send`,
    );
  if (send && !passkeys) throw new Error("--send signs with the player's passkey: pass --passkeys");

  const gpu = option("--gpu", "default");
  if (!GPUS.includes(gpu)) throw new Error(`--gpu takes ${GPUS.join(" or ")}, not "${gpu}"`);
  const cdpUrl = option("--cdp", env.PLAYTEST_CDP ?? null);
  if (cdpUrl && (gpu !== "default" || argv.includes("--headed")))
    throw new Error("--cdp drives a browser already running: its GPU and window are set where it started");
  if (cdpUrl && ally) throw new Error("--cdp drives one browser: run it without --ally");
  const network = option("--network", null);
  const link = network === null ? null : /^(\d+(?:\.\d+)?),(\d+)$/.exec(network);
  if (network !== null && !link) throw new Error(`--network takes <down Mbit/s>,<round trip ms>, not "${network}"`);

  // A player's order steps hold their sends with the same DevTools interception the overrides use.
  if (player !== null && option("--model-override", null) !== null) {
    throw new Error("--model-override serves a spectator's or a lab game's models: run it without --player");
  }

  const channel = option("--channel", "web");
  if (!CHANNELS.includes(channel)) throw new Error(`--channel takes ${CHANNELS.join(", ")}, not "${channel}"`);

  const viewport = /^(\d+)x(\d+)$/.exec(option("--viewport", "1920x1080"));
  if (!viewport) throw new Error(`--viewport takes <width>x<height>, not "${option("--viewport")}"`);

  return {
    baseUrl: option("--base-url", null),
    cdpUrl,
    channel,
    clientAtOrigin,
    chainId: option("--chain-id", ""),
    deviceScale: positiveNumber("--device-scale", 1),
    gameId: Number(option("--game-id", "0")),
    gpu,
    captureResults: argv.includes("--capture-results"),
    headed: argv.includes("--headed"),
    iterations: integer("--iterations", DEFAULTS.iterations, 1),
    network: link && { downMbps: Number(link[1]), roundTripMs: Number(link[2]) },
    outRoot: resolve(callerDir, option("--out", join(REPO_ROOT, ".context/playtest"))),
    player,
    ally,
    otherDevice,
    signedInOnly: argv.includes("--signed-in-only") || Boolean(env.FLOW_JOB),
    allyStorageState: allyStorageState ? resolve(callerDir, allyStorageState) : null,
    storageState: storageState ? resolve(callerDir, storageState) : null,
    passkeys: passkeys ? resolve(callerDir, passkeys) : null,
    rendererModes,
    send,
    stepSet,
    timeoutMs: integer("--timeout-ms", DEFAULTS.timeoutMs, 1),
    modelOverride: option("--model-override", null) && resolve(callerDir, option("--model-override")),
    profileSteps: option("--profile-steps", "").split(",").filter(Boolean),
    sessionMs: option("--session-minutes", null) === null ? null : positiveNumber("--session-minutes", 1) * 60_000,
    trace: argv.includes("--trace"),
    viewport: { width: Number(viewport[1]), height: Number(viewport[2]) },
  };
}

const playsTwoPlayers = (stepSet) => STEP_SETS[stepSet].steps.some((step) => step.as === "ally");

const sendsFromWallet = (stepSet) => STEP_SETS[stepSet].steps.some((step) => step.fromWallet);

function sendOf(spec, held) {
  if (spec === null) {
    if (held) throw new Error("--send-held holds a --send: pass --send");
    return null;
  }
  const parts = /^([A-Za-z]+):(\d+(?:\.\d+)?):(0x[0-9a-fA-F]{1,64})$/.exec(spec);
  if (!parts) throw new Error(`--send takes <token>:<amount>:<address>, not "${spec}"`);
  return { token: parts[1], amount: parts[2], to: parts[3], held };
}

/**
 * The page a run opens, launched as its channel's app launches it: a player's home page, or the spectator's Watch link
 * with the dev overlays only for step lists that play the dev tools.
 */
export function buildRunUrl({ baseUrl, channel = "web", game, player, rendererMode, stepSet }) {
  return launchUrlIn(channel, buildStepsUrl({ baseUrl, game, player, rendererMode, stepSet }));
}

function buildStepsUrl({ baseUrl, game, player, rendererMode, stepSet }) {
  const { devOverlays = false } = STEP_SETS[stepSet];
  if (game.page) return buildLabPageUrl({ baseUrl, path: game.page, rendererMode });
  if (game.lab)
    return buildLabGameUrl({ baseUrl, scenario: game.lab, rendererMode, devOverlays, spectate: game.spectate });
  if (player || game.home) return buildPlayerHomeUrl({ baseUrl, rendererMode, devOverlays });
  return buildPlaytestUrl({ baseUrl, chainId: game.chainId, gameId: game.gameId, rendererMode, devOverlays });
}

/** A new directory for this invocation's evidence; an existing one is never written into. */
export function allocateRunDirectory(outRoot, role, now = new Date()) {
  mkdirSync(outRoot, { recursive: true });
  const runDir = join(outRoot, `${now.toISOString().replace(/[:.]/g, "-")}-${role}`);
  mkdirSync(runDir);
  return runDir;
}

async function main(argv) {
  const owner = createRunOwner();
  installCancellation(owner);
  const results = [];
  const output = { ok: false, startedAt: new Date().toISOString() };
  let runDir = null;
  let options = null;
  try {
    options = readPlaytestOptions(argv, process.env.INIT_CWD ?? process.cwd());
    setViewport(options.viewport);
    output.viewport = options.viewport;
    output.channel = options.channel;
    runDir = allocateRunDirectory(options.outRoot, options.player ? "player" : "spectator");
    output.source = describeSource();
    const integratedGpu = options.gpu === "low-power" ? prepareIntegratedGpu(runDir) : null;
    output.integratedGpu = integratedGpu;
    output.stage = "checking the origin";
    await refuseALabOnProduction(options);
    output.stage = "starting the client";
    // A deployed origin is played as it is, or with this checkout's build answering for it in the run's page.
    const client = options.baseUrl
      ? {
          baseUrl: options.baseUrl,
          external: true,
          distDir: options.clientAtOrigin ? await buildClient({ owner, runDir }) : null,
        }
      : await startClient({ owner, runDir });
    output.client = client;
    output.stage = "finding the game";
    const stepsGame = STEP_SETS[options.stepSet].game;
    // A lab game is its own: the fixture the steps were written for, with its own player.
    if ((stepsGame.lab || stepsGame.page) && options.player)
      throw new Error("A lab game seats its own player: run it without --player.");
    output.game = stepsGame.home
      ? { home: true }
      : stepsGame.lab
        ? { chainId: stepsGame.chainId, gameId: stepsGame.gameId, mode: stepsGame.mode, lab: stepsGame.lab }
        : stepsGame.page
          ? { page: stepsGame.page }
          : await resolvePlaytestGame({ ...options, baseUrl: client.baseUrl, mode: stepsGame.mode });
    output.stage = "playing";
    for (const rendererMode of options.rendererModes) {
      for (let iteration = 1; iteration <= options.iterations; iteration += 1) {
        owner.throwIfCancelled();
        const run = {
          ...options,
          integratedGpu,
          baseUrl: client.baseUrl,
          clientDistDir: client.distDir ?? null,
          locateSource: client.distDir ? sourceLocator(client.distDir) : () => null,
          iteration,
          owner,
          rendererMode,
          runDir,
          source: output.source,
        };
        results.push(await playRun({ ...run, game: output.game }));
      }
    }
    owner.throwIfCancelled();
    output.stage = "done";
  } catch (error) {
    output.failure = { stage: output.stage, error: error.message, cancelled: owner.cancelledBy };
  } finally {
    await owner.releaseAll();
    finish({ options, output, owner, results, runDir });
  }
}

/** The summary is written whatever happened: a failed start or a cancel leaves a structured reason beside the log. */
export function finish({ options, output, owner, results, runDir }) {
  const judged = options ? judgeRuns(results, options, output.game) : {};
  const gateFailures = judged.gateEvaluation?.failures ?? [];
  const failures = [...gateFailures, ...owner.releaseFailures.map((failure) => `release failed: ${failure}`)];
  if (output.failure) failures.unshift(`${output.failure.stage} failed: ${output.failure.error}`);
  const summary = {
    ...output,
    ...judged,
    gateEvaluation: { ...judged.gateEvaluation, failures, ok: failures.length === 0 },
    released: { failures: owner.releaseFailures, stillHeld: owner.held() },
    ok: failures.length === 0,
    finishedAt: new Date().toISOString(),
  };
  if (runDir) writeJson(join(runDir, "summary.json"), summary);
  const actionTable = clickToResultTable(summary.byMode ?? {});
  if (runDir && actionTable) writeFileSync(join(runDir, "click-to-result.md"), `${actionTable}\n`);
  console.log(JSON.stringify({ runDir, ok: summary.ok, failures, warnings: judged.gateEvaluation?.warnings }, null, 2));
  process.exitCode = summary.ok ? 0 : 1;
}

/** A first signal cancels: the run stops at its next checkpoint and unwinds normally. A second one only hurries it. */
function installCancellation(owner) {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      if (owner.cancelledBy) console.error(`${signal} again: still releasing ${owner.held().join(", ") || "nothing"}`);
      owner.cancel(signal);
    });
  }
}

/** The checkout the client was built from, so every artifact stays attributable. */
function describeSource() {
  const git = (...args) => spawnSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).stdout.trim();
  const changed = git("status", "--porcelain").split("\n").filter(Boolean);
  return { commit: git("rev-parse", "HEAD"), branch: git("rev-parse", "--abbrev-ref", "HEAD"), changed };
}

function judgeRuns(results, options, game) {
  const summary = summarizePlaytestResults(results);
  const gateEvaluation = evaluatePlaytestSummary(summary, {
    entryReadyTimeoutMs: options.timeoutMs,
    isLabGame: Boolean(game?.lab),
  });
  return {
    byMode: summary.byMode,
    excluded: summary.excluded,
    results: summary.results.map(({ steps, ...result }) => result),
    gateEvaluation,
  };
}

/** The steps' game: the newest live one of their mode, or the one asked for, refused if it is of another mode. */
async function resolvePlaytestGame({ baseUrl, chainId, gameId, mode }) {
  const directory = await readLocalJson(new URL("/api/directory", baseUrl));
  if (!(chainId && gameId)) {
    const newest = selectPlaytestGame(directory, mode);
    if (!newest) throw new Error(`No live ${mode} game in the directory: pass --chain-id and --game-id.`);
    return newest;
  }
  const shard = directory?.shard;
  const listed =
    shard && BigInt(shard.chainId) === BigInt(chainId)
      ? (shard.games ?? []).find((game) => Number(game.game_id) === gameId)
      : undefined;
  if (!listed) throw new Error(`game ${gameId} on ${chainId} is not in the directory`);
  if (listed.mode !== mode) {
    throw new Error(`game ${gameId} is ${listed.mode}; the playtest's steps are written for ${mode}`);
  }
  return { chainId, gameId, mode: listed.mode };
}

/**
 * One run in one browser: boot, then every step. Whatever happens (a failure, a cancel), the run's transcript is
 * written with all it recorded, and its browser, DevTools connection and temporary profile are released.
 */
async function playRun(context) {
  const { game, iteration, owner, player, rendererMode, runDir, timeoutMs } = context;
  const label = `${player ? "player" : "spectator"}-${rendererMode}-${iteration}`;
  const { game: stepsGame, steps, answersStandingPrompts: answersPrompts = false } = STEP_SETS[context.stepSet];
  const record = {
    iteration,
    rendererMode,
    label,
    steps: [],
    answeredPrompts: [],
    expectedSteps: steps.map((step) => step.name),
  };
  const {
    profile,
    allyProfile,
    release: releaseProfile,
  } = player ? await holdPlayerProfiles(owner, player, context.ally) : temporaryProfile(owner);
  record.loadSamples = [loadavg()[0]];
  const sampler = setInterval(() => record.loadSamples.push(loadavg()[0]), LOAD_SAMPLE_MS);
  const page = openBrowser(context, { label, profile });
  const { browser } = page;
  let ally = null;
  let passkeys = null;
  try {
    const { devTools } = await preparePage(context, page, context.storageState);
    record.workerErrors = [];
    record.crashes = [];
    await devTools.send("Inspector.enable");
    devTools.onEvent(({ method, params }) => {
      if (method === "ServiceWorker.workerErrorReported") record.workerErrors.push(params.errorMessage);
      if (method === "Inspector.targetCrashed") record.crashes.push(new Date().toISOString());
    });
    if (context.passkeys) {
      passkeys = await restorePasskeys(devTools, context.passkeys);
      record.passkeys = passkeys.count;
    }
    // Each step's evidence is named by its place in the list, from `first` on.
    const playSteps = async (played, first) => {
      for (const [index, step] of played.entries()) {
        owner.throwIfCancelled();
        const base = join(runDir, `${label}-${String(first + index + 1).padStart(2, "0")}-${step.name}`);
        const stepPage = step.as === "ally" ? ally : page;
        const answered = answersPrompts && (await answerStandingPrompts(stepPage.browser, owner));
        if (answered && (answered.wallet || answered.standing || answered.day))
          record.answeredPrompts.push({ step: step.name, ...answered });
        const result = await playStep({
          ...stepPage,
          captureResults: context.captureResults,
          send: context.send,
          owner,
          step,
          base,
          profiled: context.profileSteps.includes(step.name),
          locate: context.locateSource,
          sessionMs: context.sessionMs,
        });
        record.steps.push(result);
        if (result.cancelled) throw result.cancelled;
      }
    };
    if (context.network) await emulateNetwork(devTools, context.network);
    record.rpcSends = await recordRpcSends(devTools);
    if (context.modelOverride) record.modelsServed = await serveModelOverrides(devTools, context.modelOverride);
    record.url = buildRunUrl({
      baseUrl: context.baseUrl,
      channel: context.channel,
      game,
      player,
      rendererMode,
      stepSet: context.stepSet,
    });
    // The trace is the boot's: from before the game page opens to the world being interactive. A longer one is not
    // kept whole (the browser records into a ring buffer, and the boot is overwritten first) and costs gigabytes.
    if (context.trace) browser.run(["trace", "start"]);
    // A player is signed in first, through Connect on the home page, then opens the run's page.
    if (player) record.signIn = await signInAsPlayer({ ...context, browser, url: record.url });
    if (context.ally) {
      const allyBrowserProfile = context.otherDevice ? copyProfile(owner, allyProfile) : allyProfile;
      ally = openBrowser(context, { label: `${label}-ally`, profile: allyBrowserProfile });
      await preparePage(context, ally, context.allyStorageState);
      record.allySignIn = await signInAsPlayer({
        ...context,
        browser: ally.browser,
        player: context.ally,
        storageState: context.allyStorageState,
        url: context.baseUrl,
        codeFile: "ally-sign-in-code",
      });
    }
    const profileBoot = context.profileSteps.includes("boot");
    if (profileBoot) await startCpuProfile(devTools);
    if (!player) browser.run(["open", record.url]);
    if (game.page) browser.run(["eval", LAB_PAGE_READY_WATCH]);
    const entered = player && !game.home ? await enterAsPlayer(browser, owner, timeoutMs, game) : null;
    // A game entered from the home page is entered by the first step, which times that entry; the boot runs to after it.
    const entering = game.home ? steps : stepsGame.entersFromHome ? steps.slice(0, 1) : [];
    await playSteps(entering, 0);
    record.boot = { ...(await waitForEntrySnapshot(browser, owner, timeoutMs, game)), entered };
    if (profileBoot) await writeCpuProfile(devTools, join(runDir, `${label}-00-boot.cpuprofile`));
    if (context.trace) browser.run(["trace", "stop", join(runDir, `${label}-trace.json`)]);
    // The boot as a step: from the page's start to now, its downloads, long frames, GPU work and scene marks.
    record.bootProbe = readSafely(() => JSON.parse(browser.eval("window.__playtest.read(0)")));
    record.bootWindow = readSafely(() =>
      summarizeStep(record.bootProbe, {
        name: "boot",
        startedOn: { t: 0, timeOrigin: record.bootProbe.timeOrigin },
        locate: context.locateSource,
      }),
    );
    browser.screenshot(join(runDir, `${label}-00-boot.jpg`));
    if (context.channel === "app-store") assertAppStorePage(browser);
    record.walletInvitation = await continueWithoutWallet(browser, owner);
    if (player) record.daySummary = await continuePastTheDaySummary(browser, owner, ENTRY_DAY_SUMMARY_WAIT_MS);
    // No order is sent before the run is proven to be in the game it was asked to play.
    record.game = game.page || game.home ? game : assertInTargetGame(browser.observe().path, game);

    await playSteps(steps.slice(entering.length), entering.length);
  } catch (error) {
    record.error = error.message;
    record.cancelled = error instanceof Cancelled;
    // What the page showed when the run stopped: a failure before the first step has no step screenshot.
    record.failedScreenshot = readSafely(() => takeScreenshot(browser, join(runDir, `${label}-failed.jpg`)));
  } finally {
    clearInterval(sampler);
    record.loadSamples.push(loadavg()[0]);
    if (page.clientAtOrigin) record.servedFromBuild = (await page.clientAtOrigin.served()).length;
  }
  try {
    if (ally)
      writeFileSync(
        join(runDir, `${label}-ally-console.log`),
        `${ally.browser.run(["console"], { allowFailure: true })}\n`,
      );
    return writeRunEvidence({ browser, context, record });
  } finally {
    try {
      await passkeys?.save();
      if (context.storageState && record.signIn === "kept") browser.run(["state", "save", context.storageState]);
      if (context.allyStorageState && record.allySignIn === "kept")
        ally.browser.run(["state", "save", context.allyStorageState]);
    } finally {
      // A previous live game must not keep rendering during the next measurement.
      await ally?.release();
      await page.release();
      await releaseProfile();
    }
  }
}

function openBrowser(context, { label, profile }) {
  const browser = createBrowserSession(`playtest-${label}-${process.pid}-${Date.now().toString(36)}`, {
    cdpUrl: context.cdpUrl,
    chromeArgs: MEMORY_ARGS,
    executablePath: context.integratedGpu?.launcher,
    headed: context.headed,
    initScript: PROBE_PATH,
    profile,
  });
  const releases = [context.owner.adopt(`browser ${label}`, () => browser.close())];
  return {
    browser,
    label,
    releases,
    clientAtOrigin: null,
    release: async () => {
      for (const next of [...releases].reverse()) await next();
    },
  };
}

async function playAsPhone(page) {
  await page.devTools.send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 0, mobile: true });
  page.browser.tapWithTouch();
}

const emulateDeviceScale = (devTools, deviceScaleFactor) =>
  devTools.send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor, mobile: false });

async function preparePage(context, page, storageState) {
  const { browser, label, releases } = page;
  const { owner } = context;
  browser.openOwnTab();
  browser.run(["open", `about:blank#${label}-${process.pid}`]);
  const phone = Boolean(context.cdpUrl) && browser.read("navigator.maxTouchPoints") > 0;
  page.devTools = await openPageDevTools(browser);
  releases.push(owner.adopt(`DevTools ${label}`, () => page.devTools.close()));
  await page.devTools.send("ServiceWorker.enable");
  await presentAsChannel(page.devTools, context.channel);
  if (STEP_SETS[context.stepSet].phonesAreSmall && VIEWPORT.width < DESKTOP_MIN_WIDTH)
    await presentAsSmallPhone(page.devTools);
  if (context.clientAtOrigin) {
    page.clientAtOrigin = await serveClientAtOrigin({
      cdpUrl: page.devTools.cdpUrl,
      targetId: page.devTools.targetId,
      distDir: context.clientDistDir,
      origin: context.baseUrl,
    });
    releases.push(owner.adopt(`client at origin ${label}`, () => page.clientAtOrigin.stop()));
  }
  if (storageState) browser.run(["state", "load", storageState]);
  if (!phone) browser.run(["set", "viewport", String(VIEWPORT.width), String(VIEWPORT.height)]);
  if (phone) await playAsPhone(page);
  else await touchAtPhoneWidth(page.devTools, VIEWPORT.width);
  if (context.deviceScale !== 1) await emulateDeviceScale(page.devTools, context.deviceScale);
  return page;
}

/**
 * Marks the step, plays it, lets it settle, and judges it by what the page then shows and what the probe saw. Any
 * failure, capture included, is kept as the step's verdict with what it attempted and whatever could still be read.
 */
async function playStep({ browser, captureResults, devTools, owner, step, base, profiled, locate, send, sessionMs }) {
  const screenshot = `${base}.jpg`;
  const attempt = { name: step.name, played: {} };
  let startedOn = null;
  let probe = null;
  try {
    await devTools.send("HeapProfiler.collectGarbage");
    startedOn = JSON.parse(browser.eval(`window.__playtest.step(${JSON.stringify(step.name)})`));
    const extraScreenshot = (suffix) => takeScreenshot(browser, `${base}-${suffix}.jpg`);
    if (profiled) await startCpuProfile(devTools);
    attempt.played =
      (await step.play?.({ base, browser, captureResults, devTools, extraScreenshot, owner, send, sessionMs })) ?? {};
    await watchFor(step.watchMs, { pause: owner.sleep });
    if (profiled) attempt.played.cpuProfile = await writeCpuProfile(devTools, `${base}.cpuprofile`);
    browser.screenshot(screenshot);
    await devTools.send("HeapProfiler.collectGarbage");
    browser.run(["eval", `window.__playtest.step(${JSON.stringify(`${step.name}:end`)})`]);
    const seen = browser.observe();
    const sameDocument = seen.timeOrigin === startedOn.timeOrigin;
    probe = JSON.parse(browser.eval(`window.__playtest.read(${sameDocument ? startedOn.t : 0})`));
    const window = { from: sameDocument ? startedOn.t : 0, to: probe.steps.at(-1)?.t ?? probe.now };
    const actionLatency = browser.read(ACTION_LATENCY_EXPRESSION);
    const verdict = await step.verify({
      seen,
      played: attempt.played,
      screenshot,
      probe,
      window,
      actionLatency,
      mapShare: () => browser.read(MAP_SHARE_EXPRESSION),
    });
    return {
      probe,
      summary: {
        ...summarizeStep(probe, { name: step.name, startedOn, locate }),
        ...(step.opensPage && { reload: null }),
        seen,
        played: attempt.played,
        verdict,
      },
    };
  } catch (error) {
    probe ??= readSafely(() => JSON.parse(browser.eval(`window.__playtest.read(${startedOn?.t ?? 0})`)));
    const summary =
      probe && startedOn ? summarizeStep(probe, { name: step.name, startedOn, locate }) : { name: step.name };
    const verdict = failed(`${error instanceof Cancelled ? "cut short" : "the step threw"}: ${error.message}`);
    return {
      probe,
      summary: {
        ...summary,
        played: attempt.played,
        seen: readSafely(() => browser.observe()),
        screenshot: readSafely(() => takeScreenshot(browser, screenshot)),
        verdict,
      },
      cancelled: error instanceof Cancelled ? error : null,
    };
  }
}

/**
 * The page's JavaScript sampled every 200 µs from here on: where a step's main-thread time goes, by function
 * (`--profile-steps`, which also takes `boot`: from the game page's opening to the world being interactive).
 */
async function startCpuProfile(devTools) {
  await devTools.send("Profiler.enable");
  await devTools.send("Profiler.setSamplingInterval", { interval: 200 });
  await devTools.send("Profiler.start");
}

/** Stops the step's profile and writes it where DevTools' Performance panel opens it (`.cpuprofile`). */
async function writeCpuProfile(devTools, path) {
  const { profile } = await devTools.send("Profiler.stop");
  writeJson(path, profile);
  return path;
}

function takeScreenshot(browser, path) {
  browser.screenshot(path);
  return path;
}

/** The run's transcript with everything recorded, complete or not, and the result the gate judges. */
function writeRunEvidence({ browser, context, record }) {
  const consoleOutput = browser.run(["console"], { allowFailure: true });
  writeFileSync(join(context.runDir, `${record.label}-console.log`), `${consoleOutput}\n`);
  const provokedErrors = record.steps.flatMap(({ summary }) => summary.played?.provokedErrors ?? []);
  const errors = collectBrowserErrors(
    browser.run(["errors", "--json"], { allowFailure: true }),
    consoleOutput,
    provokedErrors,
  );
  const boot = record.boot ?? {};
  const rpcSends = record.rpcSends?.() ?? [];
  const bootOk =
    errors.length === 0 && (context.game.home || (Boolean(boot.canvasExists) && hasBootFinished(boot, context.game)));
  const renderer = readSafely(() => browser.eval(GPU_RENDERER_EXPRESSION));
  const result = {
    ...boot,
    label: record.label,
    source: context.source,
    game: record.game ?? null,
    actionLatency: readSafely(() => browser.read(ACTION_LATENCY_EXPRESSION)),
    bootOk,
    cancelled: Boolean(record.cancelled),
    error: record.error ?? null,
    errors,
    provokedErrors,
    expectedSteps: record.expectedSteps,
    frameSpikes: collectFrameSpikes(consoleOutput),
    gpu: renderer,
    iteration: record.iteration,
    machine: {
      cpus: availableParallelism(),
      gpu: context.gpu,
      attached: Boolean(context.cdpUrl),
      drewOnIntegratedGpu: context.integratedGpu ? drewOn(renderer, context.integratedGpu.gpu) : null,
      network: context.network ?? null,
      loadAverageMax: Math.max(...record.loadSamples),
      loadSampleEveryMs: LOAD_SAMPLE_MS,
      loadSamples: record.loadSamples,
    },
    metrics: { ...deriveBootMetrics(boot), labPageReadyMs: boot.labPageReadyMs ?? null },
    bootWindow: record.bootWindow ?? null,
    ok: !record.error && bootOk,
    reloads: record.steps
      .filter(({ summary }) => summary.reload)
      .map(({ summary }) => ({ step: summary.name, ...summary.reload })),
    rendererMode: record.rendererMode,
    rpc: summarizeRpcSends(rpcSends),
    modelOverride: context.modelOverride
      ? { from: context.modelOverride, served: record.modelsServed?.() ?? [] }
      : null,
    clientAtOrigin: context.clientAtOrigin ? { origin: context.baseUrl, served: record.servedFromBuild ?? null } : null,
    signIn: record.signIn ?? null,
    daySummary: record.daySummary ?? null,
    walletInvitation: record.walletInvitation ?? false,
    answeredPrompts: record.answeredPrompts,
    workerErrors: record.workerErrors ?? [],
    crashes: record.crashes ?? [],
    pageLife: lastProbe(record)?.pageLife ?? null,
    steps: record.steps.map(({ summary }) => summary),
    url: record.url,
  };
  writeJson(join(context.runDir, `${record.label}-transcript.json`), {
    ...result,
    probes: [
      { step: "boot", probe: record.bootProbe ?? null },
      ...record.steps.map(({ probe, summary }) => ({ step: summary.name, probe })),
    ],
    rpcSends,
  });
  return result;
}

/** Chrome's own link shaping for the page: every download pays the round trip and shares the bandwidth, both ways. */
async function emulateNetwork(devTools, { downMbps, roundTripMs }) {
  const bytesPerSecond = (downMbps * 1_000_000) / 8;
  await devTools.send("Network.enable", {});
  await devTools.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: roundTripMs,
    downloadThroughput: bytesPerSecond,
    uploadThroughput: bytesPerSecond,
  });
}

function readSafely(read) {
  try {
    return read();
  } catch {
    return null;
  }
}

const CHROME_PROFILE_LOCKS = ["SingletonLock", "SingletonSocket", "SingletonCookie"];

function copyProfile(owner, profile) {
  const copy = mkdtempSync(join(tmpdir(), "playtest-other-device-"));
  cpSync(profile, copy, { recursive: true });
  for (const lock of CHROME_PROFILE_LOCKS) rmSync(join(copy, lock), { force: true });
  owner.adopt(`profile ${copy}`, () => rmSync(copy, { recursive: true, force: true }));
  return copy;
}

/** One profile per player, kept between runs: what signed them in stays signed in. */
async function holdPlayerProfiles(owner, player, ally) {
  const profileOf = (email) => join(REPO_ROOT, ".context/playtest-profiles", email);
  const profiles = [player, ally].filter(Boolean).map(profileOf);
  for (const profile of profiles) mkdirSync(profile, { recursive: true });
  return {
    profile: profileOf(player),
    allyProfile: ally && profileOf(ally),
    release: await holdProfiles(profiles, owner),
  };
}

function temporaryProfile(owner) {
  const profile = mkdtempSync(join(tmpdir(), "playtest-profile-"));
  return {
    profile,
    release: owner.adopt(`profile ${profile}`, () => rmSync(profile, { recursive: true, force: true })),
  };
}

/** A profile whose session was lost signs in again, through Connect, and the run's page opens once more. */
/** An App Store run that did not play the iOS app's page proves nothing about it: it stops before its steps. */
function assertAppStorePage(browser) {
  const problem = appStorePageProblem(browser.read(APP_STORE_PAGE_EXPRESSION));
  if (problem) throw new Error(`--channel app-store: ${problem}`);
}

async function signInAsPlayer({
  baseUrl,
  browser,
  owner,
  player,
  runDir,
  url,
  storageState,
  signedInOnly,
  codeFile = "sign-in-code",
}) {
  const signIn = await signInIfSignedOut({
    browser,
    owner,
    email: player,
    baseUrl,
    codeFile: join(runDir, codeFile),
    requireExisting: Boolean(storageState) || signedInOnly,
  });
  browser.run(["open", url]);
  return signIn;
}

function waitForEntrySnapshot(browser, owner, timeoutMs, game) {
  return readUntil(
    () => browser.read(ENTRY_SNAPSHOT_EXPRESSION),
    (snapshot) => hasBootFinished(snapshot, game),
    timeoutMs,
    { everyMs: POLL_INTERVAL_MS, pause: owner.sleep },
  );
}

const hasBootFinished = (snapshot, game) =>
  game.home || (game.page ? hasLabPageFinished(snapshot) : snapshot.playable === true);

const lastProbe = (record) => record.steps.findLast(({ probe }) => probe)?.probe ?? record.bootProbe;

const titleOf = (page) => /<title>([^<]*)<\/title>/.exec(page)?.[1] ?? null;
const productionTitle = () => titleOf(readFileSync(new URL("../index.html", import.meta.url), "utf8"));

const playsTheOriginsLab = ({ baseUrl, clientAtOrigin, stepSet }) => {
  const { lab, page } = STEP_SETS[stepSet].game;
  return Boolean(baseUrl) && !clientAtOrigin && Boolean(lab || page);
};

export async function refuseALabOnProduction(options, readPage = readLocalText) {
  if (!playsTheOriginsLab(options)) return;
  if (titleOf(await readPage(new URL("/", options.baseUrl))) !== productionTitle()) return;
  throw new Error(
    `This origin serves a production build, which has no lab (src/app.tsx mounts it in dev builds only): play this list against ${STAGING_ORIGIN}, or without --base-url.`,
  );
}

/** The dev server and preview serve /api from the environment's directory behind the local mkcert certificate. */
const readLocalJson = async (url) => JSON.parse(await readLocalText(url));

function readLocalText(url) {
  return new Promise((resolvePromise, reject) => {
    const request = https.get(url, { rejectUnauthorized: false, timeout: 10_000 }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () =>
        response.statusCode === 200
          ? resolvePromise(body)
          : reject(new Error(`Reading ${url} failed: ${response.statusCode}`)),
      );
    });
    request.on("timeout", () => request.destroy(new Error(`Reading ${url} timed out`)));
    request.on("error", reject);
  });
}

// The client's own action timelines (click to rendered marker, admission to visible, army movement phases); empty as
// a spectator, filled by a player's actions. In the lab's game, also what its chain answered each signed command with:
// what the action's result must show.
const ACTION_LATENCY_EXPRESSION = `JSON.stringify({
  admissionToVisibleMs: globalThis.__admissionToVisibleMs ?? [],
  armyMovement: globalThis.__armyMovementLatencyTraceEntries ?? [],
  clientActions: globalThis.__clientActionLatencyMeasurements ?? [],
  chainAnswers: (globalThis.__labChain?.sent ?? []).map(({ command, answered, before }) => ({ kind: command.kind, answered, before })),
})`;

const GPU_RENDERER_EXPRESSION = `(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
})()`;

// Every request of the boot with its own span, and the cache state of what the page loaded. Cross-origin responses
// without Timing-Allow-Origin report no sizes: they count as opaque, not as cached.
const ENTRY_SNAPSHOT_EXPRESSION = `JSON.stringify((() => {
  const navigation = performance.getEntriesByType("navigation")[0] ?? null;
  const resources = performance.getEntriesByType("resource");
  const sameOrigin = (resource) => new URL(resource.name).origin === location.origin;
  return {
    canvasExists: Boolean(document.getElementById("main-canvas") ?? document.querySelector("[data-debug-route] canvas")),
    labPageReadyMs: window.__playtest?.seenAt("lab-page-ready") ?? null,
    diagnostics: window.__rendererDiagnostics ?? null,
    durations: window.__eternumGameEntryDurations ?? {},
    elapsedMs: window.__eternumGameEntryStartMs === undefined
      ? null
      : Math.round(performance.now() - window.__eternumGameEntryStartMs),
    milestones: window.__eternumGameEntryTimeline ?? [],
    playable: ${GAME_PLAYABLE},
    navigationTiming: navigation
      ? {
          domComplete: Math.round(navigation.domComplete),
          domInteractive: Math.round(navigation.domInteractive),
          loadEventEnd: Math.round(navigation.loadEventEnd),
          responseStart: Math.round(navigation.responseStart),
          transferSize: navigation.transferSize,
        }
      : null,
    requests: resources
      .filter((resource) => resource.initiatorType === "fetch" || resource.initiatorType === "xmlhttprequest")
      .map((resource) => ({
        url: resource.name.split("?")[0],
        startMs: Math.round(resource.startTime),
        durationMs: Math.round(resource.duration),
        transferBytes: resource.transferSize,
      })),
    cache: {
      controlledByServiceWorker: Boolean(navigator.serviceWorker?.controller),
      sameOriginFromNetwork: resources.filter((resource) => sameOrigin(resource) && resource.transferSize > 300).length,
      sameOriginRevalidated: resources.filter((resource) => sameOrigin(resource) && resource.responseStatus === 304).length,
      sameOriginFromCache: resources.filter((resource) => sameOrigin(resource) && resource.transferSize === 0 && resource.decodedBodySize > 0).length,
      viaServiceWorker: resources.filter((resource) => resource.workerStart > 0).length,
      crossOriginOpaque: resources.filter((resource) => !sameOrigin(resource) && resource.decodedBodySize === 0).length,
      sameOriginTransferBytes: resources.filter(sameOrigin).reduce((total, resource) => total + resource.transferSize, 0),
      sameOriginDecodedBytes: resources.filter(sameOrigin).reduce((total, resource) => total + resource.decodedBodySize, 0),
    },
  };
})())`;

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

const isMainModule = process.argv[1] === fileURLToPath(import.meta.url);

if (isMainModule) {
  await main(process.argv.slice(2));
}
