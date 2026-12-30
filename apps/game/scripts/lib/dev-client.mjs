import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { announcedUrl } from "../client-playtest/client-server.mjs";
import { readUntil } from "../client-playtest/wait.mjs";

const APP = fileURLToPath(new URL("../../", import.meta.url));
const START_SECONDS = 30;
const HOST = "127.0.0.1";

async function freePort() {
  const socket = createServer();
  socket.listen(0, HOST);
  await once(socket, "listening");
  const { port } = socket.address();
  socket.close();
  await once(socket, "close");
  return String(port);
}

/** Runs `prove(baseUrl)` against the dev client, and writes the server's output to `<out>/client.log`. */
export async function withDevClient({ base, out }, prove) {
  if (base) return prove(base.replace(/\/$/, ""));
  let log = "";
  const server = spawn("pnpm", ["dev", "--host", HOST, "--port", await freePort()], {
    cwd: APP,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = new Promise((done) => server.once("exit", done));
  server.stdout.on("data", (chunk) => (log += chunk));
  server.stderr.on("data", (chunk) => (log += chunk));
  try {
    const ended = () => server.exitCode !== null || server.signalCode !== null;
    await readUntil(() => announcedUrl(log) || ended(), Boolean, START_SECONDS * 1000, { everyMs: 200 });
    if (!announcedUrl(log)) throw new Error(`Client did not start: ${log}`);
    return await prove(announcedUrl(log));
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      process.kill(-server.pid, "SIGTERM");
      await exited;
    }
    writeFileSync(join(out, "client.log"), log);
  }
}
