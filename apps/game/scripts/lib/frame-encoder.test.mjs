import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

import { openEncoder } from "./frame-encoder.mjs";

const temporary = [];
const originalPath = process.env.PATH;

afterEach(() => {
  process.env.PATH = originalPath;
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const stubbornFfmpeg = () => {
  const directory = mkdtempSync(join(tmpdir(), "frame-encoder-test-"));
  temporary.push(directory);
  const pidFile = join(directory, "pid");
  const script = join(directory, "ffmpeg");
  writeFileSync(
    script,
    `#!/usr/bin/env bash\necho $$ > ${JSON.stringify(pidFile)}\nfor last; do :; done\n: > "$last"\ntrap '' TERM\ncat > /dev/null\n`,
  );
  chmodSync(script, 0o755);
  process.env.PATH = `${directory}:${originalPath}`;
  const started = () =>
    vi.waitFor(() => {
      const pid = Number(existsSync(pidFile) ? readFileSync(pidFile, "utf8") : 0);
      if (!pid) throw new Error("ffmpeg has not started");
      return pid;
    });
  return { mp4: join(directory, "take.mp4"), started };
};

const isRunning = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

it("an abandoned take ends its encoder, even one that ignores SIGTERM while it waits for frames, and keeps no clip", async () => {
  const ffmpeg = stubbornFfmpeg();
  const encoder = openEncoder(ffmpeg.mp4, 30);
  await encoder.write(Buffer.from("frame"));
  const pid = await ffmpeg.started();

  await encoder.abandon();

  expect(isRunning(pid)).toBe(false);
  expect(existsSync(ffmpeg.mp4)).toBe(false);
});

it("a finished take ends its encoder and keeps its clip", async () => {
  const ffmpeg = stubbornFfmpeg();
  const encoder = openEncoder(ffmpeg.mp4, 30);
  await encoder.write(Buffer.from("frame"));
  const pid = await ffmpeg.started();

  await encoder.finish();

  expect(isRunning(pid)).toBe(false);
  expect(existsSync(ffmpeg.mp4)).toBe(true);
});
