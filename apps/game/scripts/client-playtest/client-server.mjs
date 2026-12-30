import { spawn } from "node:child_process";
import { closeSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import https from "node:https";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Cancelled } from "./run-owner.mjs";
import { readUntil } from "./wait.mjs";

const GAME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// The build and preview tool. PLAYTEST_VITE_BIN stands another in, as the runner's tests do with a build that never ends.
const VITE_BIN = process.env.PLAYTEST_VITE_BIN ?? join(GAME_DIR, "node_modules/vite/bin/vite.js");
const BUILDS_DIR = resolve(GAME_DIR, "../../.context/playtest-builds");
const READY_TIMEOUT_MS = 60_000;
const READY_POLL_MS = 500;
const STOP_GRACE_MS = 5_000;

/** Each invocation builds into its own directory, so two runs from one checkout never serve each other's assets. */
export const buildDirectoryFor = (runDir) => join(BUILDS_DIR, basename(runDir));

export async function startClient({ owner, runDir, apiOrigin }) {
  const logPath = join(runDir, "client.log");
  const distDir = await buildClient({ owner, runDir });

  const preview = spawnLogged(
    [VITE_BIN, "preview", "--outDir", distDir, "--host", "127.0.0.1", "--port", "0", "--strictPort"],
    logPath,
    apiOrigin ? { PLAYTEST_API_ORIGIN: apiOrigin } : {},
  );
  owner.adopt(`preview pid ${preview.child.pid}`, () => stopProcess(preview));
  preview.child.once("exit", (code, signal) => {
    if (!preview.stopping) owner.cancel(`the preview server exited (${signal ?? code})`);
  });
  const baseUrl = await waitUntilServed({ owner, preview, logPath });
  return { baseUrl, distDir, previewPid: preview.child.pid };
}

/** Builds the client as players get it into the run's own directory, released when the owner unwinds. */
export async function buildClient({ owner, runDir }) {
  const distDir = buildDirectoryFor(runDir);
  owner.adopt("client build", () => rmSync(distDir, { recursive: true, force: true }));
  await runOwned(
    owner,
    "client build",
    [VITE_BIN, "build", "--outDir", distDir, "--emptyOutDir"],
    join(runDir, "client.log"),
    {
      NODE_OPTIONS: "--max-old-space-size=8192",
    },
  );
  owner.throwIfCancelled();
  return distDir;
}

async function waitUntilServed({ owner, preview, logPath }) {
  const servedUrl = async () => {
    owner.throwIfCancelled();
    if (preview.child.exitCode !== null) throw new Error(`The preview server exited:\n${tail(logPath)}`);
    const baseUrl = preview.announcedUrl();
    return baseUrl && (await answers(baseUrl)) ? baseUrl : null;
  };
  const baseUrl = await readUntil(servedUrl, Boolean, READY_TIMEOUT_MS, { everyMs: READY_POLL_MS, pause: owner.sleep });
  if (!baseUrl) throw new Error(`The preview server did not answer:\n${tail(logPath)}`);
  return baseUrl;
}

/** Runs a process the owner holds; a cancel stops it at once instead of waiting for it to finish. */
function runOwned(owner, name, args, logPath, env) {
  const run = spawnLogged(args, logPath, env);
  const release = owner.adopt(`${name} pid ${run.child.pid}`, () => stopProcess(run));
  const withdraw = owner.onCancel(() => void release());
  return new Promise((resolveRun, reject) => {
    run.child.once("exit", (code, signal) => {
      withdraw();
      void release();
      if (owner.cancelledBy) reject(new Cancelled(owner.cancelledBy));
      else if (code === 0) resolveRun();
      else reject(new Error(`${name} failed (${signal ?? code}):\n${tail(logPath)}`));
    });
  });
}

function spawnLogged(args, logPath, env = {}) {
  const log = openSync(logPath, "a");
  const child = spawn(process.execPath, args, {
    cwd: GAME_DIR,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  const keep = (chunk) => {
    output += chunk;
    writeSync(log, chunk);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  child.once("close", () => closeSync(log));
  return {
    child,
    stopping: false,
    announcedUrl: () => announcedUrl(output),
  };
}

export function announcedUrl(output) {
  return /Local:\s+(https?:\/\/127\.0\.0\.1:\d+)\//.exec(output.replace(/\u001b\[[0-9;]*m/g, ""))?.[1] ?? null;
}

/** SIGTERM, then SIGKILL after a grace period; resolves once the process has exited. */
function stopProcess(owned) {
  owned.stopping = true;
  const { child } = owned;
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolveStop) => {
    const grace = AbortSignal.timeout(STOP_GRACE_MS);
    const kill = () => child.kill("SIGKILL");
    grace.addEventListener("abort", kill);
    child.once("exit", () => {
      grace.removeEventListener("abort", kill);
      resolveStop();
    });
    child.kill("SIGTERM");
  });
}

/** The preview serves the local mkcert certificate. */
function answers(url) {
  return new Promise((resolveAnswer) => {
    const request = https.get(url, { rejectUnauthorized: false, timeout: 2_000 }, (response) => {
      response.resume();
      resolveAnswer(response.statusCode === 200);
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolveAnswer(false));
  });
}

function tail(path) {
  try {
    return readFileSync(path, "utf8").split("\n").slice(-20).join("\n");
  } catch {
    return "";
  }
}
