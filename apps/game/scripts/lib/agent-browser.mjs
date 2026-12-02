import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

/**
 * The agent-browser every script runs, at one version: spawn it as `npx -y ${AGENT_BROWSER}`. Unpinned, npx fetches
 * the newest on each run, and a release can change how the browser launches overnight (0.42.0, 10 November, turned the
 * terrain gallery's captures blank). lint-guards refuses an agent-browser spawned any other way.
 */
export const AGENT_BROWSER = "agent-browser@0.41.2";

function resolveAgentBrowserWorkingDirectory(env = process.env) {
  return env.RUNNER_TEMP || env.TMPDIR || tmpdir();
}

export function runAgentBrowser(session, commandArgs, { headed = false } = {}) {
  const configuredExecutable = process.env.AGENT_BROWSER_BIN;
  const executable = configuredExecutable || "npx";
  const baseArgs = configuredExecutable ? ["--session", session] : ["-y", AGENT_BROWSER, "--session", session];
  if (headed) {
    baseArgs.push("--headed");
  }

  const result = spawnSync(executable, [...baseArgs, ...commandArgs], {
    cwd: resolveAgentBrowserWorkingDirectory(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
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
