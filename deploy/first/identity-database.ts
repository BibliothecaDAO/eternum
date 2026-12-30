import { spawnSync } from "node:child_process";
import environments from "./environments.json";
import { deploymentEnvironment } from "./deploy";
import { PrivateStore } from "./private-store";
import type { Inputs } from "./settings";

export interface IdentityTarget {
  app: string;
  wranglerEnv: string;
  store: PrivateStore;
}
export type Row = Record<string, unknown>;

export function identityTarget(name: string | undefined, privateDirectory: string, writable = false): IdentityTarget {
  const environment = environments[deploymentEnvironment(name)];
  return {
    app: environment.origin,
    wranglerEnv: environment.worker,
    store: new PrivateStore(privateDirectory, new URL("../..", import.meta.url).pathname, writable),
  };
}

export function d1(target: IdentityTarget, query: string): Row[] {
  if (query.includes(";")) throw new Error("refused: one statement at a time");
  const { cloudflareToken } = privateRecord<Inputs>(target, "inputs.json");
  const run = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "DB", "--remote", "--env", target.wranglerEnv, "--json", "--command", query],
    {
      cwd: new URL("../../apps/realms/", import.meta.url).pathname,
      env: { ...process.env, CLOUDFLARE_API_TOKEN: cloudflareToken },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (run.status !== 0) throw new Error(wranglerFailure(run.status, `${run.stderr}\n${run.stdout}`));
  return JSON.parse(run.stdout)[0].results as Row[];
}

function wranglerFailure(status: number | null, output: string): string {
  const named = output.match(/no such (?:table|column): [A-Za-z_][\w.]*|\bSQLITE_[A-Z_]+\b|\bD1_[A-Z_]+\b/);
  return `wrangler exit ${status}${named ? `: ${named[0]}` : ""}`;
}

export function privateRecord<T>(target: IdentityTarget, name: string): T {
  const record = target.store.read<T>(name);
  if (!record) throw new Error(`${target.store.directory}/${name} is missing`);
  return record;
}

export const accountAddress = (value: unknown) => `0x${BigInt(String(value)).toString(16)}`;
