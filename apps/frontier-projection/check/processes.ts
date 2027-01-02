import { SQL } from "bun";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { recordingDirectory } from "./recording-directory";

export const root = resolve(import.meta.dir, "../../..");
export const data = recordingDirectory;
export const out = join(process.env.FLOW_TMP ?? mkdtempSync(join(tmpdir(), "herald-rs-")), "herald-rs");
mkdirSync(out, { recursive: true });
const binary = join(root, "apps/frontier-projection/target/release/herald");
export const TRUSTED_PROXY = "127.0.0.1";
export const WAIT_MS = 20 * 60_000;

export interface Checkpoint {
  version: number;
  native_schema_identity: string;
  world_address: string;
  models: {
    model: string;
    rows: { entity_id: string; key: Record<string, unknown>; value: Record<string, unknown> }[];
  }[];
}

const owned = new Set<() => unknown>();

export function own(stop: () => unknown): () => unknown {
  owned.add(stop);
  return () => {
    owned.delete(stop);
    return stop();
  };
}

export async function releaseOwned() {
  for (const stop of [...owned].reverse()) {
    owned.delete(stop);
    await stop();
  }
}

for (const [signal, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const)
  process.once(signal, () => void releaseOwned().finally(() => process.exit(code)));

export function command(args: string[]): string {
  const result = Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`${args.join(" ")}: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

function freePort(): string {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const port = probe.port;
  probe.stop(true);
  return String(port);
}

const RUN_LABEL = "herald-rs-check.run";

const runOf = (pid: number): string => `${pid}@${processFacts(pid)?.startedAt ?? "dead"}`;

function removeDatabasesOfDeadRuns() {
  const listed = ["docker", "ps", "--all", "--filter", `label=${RUN_LABEL}`];
  for (const line of command([...listed, "--format", `{{.ID}} {{.Label "${RUN_LABEL}"}}`])
    .split("\n")
    .filter(Boolean)) {
    const [id, run] = line.split(" ") as [string, string];
    if (runOf(parseInt(run)) === run) continue;
    Bun.spawnSync(["docker", "rm", "--force", "--volumes", id], { stdout: "ignore", stderr: "ignore" });
    console.log(`removed the test database a dead run left: ${run}`);
  }
}

const POSTGRES_IMAGE = "postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9";
const SETUP_SERVER_PORT = 5432;
const POSTGRES_PORT = SETUP_SERVER_PORT + 1;

export async function startPostgres() {
  removeDatabasesOfDeadRuns();
  const directory = mkdtempSync(join(tmpdir(), "herald-postgres-"));
  chmodSync(directory, 0o777);
  own(() => rmSync(directory, { recursive: true, force: true }));
  const container = ["docker", "run", "--rm", "--detach", "--network", "none", "--env", "POSTGRES_PASSWORD=herald"];
  const label = ["--label", `${RUN_LABEL}=${runOf(process.pid)}`];
  const settings = ["-c", "unix_socket_directories=/var/run/postgresql,/sockets", "-c", `port=${POSTGRES_PORT}`];
  const id = command([...container, ...label, "--volume", `${directory}:/sockets`, POSTGRES_IMAGE, ...settings]);
  own(() => Bun.spawnSync(["docker", "rm", "--force", "--volumes", id], { stdout: "ignore", stderr: "ignore" }));
  const url = (database: string) =>
    `postgres://postgres:herald@${encodeURIComponent(directory)}:${POSTGRES_PORT}/${database}`;
  await untilAnswering(url("postgres"));
  return {
    async database(name: string): Promise<string> {
      const admin = openDatabase(url("postgres"));
      await admin.unsafe(`CREATE DATABASE ${name}`);
      await admin.close();
      return url(name);
    },
  };
}

export function openDatabase(url: string): SQL {
  const { hostname, port, pathname, username, password } = new URL(url);
  const path = join(decodeURIComponent(hostname), `.s.PGSQL.${port}`);
  return new SQL({ adapter: "postgres", path, username, password, database: pathname.slice(1) });
}

export type Postgres = Awaited<ReturnType<typeof startPostgres>>;

async function untilAnswering(url: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const sql = openDatabase(url);
    try {
      await sql.unsafe("SELECT 1");
      return;
    } catch {
      await Bun.sleep(500);
    } finally {
      await sql.close().catch(() => undefined);
    }
  }
  throw new Error("Postgres did not become ready");
}

const manifests = new Map<string, string>();

async function checkpointCommand(url: string, manifestPath: string, block?: number, payload?: Buffer) {
  const child = Bun.spawn([binary, ...(block === undefined ? ["export"] : ["import", String(block)])], {
    env: { ...process.env, DATABASE_URL: url, NATIVE_WORLD_MANIFEST: manifestPath },
    stdin: payload ? gunzipSync(payload) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, output, errors] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  if (code !== 0) throw new Error(`Checkpoint command exited ${code}: ${errors}`);
  return output;
}

export async function seedCheckpoint(
  url: string,
  chain: string,
  world: string,
  payload: Buffer,
  block: number,
  manifestPath: string,
) {
  await checkpointCommand(url, manifestPath, block, payload);
  const sql = openDatabase(url);
  try {
    await sql.unsafe(`CREATE TABLE IF NOT EXISTS herald_history_progress (
      chain TEXT NOT NULL, world_address TEXT NOT NULL, complete_through_block BIGINT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), frontier_ranks_through_block BIGINT, PRIMARY KEY (chain, world_address))`);
    await sql`INSERT INTO herald_history_progress (chain, world_address, complete_through_block, frontier_ranks_through_block) VALUES (${chain}, ${world}, ${block}, ${block}) ON CONFLICT DO NOTHING`;
  } finally {
    await sql.close();
  }
}

export const readCheckpoint = (payload: Buffer) => JSON.parse(gunzipSync(payload).toString("utf8")) as Checkpoint;

export async function savedCheckpoint(url: string, expected: number): Promise<Checkpoint> {
  const manifest = manifests.get(url);
  if (!manifest) throw new Error("Missing checkpoint manifest");
  const output = await checkpointCommand(url, manifest);
  const end = output.indexOf("\n");
  const { confirmedBlock } = JSON.parse(output.slice(0, end));
  if (confirmedBlock !== expected) throw new Error(`Herald saved its checkpoint at ${confirmedBlock}, not ${expected}`);
  return JSON.parse(output.slice(end + 1)) as Checkpoint;
}

export function rssMiB(pid: number, field: "VmHWM" | "VmRSS"): number | undefined {
  try {
    const line = readFileSync(`/proc/${pid}/status`, "utf8").match(new RegExp(`${field}:\\s+(\\d+) kB`));
    return line ? Math.round(Number(line[1]) / 1024) : undefined;
  } catch {
    return undefined;
  }
}

const CLOCK_TICKS_PER_SECOND = 100;

function processFacts(pid: number): { cpuTicks: number; startedAt: number } | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return { cpuTicks: Number(fields[11]) + Number(fields[12]), startedAt: Number(fields[19]) };
  } catch {
    return undefined;
  }
}

export function cpuSeconds(pid: number): number | undefined {
  const facts = processFacts(pid);
  return facts && facts.cpuTicks / CLOCK_TICKS_PER_SECOND;
}

export interface World {
  rpcUrl: string;
  manifestPath: string;
  databaseUrl: string;
}

export async function moveHistory(databaseUrl: string): Promise<string> {
  const child = Bun.spawn([binary, "move-history"], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stderr: "pipe",
  });
  const errors = await new Response(child.stderr).text();
  if ((await child.exited) !== 0) throw new Error(`herald-rs move-history exited ${child.exitCode}: ${errors}`);
  return new Response(child.stdout).text();
}

export interface Seat {
  port: number;
  directory: string;
}

export function handoverSeat(): Seat {
  const directory = mkdtempSync(join(tmpdir(), "herald-seat-"));
  own(() => rmSync(directory, { recursive: true, force: true }));
  return { port: Number(freePort()), directory };
}

export function startHerald(
  phase: string,
  { rpcUrl, manifestPath, databaseUrl }: World,
  { port, directory }: Seat = handoverSeat(),
  deployment?: { address: string; zkube?: string; coreHost?: string },
) {
  manifests.set(databaseUrl, manifestPath);
  const log = join(out, `${phase}.log`);
  const releasePath = join(directory, `${phase}.json`);
  const document = JSON.parse(readFileSync(manifestPath, "utf8"));
  const address = document.world?.address ?? deployment?.address;
  if (!address) throw new Error("Missing Frontier deployment address");
  writeFileSync(
    releasePath,
    JSON.stringify({
      _platform: { registry: address },
      ...(deployment?.zkube
        ? {
            zkube: {
              slug: "zkube",
              status: "deployed",
              target: "games",
              chainId: document.shard.chainId,
              address: deployment.zkube,
            },
          }
        : {}),
      frontier: { slug: "frontier", status: "deployed", target: "games", chainId: document.shard.chainId, address },
    }),
  );
  for (const file of [log, `${log}.err`]) writeFileSync(file, "");
  const child = Bun.spawn([binary], {
    cwd: root,
    env: {
      ...process.env,
      CORE_HOST: deployment?.coreHost ?? "",
      NODE_RPC_URL: rpcUrl,
      POLL_INTERVAL_MS: "10",
      ATHANOR_RELEASE_FILE: releasePath,
      HERALD_PUBLIC_RPC_URL: rpcUrl,
      NATIVE_WORLD_MANIFEST: manifestPath,
      DATABASE_URL: databaseUrl,
      PORT: String(port),
      HANDOVER_DIRECTORY: directory,
      RPC_TRUSTED_PROXY: TRUSTED_PROXY,
    },
    stdout: Bun.file(log),
    stderr: Bun.file(`${log}.err`),
  });
  const release = own(() => {
    child.kill("SIGKILL");
    return child.exited;
  });
  const base = `http://127.0.0.1:${port}`;
  let peak: number | undefined;
  const readPeak = () => (peak = rssMiB(child.pid, "VmHWM") ?? peak);
  return {
    base,
    pid: child.pid,
    errors: `${log}.err`,
    log,
    signal: (signal: "SIGSTOP" | "SIGCONT") => child.kill(signal),
    async left() {
      const code = await child.exited;
      await release();
      if (code !== 0) throw new Error(`the replaced Herald exited ${code}; see ${log}.err`);
    },
    peak: readPeak,
    async untilConfirmed(head: number): Promise<number> {
      const started = performance.now();
      while (performance.now() - started < WAIT_MS) {
        readPeak();
        if (child.exitCode !== null)
          throw new Error(`Herald exited ${child.exitCode} before head ${head}; see ${log}.err`);
        if ((await confirmedBlock(base)) === head) return Math.round(performance.now() - started);
        await Bun.sleep(50);
      }
      throw new Error(`Herald did not confirm head ${head} in ${WAIT_MS} ms; see ${log}.err`);
    },
    async stop(signal: "SIGKILL" | "SIGTERM") {
      child.kill(signal);
      await child.exited;
      await release();
    },
  };
}

export type Herald = ReturnType<typeof startHerald>;

export interface SnapshotPath {
  built: number;
  caught_up: number;
  resumed: number;
}

async function confirmedBlock(base: string): Promise<number | undefined> {
  try {
    return ((await (await fetch(`${base}/health`)).json()) as { confirmed_block?: number }).confirmed_block;
  } catch {
    return undefined;
  }
}
