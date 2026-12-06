import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";

import { createBrowserSession } from "./client-playtest/browser-session.mjs";
import { readUntil } from "./client-playtest/wait.mjs";
import { withDevClient } from "./lib/dev-client.mjs";

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
};
const base = arg("--base-url", null);
const port = arg("--port", "4432");
const fps = Number(arg("--fps", "30"));
const out = resolve(arg("--out", `.context/studio-${Date.now()}`));
const frameArg = arg("--frame", "all");
const takeArg = arg("--take", "all");
const realmArg = arg("--realm", null);
const RECORD_TIMEOUT_MS = 5 * 60 * 1000;
const POLL_MS = 2000;
const LEAST_AVAILABLE_KB = 8 * 1024 * 1024;

mkdirSync(out, { recursive: false });
const transcript = { fps, clips: [] };

function openEncoder(mp4) {
  const ffmpeg = spawn(
    "ffmpeg",
    [
      ...["-nostdin", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", String(fps)],
      ...["-i", "pipe:0", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p"],
      ...["-threads", "4", "-movflags", "+faststart", mp4],
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const ended = new Promise((resolve, reject) => {
    ffmpeg.once("error", reject);
    ffmpeg.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with ${code}`))));
  });
  ended.catch(() => {});
  ffmpeg.stdin.on("error", () => {});
  return {
    write: (png) =>
      new Promise((resolve, reject) => ffmpeg.stdin.write(png, (error) => (error ? reject(error) : resolve()))),
    finish: () => {
      ffmpeg.stdin.end();
      return ended;
    },
    abandon: () => ffmpeg.kill(),
  };
}

function receiveFrames() {
  let encoder = null;
  let received = 0;
  const server = createServer(async (request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Methods", "POST");
    response.setHeader("Access-Control-Allow-Headers", "*");
    response.setHeader("Access-Control-Allow-Private-Network", "true");
    if (request.method === "OPTIONS") return response.end();
    const index = Number(request.url.split("/").pop());
    if (!encoder || request.method !== "POST" || index !== received) {
      response.statusCode = 400;
      return response.end();
    }
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      await encoder.write(Buffer.concat(chunks));
      received += 1;
    } catch {
      response.statusCode = 500;
    }
    response.end();
  });
  return new Promise((ready) =>
    server.listen(0, "127.0.0.1", () =>
      ready({
        sink: `http://127.0.0.1:${server.address().port}/frame`,
        into: (next) => {
          encoder = next;
          received = 0;
        },
        received: () => received,
        close: () =>
          new Promise((closed) => {
            server.close(closed);
            server.closeAllConnections();
          }),
      }),
    ),
  );
}

const availableKb = () => Number(/^MemAvailable:\s+(\d+)/m.exec(readFileSync("/proc/meminfo", "utf8"))[1]);

function browserRssKb(profile) {
  return readdirSync("/proc")
    .filter((pid) => /^\d+$/.test(pid))
    .map((pid) => {
      try {
        if (!readFileSync(`/proc/${pid}/cmdline`, "utf8").includes(`--user-data-dir=${profile}`)) return 0;
        return Number(/^VmRSS:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0);
      } catch {
        return 0;
      }
    })
    .reduce((total, rss) => total + rss, 0);
}

const memory = { leastAvailableMb: Infinity, peakBrowserRssMb: 0 };

function checkMemory(profile) {
  const available = availableKb();
  memory.leastAvailableMb = Math.min(memory.leastAvailableMb, Math.round(available / 1024));
  memory.peakBrowserRssMb = Math.max(memory.peakBrowserRssMb, Math.round(browserRssKb(profile) / 1024));
  if (available < LEAST_AVAILABLE_KB)
    throw new Error(`Stopped: ${Math.round(available / 1024)} MB of memory available`);
}

async function recordedResult(browser, profile) {
  const readRecorded = () => {
    checkMemory(profile);
    return browser.read(
      "JSON.stringify(window.__recorded === undefined ? { error: 'the page reloaded during the recording' } : window.__recorded)",
    );
  };
  const result = await readUntil(readRecorded, Boolean, RECORD_TIMEOUT_MS, { everyMs: POLL_MS });
  return result || { error: `the recording did not end in ${RECORD_TIMEOUT_MS / 1000} s` };
}

async function recordTake(browser, profile, receiver, urlBase, take, frame, { width, height }) {
  checkMemory(profile);
  const name = `${take}-${frame}`;
  browser.run(["set", "viewport", String(width), String(height)]);
  browser.run([
    "open",
    `${urlBase}/lab/studio?${new URLSearchParams({ clean: "1", capture: "1", hold: "1", frame, ...(realmArg && { realm: realmArg }) })}`,
  ]);
  browser.run([
    "wait",
    "--fn",
    "document.querySelector('[data-studio-lab]')?.dataset.ready === 'true'",
    "--timeout",
    "180000",
  ]);
  const mp4 = join(out, `${name}.mp4`);
  const encoder = openEncoder(mp4);
  receiver.into(encoder);
  const recording = { take, frame, fps, sink: receiver.sink };
  let result;
  try {
    browser.eval(
      `(() => { window.__recorded = null; window.__studio.record(${JSON.stringify(recording)}).then((done) => (window.__recorded = done), (error) => (window.__recorded = { error: String(error) })); return true; })()`,
    );
    result = await recordedResult(browser, profile);
    if (result.error) throw new Error(`${name}: ${result.error}`);
    if (receiver.received() !== result.frames)
      throw new Error(`${name}: the page sent ${result.frames} frames, the recorder kept ${receiver.received()}`);
  } catch (error) {
    encoder.abandon();
    throw error;
  }
  await encoder.finish();
  transcript.clips.push({
    name,
    take,
    frame,
    width,
    height,
    ...result,
    bytes: statSync(mp4).size,
    file: `${name}.mp4`,
  });
}

function mountStudio(browser, out) {
  try {
    browser.run(["wait", "--fn", "Boolean(window.__studio)", "--timeout", "180000"]);
  } catch (error) {
    transcript.errors = browser.run(["errors"], { allowFailure: true });
    transcript.console = browser.run(["console"], { allowFailure: true });
    transcript.status = browser.read(
      "JSON.stringify(document.querySelector('[data-studio-lab] [role=status]')?.textContent ?? null)",
    );
    browser.screenshot(join(out, "unmounted.png"));
    throw new Error(`The studio did not mount: ${error.message}\n${transcript.status}\n${transcript.errors}`);
  }
}

try {
  const receiver = await receiveFrames();
  try {
    await withDevClient({ base, port, out }, async (urlBase) => {
      const profile = mkdtempSync(join(out, "profile-"));
      const browser = createBrowserSession(`studio-${Date.now().toString(36)}`, { profile, headed: false });
      try {
        browser.run(["open", `${urlBase}/lab/studio?clean=1&capture=1`]);
        mountStudio(browser, out);
        const takes = takeArg === "all" ? browser.read("JSON.stringify(window.__studio.takes())") : [takeArg];
        const frames = browser.read("JSON.stringify(window.__studio.frames())");
        const frameNames = frameArg === "all" ? Object.keys(frames) : [frameArg];
        for (const take of takes)
          for (const frame of frameNames)
            await recordTake(browser, profile, receiver, urlBase, take, frame, frames[frame]);
        const errors = browser.run(["errors"]);
        transcript.errors = errors;
        if (errors.trim()) throw new Error(`The page logged errors:\n${errors}`);
      } finally {
        browser.close();
        rmSync(profile, { recursive: true, force: true });
      }
    });
  } finally {
    await receiver.close();
  }
  writeFileSync(join(out, "transcript.json"), JSON.stringify({ ok: true, ...transcript, memory }, null, 2) + "\n");
  console.log(JSON.stringify({ ok: true, out, clips: transcript.clips.length }));
} catch (error) {
  writeFileSync(
    join(out, "transcript.json"),
    JSON.stringify({ ok: false, error: String(error), ...transcript, memory }, null, 2) + "\n",
  );
  console.error(error);
  process.exitCode = 1;
}
