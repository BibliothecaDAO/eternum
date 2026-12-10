import { SQL } from "bun";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { readRecording, startFakeMadara } from "./fake-madara";

const root = resolve(import.meta.dir, "../../..");
const data = process.env.HERALD_RS_DATA!;
const out = process.env.HERALD_RS_OUT!;
const binary = join(root, "apps/herald-rs/target/release/herald-rs");
const manifestPath = join(data, "native-world.json");
const CHECKPOINT_BLOCK = 722_442;
const WAIT_MS = 20 * 60_000;

type Herald = "ts" | "rs";
interface Checkpoint {
  version: number;
  native_schema_identity: string;
  world_address: string;
  models: { model: string; rows: { entity_id: string; key: unknown; value: unknown }[] }[];
}

function command(args: string[]): string {
  const result = Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`${args.join(" ")}: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

async function startPostgres() {
  const id = command([
    "docker",
    "run",
    "--rm",
    "--detach",
    "--publish",
    "127.0.0.1::5432",
    "--env",
    "POSTGRES_PASSWORD=herald",
    "postgres:17",
  ]);
  const stop = () => Bun.spawnSync(["docker", "rm", "--force", id], { stdout: "ignore", stderr: "ignore" });
  const port = command(["docker", "port", id, "5432/tcp"]).split(":").at(-1);
  for (let attempt = 0; attempt < 60; attempt++) {
    if (Bun.spawnSync(["docker", "exec", id, "pg_isready", "-U", "postgres"]).exitCode === 0) {
      const url = (database: string) => `postgres://postgres:herald@127.0.0.1:${port}/${database}`;
      const admin = new SQL(url("postgres"));
      for (let ready = 0; ; ready++) {
        try {
          await admin.unsafe("SELECT 1");
          break;
        } catch (error) {
          if (ready > 30) throw error;
          await Bun.sleep(500);
        }
      }
      for (const herald of ["ts", "rs"]) await admin.unsafe(`CREATE DATABASE herald_${herald}`);
      await admin.close();
      return { url, stop };
    }
    await Bun.sleep(1000);
  }
  stop();
  throw new Error("Postgres did not become ready");
}

async function seed(url: string, chain: string, world: string) {
  const sql = new SQL(url);
  await sql.unsafe(`CREATE TABLE herald_fold_checkpoints (
    chain TEXT NOT NULL, world_address TEXT NOT NULL, confirmed_block BIGINT NOT NULL, payload BYTEA NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (chain, world_address))`);
  await sql.unsafe(`CREATE TABLE herald_history_progress (
    chain TEXT NOT NULL, world_address TEXT NOT NULL, complete_through_block BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), frontier_ranks_through_block BIGINT, PRIMARY KEY (chain, world_address))`);
  const payload = readFileSync(join(data, "fold.json.gz"));
  await sql`INSERT INTO herald_fold_checkpoints (chain, world_address, confirmed_block, payload) VALUES (${chain}, ${world}, ${CHECKPOINT_BLOCK}, ${payload})`;
  await sql`INSERT INTO herald_history_progress (chain, world_address, complete_through_block, frontier_ranks_through_block) VALUES (${chain}, ${world}, ${CHECKPOINT_BLOCK}, ${CHECKPOINT_BLOCK})`;
  await sql.close();
}

async function savedCheckpoint(url: string): Promise<{ block: number; payload: Buffer } | undefined> {
  const sql = new SQL(url);
  try {
    const rows = await sql`SELECT confirmed_block, payload FROM herald_fold_checkpoints`;
    return rows[0] ? { block: Number(rows[0].confirmed_block), payload: Buffer.from(rows[0].payload) } : undefined;
  } finally {
    await sql.close();
  }
}

function peakRssMiB(pid: number): number | undefined {
  try {
    const line = readFileSync(`/proc/${pid}/status`, "utf8").match(/VmHWM:\s+(\d+) kB/);
    return line ? Math.round(Number(line[1]) / 1024) : undefined;
  } catch {
    return undefined;
  }
}

async function runHerald(
  herald: Herald,
  phase: string,
  env: Record<string, string>,
  databaseUrl: string,
  target: number,
) {
  const log = join(out, `${herald}-${phase}.log`);
  const args = herald === "ts" ? ["bun", "run", "src/server.ts"] : [binary];
  const started = performance.now();
  const child = Bun.spawn(args, {
    cwd: herald === "ts" ? join(root, "apps/herald") : root,
    env: { ...process.env, ...env, DATABASE_URL: databaseUrl },
    stdout: Bun.file(log),
    stderr: Bun.file(`${log}.err`),
  });
  let peak: number | undefined;
  try {
    while (performance.now() - started < WAIT_MS) {
      peak = peakRssMiB(child.pid) ?? peak;
      const saved = await savedCheckpoint(databaseUrl).catch(() => undefined);
      if (saved?.block === target)
        return { ms: Math.round(performance.now() - started), peakRssMiB: peak, payload: saved.payload };
      if (child.exitCode !== null && saved?.block !== target)
        throw new Error(`${herald} exited ${child.exitCode} before block ${target}; see ${log}.err`);
      await Bun.sleep(250);
    }
    throw new Error(`${herald} did not reach block ${target} in ${WAIT_MS} ms`);
  } finally {
    child.kill("SIGKILL");
    await child.exited;
  }
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

function compareCheckpoints(ts: Checkpoint, rs: Checkpoint) {
  const differences: string[] = [];
  for (const field of ["version", "native_schema_identity", "world_address"] as const)
    if (ts[field] !== rs[field]) differences.push(`header ${field}: ${ts[field]} != ${rs[field]}`);
  const tsModels = new Map(ts.models.map((model) => [model.model, model.rows]));
  const rsModels = new Map(rs.models.map((model) => [model.model, model.rows]));
  let rows = 0;
  for (const name of new Set([...tsModels.keys(), ...rsModels.keys()])) {
    const left = new Map((tsModels.get(name) ?? []).map((row) => [row.entity_id, canonical(row)]));
    const right = new Map((rsModels.get(name) ?? []).map((row) => [row.entity_id, canonical(row)]));
    if (!tsModels.has(name) || !rsModels.has(name)) differences.push(`${name}: present in one checkpoint only`);
    for (const [entity, row] of left) {
      rows++;
      const other = right.get(entity);
      if (other === undefined) differences.push(`${name} ${entity}: missing in rs`);
      else if (other !== row) differences.push(`${name} ${entity}: ts ${row.slice(0, 400)} rs ${other.slice(0, 400)}`);
    }
    for (const entity of right.keys()) if (!left.has(entity)) differences.push(`${name} ${entity}: missing in ts`);
  }
  return { models: tsModels.size, rows, differences };
}

async function phase(
  name: string,
  target: number,
  urls: Record<Herald, string>,
  env: Record<string, string>,
  fake: ReturnType<typeof startFakeMadara>,
) {
  fake.setHead(target);
  const [ts, rs] = await Promise.all([
    runHerald("ts", name, env, urls.ts, target),
    runHerald("rs", name, env, urls.rs, target),
  ]);
  const parse = (payload: Buffer) => JSON.parse(gunzipSync(payload).toString("utf8")) as Checkpoint;
  const result = compareCheckpoints(parse(ts.payload), parse(rs.payload));
  return {
    phase: name,
    target,
    models: result.models,
    rows: result.rows,
    mismatches: result.differences.length,
    examples: result.differences.slice(0, 20),
    ts: { reachedMs: ts.ms, peakRssMiB: ts.peakRssMiB },
    rs: { reachedMs: rs.ms, peakRssMiB: rs.peakRssMiB },
  };
}

async function main() {
  mkdirSync(out, { recursive: true });
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const chain = manifest.shard.chainId as string;
  const world = `0x${BigInt(manifest.world.address).toString(16)}`;
  const pinned = readFileSync(join(import.meta.dir, "data.sha256"), "utf8")
    .trim()
    .split("\n");
  const recording = pinned.map((line) => line.split(/\s+/)[1]!).filter((file) => file.endsWith(".jsonl"));
  const blocks = readRecording(recording.map((file) => join(data, file)));
  const last = Math.max(...blocks.keys());
  const fake = startFakeMadara({ blocks, chainId: chain, head: CHECKPOINT_BLOCK + 1 });
  const postgres = await startPostgres();
  try {
    const urls = { ts: postgres.url("herald_ts"), rs: postgres.url("herald_rs") };
    await seed(urls.ts, chain, world);
    await seed(urls.rs, chain, world);
    const env = {
      HERALD_RPC_URL: fake.url,
      HERALD_PUBLIC_RPC_URL: fake.url,
      NATIVE_WORLD_MANIFEST: manifestPath,
      PORT: String(20_000 + Math.floor(Math.random() * 20_000)),
    };
    const results = [
      await phase("restore", CHECKPOINT_BLOCK + 1, urls, env, fake),
      await phase("replay", last, urls, env, fake),
    ];
    const report = {
      checkpointBlock: CHECKPOINT_BLOCK,
      replayedBlocks: last - CHECKPOINT_BLOCK,
      results,
      rpc: fake.requests(),
    };
    writeFileSync(join(out, "fold.json"), JSON.stringify(report, null, 2) + "\n");
    for (const result of results)
      console.log(
        `${result.phase} block ${result.target}: ${result.models} models, ${result.rows} rows, ${result.mismatches} mismatches; ` +
          `ts ${result.ts.reachedMs} ms ${result.ts.peakRssMiB} MiB, rs ${result.rs.reachedMs} ms ${result.rs.peakRssMiB} MiB`,
      );
    for (const example of results.flatMap((result) => result.examples)) console.log(example);
    if (results.some((result) => result.mismatches > 0)) process.exit(1);
  } finally {
    postgres.stop();
    fake.stop();
  }
}

await main();
