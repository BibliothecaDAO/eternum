import { spawn } from "node:child_process";
import { rmSync } from "node:fs";

export function openEncoder(mp4, fps) {
  const ffmpeg = spawn(
    "ffmpeg",
    [
      ...["-nostdin", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", String(fps)],
      ...["-i", "pipe:0", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p"],
      ...["-threads", "4", "-movflags", "+faststart", mp4],
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const closed = new Promise((resolve) => ffmpeg.once("close", (code) => resolve(code)));
  const ended = new Promise((resolve, reject) => {
    ffmpeg.once("error", reject);
    closed.then((code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with ${code}`))));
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
    abandon: async () => {
      ffmpeg.stdin.destroy();
      ffmpeg.kill("SIGKILL");
      await closed;
      rmSync(mp4, { force: true });
    },
  };
}
