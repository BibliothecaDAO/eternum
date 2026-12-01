import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { createBrowserSession } from "./client-playtest/browser-session.mjs";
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
const RECORD_TIMEOUT_MS = 20 * 60 * 1000;

mkdirSync(out, { recursive: false });
const transcript = { fps, clips: [] };

function receiveFrames() {
  let directory = null;
  let received = 0;
  const server = createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Methods", "POST");
    response.setHeader("Access-Control-Allow-Headers", "*");
    response.setHeader("Access-Control-Allow-Private-Network", "true");
    if (request.method === "OPTIONS") return response.end();
    const index = Number(request.url.split("/").pop());
    if (!directory || request.method !== "POST" || !Number.isInteger(index)) {
      response.statusCode = 400;
      return response.end();
    }
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      writeFileSync(join(directory, `${String(index).padStart(5, "0")}.png`), Buffer.concat(chunks));
      received += 1;
      response.end();
    });
  });
  return new Promise((ready) =>
    server.listen(0, "127.0.0.1", () =>
      ready({
        sink: `http://127.0.0.1:${server.address().port}/frame`,
        into: (next) => {
          directory = next;
          received = 0;
        },
        received: () => received,
        close: () => new Promise((closed) => server.close(closed)),
      }),
    ),
  );
}

function encode(framesDirectory, mp4) {
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-framerate",
      String(fps),
      "-i",
      join(framesDirectory, "%05d.png"),
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "14",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      mp4,
    ],
    { stdio: "ignore" },
  );
}

function recordTake(browser, receiver, urlBase, take, frame, { width, height }) {
  const name = `${take}-${frame}`;
  const framesDirectory = join(out, `${name}-frames`);
  mkdirSync(framesDirectory);
  receiver.into(framesDirectory);
  browser.run(["set", "viewport", String(width), String(height)]);
  browser.run(["open", `${urlBase}/lab/studio?${new URLSearchParams({ clean: "1", capture: "1", hold: "1", frame })}`]);
  browser.run([
    "wait",
    "--fn",
    "document.querySelector('[data-studio-lab]')?.dataset.ready === 'true'",
    "--timeout",
    "180000",
  ]);
  browser.run(["wait", "2000"]);
  const recording = { take, frame, fps, sink: receiver.sink };
  browser.eval(
    `(() => { window.__recorded = null; window.__studio.record(${JSON.stringify(recording)}).then((done) => (window.__recorded = done), (error) => (window.__recorded = { error: String(error) })); return true; })()`,
  );
  browser.run(["wait", "--fn", "window.__recorded !== null", "--timeout", String(RECORD_TIMEOUT_MS)]);
  const result = browser.read(
    "JSON.stringify(window.__recorded ?? { error: 'the page reloaded during the recording' })",
  );
  if (result.error) throw new Error(`${name}: ${result.error}`);
  if (receiver.received() !== result.frames)
    throw new Error(`${name}: the page sent ${result.frames} frames, the recorder kept ${receiver.received()}`);
  const mp4 = join(out, `${name}.mp4`);
  encode(framesDirectory, mp4);
  rmSync(framesDirectory, { recursive: true, force: true });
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

try {
  const receiver = await receiveFrames();
  try {
    await withDevClient({ base, port, out }, async (urlBase) => {
      const profile = mkdtempSync(join(tmpdir(), "studio-record-"));
      const browser = createBrowserSession(`studio-${Date.now().toString(36)}`, { profile, headed: false });
      try {
        browser.run(["open", `${urlBase}/lab/studio?clean=1&capture=1`]);
        browser.run(["wait", "--fn", "Boolean(window.__studio)", "--timeout", "180000"]);
        const takes = takeArg === "all" ? browser.read("JSON.stringify(window.__studio.takes())") : [takeArg];
        const frames = browser.read("JSON.stringify(window.__studio.frames())");
        const frameNames = frameArg === "all" ? Object.keys(frames) : [frameArg];
        for (const take of takes)
          for (const frame of frameNames) recordTake(browser, receiver, urlBase, take, frame, frames[frame]);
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
  writeFileSync(join(out, "transcript.json"), JSON.stringify({ ok: true, ...transcript }, null, 2) + "\n");
  console.log(JSON.stringify({ ok: true, out, clips: transcript.clips.length }));
} catch (error) {
  writeFileSync(
    join(out, "transcript.json"),
    JSON.stringify({ ok: false, error: String(error), ...transcript }, null, 2) + "\n",
  );
  console.error(error);
  process.exitCode = 1;
}
