import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import LAUNCH_ARGS from "./browser-launch-args.json" with { type: "json" };

const require = createRequire(import.meta.url);

export const SESSION_ARGS = [...LAUNCH_ARGS.gpu, ...LAUNCH_ARGS.every];

function installedAgentBrowser() {
  const manifest = require.resolve("agent-browser/package.json");
  return [process.execPath, join(dirname(manifest), "bin", "agent-browser.js")];
}

export function spawnAgentBrowser(args, options = {}) {
  const [executable, ...lead] = process.env.AGENT_BROWSER_BIN
    ? [process.env.AGENT_BROWSER_BIN]
    : installedAgentBrowser();
  return spawnSync(executable, [...lead, ...args], {
    cwd: process.env.RUNNER_TEMP || process.env.TMPDIR || tmpdir(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
}

export function runAgentBrowser(session, commandArgs, { headed = false } = {}) {
  const sessionArgs = ["--session", session, "--args", SESSION_ARGS.join(","), ...(headed ? ["--headed"] : [])];
  const result = spawnAgentBrowser([...sessionArgs, ...commandArgs], {
    maxBuffer: 8 * 1024 * 1024,
    timeout: 30_000,
    killSignal: "SIGKILL",
  });

  if (result.status !== 0) {
    throw new Error(
      result.error?.message ||
        result.stderr.trim() ||
        result.stdout.trim() ||
        `agent-browser failed for session ${session}`,
    );
  }

  return result.stdout.trim();
}
