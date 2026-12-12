import { SQL } from "bun";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { readRecording, startFakeMadara, type RecordedBlock } from "./fake-madara";
import { releaseRulesChain } from "./release-rules";
import { FRONTIER_PATHS, FRONTIER_PLAYER_REVIEW, FRONTIER_REVIEW_PATHS, frontierChain, streamClose } from "./frontier";
import { checkpointDifferences, compareQueries, TRUSTED_PROXY } from "./query";
import { HERALD_GAME_FINALIZED_CLOSE } from "../../../packages/core/src/sync/herald-http-types";
import { felt, readPreconfirmed, type PreconfirmedRecording } from "./preconfirmed";
import { compareHistoryTables } from "./history";
import { uncoveredSources } from "./sources";
import { shadowRound } from "./shadow";
import {
  advanceHeads,
  clientUrls,
  copiedBlocks,
  copiedCheckpoint,
  gameIds,
  headLatencies,
  LOAD_HEADS,
  openClients,
  budgetDifferences,
  quantiles,
  readRoutes,
  startLoadNode,
  SCENARIOS,
  SOURCE_GAME,
  type Scenario,
} from "./load";
import {
  activeSenders,
  homeRingAnswer,
  misjudgedFlickers,
  streamSubjects,
  untilSettled,
  watchStreams,
} from "./streams";
import {
  canonical,
  compareRoutes,
  confirmedBlock,
  readFacts,
  routePaths,
  sharedHealth,
  watchDirectory,
  type RouteResult,
  type StreamStep,
} from "./routes";

const root = resolve(import.meta.dir, "../../..");
const data = process.env.HERALD_RS_DATA!;
const out = process.env.HERALD_RS_OUT!;
const binary = join(root, "apps/herald-rs/target/release/herald-rs");
const manifestPath = join(data, "native-world.json");
const CHECKPOINT_BLOCK = 722_442;
const WAIT_MS = 20 * 60_000;
const STREAM_WAIT_MS = 2_000;
const LIVE_BLOCKS = 600;
const LIVE_STEPS = [1, 2, 3, 10, 50, 150, 300, LIVE_BLOCKS];
const SHADOW_WATCH_MS = 10_000;
const DATABASE_CUT_STEP = 50;
const DATABASE_CUT_WAIT_MS = 30_000;

type Herald = "ts" | "rs";
interface Checkpoint {
  version: number;
  native_schema_identity: string;
  world_address: string;
  models: { model: string; rows: { entity_id: string; key: unknown; value: unknown }[] }[];
}

const owned = new Set<() => unknown>();

function own(stop: () => unknown): () => unknown {
  owned.add(stop);
  return () => {
    owned.delete(stop);
    return stop();
  };
}

async function releaseOwned() {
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

function command(args: string[]): string {
  const result = Bun.spawnSync(args, { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw new Error(`${args.join(" ")}: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

async function startPostgres() {
  const port = String(freePort());
  const id = command([
    "docker",
    "run",
    "--rm",
    "--detach",
    "--network",
    "host",
    "--env",
    "POSTGRES_PASSWORD=herald",
    "postgres:17",
    "-c",
    "listen_addresses=127.0.0.1",
    "-c",
    `port=${port}`,
  ]);
  const stop = own(() => Bun.spawnSync(["docker", "rm", "--force", id], { stdout: "ignore", stderr: "ignore" }));
  try {
    return { url: await openDatabases(id, port) };
  } catch (error) {
    stop();
    throw error;
  }
}

async function openDatabases(container: string, port: string) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const probe = ["pg_isready", "-U", "postgres", "-h", "127.0.0.1", "-p", port];
    if (Bun.spawnSync(["docker", "exec", container, ...probe]).exitCode === 0) {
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
      for (const database of [
        "herald_ts",
        "herald_rs",
        "herald_ts_rules",
        "herald_rs_rules",
        "herald_ts_overlay",
        "herald_rs_overlay",
        "herald_ts_frontier",
        "herald_rs_frontier",
        ...loadDatabases(),
      ])
        await admin.unsafe(`CREATE DATABASE ${database}`);
      await admin.close();
      return url;
    }
    await Bun.sleep(1000);
  }
  throw new Error("Postgres did not become ready");
}

async function createTables(url: string) {
  const sql = new SQL(url);
  await sql.unsafe(`CREATE TABLE herald_fold_checkpoints (
    chain TEXT NOT NULL, world_address TEXT NOT NULL, confirmed_block BIGINT NOT NULL, payload BYTEA NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (chain, world_address))`);
  await sql.unsafe(`CREATE TABLE herald_history_progress (
    chain TEXT NOT NULL, world_address TEXT NOT NULL, complete_through_block BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), frontier_ranks_through_block BIGINT, PRIMARY KEY (chain, world_address))`);
  await sql.close();
}

async function seed(url: string, chain: string, world: string, file = "fold.json.gz", block = CHECKPOINT_BLOCK) {
  await seedCheckpoint(url, chain, world, readFileSync(join(data, file)), block);
}

async function seedCheckpoint(url: string, chain: string, world: string, payload: Buffer, block: number) {
  await createTables(url);
  const sql = new SQL(url);
  await sql`INSERT INTO herald_fold_checkpoints (chain, world_address, confirmed_block, payload) VALUES (${chain}, ${world}, ${block}, ${payload})`;
  await sql`INSERT INTO herald_history_progress (chain, world_address, complete_through_block, frontier_ranks_through_block) VALUES (${chain}, ${world}, ${block}, ${block})`;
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

function peakRssMiB(pid: number, field = "VmHWM"): number | undefined {
  try {
    const line = readFileSync(`/proc/${pid}/status`, "utf8").match(new RegExp(`${field}:\\s+(\\d+) kB`));
    return line ? Math.round(Number(line[1]) / 1024) : undefined;
  } catch {
    return undefined;
  }
}

function startHerald(herald: Herald, phase: string, env: Record<string, string>, databaseUrl: string) {
  const log = join(out, `${herald}-${phase}.log`);
  const args = herald === "ts" ? ["bun", "run", "src/server.ts"] : [binary];
  const child = Bun.spawn(args, {
    cwd: herald === "ts" ? join(root, "apps/herald") : root,
    env: {
      ...process.env,
      ...env,
      DATABASE_URL: databaseUrl,
      PORT: env[`PORT_${herald}`]!,
      RPC_TRUSTED_PROXY: TRUSTED_PROXY,
    },
    stdout: Bun.file(log),
    stderr: Bun.file(`${log}.err`),
  });
  const release = own(() => {
    child.kill("SIGKILL");
    return child.exited;
  });
  let peak: number | undefined;
  return {
    child,
    log,
    peak: () => (peak = peakRssMiB(child.pid) ?? peak),
    stop: async (signal: "SIGKILL" | "SIGTERM") => {
      child.kill(signal);
      await child.exited;
      await release();
    },
  };
}

async function runHerald(
  herald: Herald,
  phase: string,
  env: Record<string, string>,
  databaseUrl: string,
  target: number,
) {
  const started = performance.now();
  const running = startHerald(herald, phase, env, databaseUrl);
  try {
    while (performance.now() - started < WAIT_MS) {
      running.peak();
      const saved = await savedCheckpoint(databaseUrl).catch(() => undefined);
      if (saved?.block === target)
        return { ms: Math.round(performance.now() - started), peakRssMiB: running.peak(), payload: saved.payload };
      if (running.child.exitCode !== null)
        throw new Error(`${herald} exited ${running.child.exitCode} before block ${target}; see ${running.log}.err`);
      await Bun.sleep(250);
    }
    throw new Error(`${herald} did not reach block ${target} in ${WAIT_MS} ms`);
  } finally {
    await running.stop("SIGKILL");
  }
}

async function untilConfirmed(
  running: Record<Herald, ReturnType<typeof startHerald>>,
  bases: Record<Herald, string>,
  head: number,
) {
  const started = performance.now();
  const reached: Partial<Record<Herald, number>> = {};
  while (performance.now() - started < WAIT_MS) {
    for (const herald of ["ts", "rs"] as const) {
      running[herald].peak();
      if (running[herald].child.exitCode !== null)
        throw new Error(
          `${herald} exited ${running[herald].child.exitCode} at head ${head}; see ${running[herald].log}.err`,
        );
      if (reached[herald] === undefined && (await confirmedBlock(bases[herald])) === head)
        reached[herald] = Math.round(performance.now() - started);
    }
    if (reached.ts !== undefined && reached.rs !== undefined) return reached as Record<Herald, number>;
    await Bun.sleep(50);
  }
  throw new Error(`Heralds did not confirm head ${head} in ${WAIT_MS} ms`);
}

async function untilReviewsFrozen(bases: Record<Herald, string>): Promise<string[]> {
  const started = performance.now();
  const status = async (base: string) => (await fetch(`${base}${FRONTIER_PLAYER_REVIEW}`)).status;
  let answers = { ts: 0, rs: 0 };
  while (performance.now() - started < WAIT_MS) {
    answers = { ts: await status(bases.ts), rs: await status(bases.rs) };
    if (answers.ts === 200 && answers.rs === 200) return [];
    await Bun.sleep(50);
  }
  return [`the finished game's review was not served to a player: ts ${answers.ts} rs ${answers.rs}`];
}

async function untilStreamed(
  streams: Record<Herald, ReturnType<typeof watchDirectory>>,
  before: Record<Herald, number>,
): Promise<Record<Herald, boolean>> {
  const changed = () => ({
    ts: streams.ts.seen.messages > before.ts,
    rs: streams.rs.seen.messages > before.rs,
  });
  const started = performance.now();
  while (performance.now() - started < STREAM_WAIT_MS && !(changed().ts && changed().rs)) await Bun.sleep(25);
  return changed();
}

async function livePhase(
  start: number,
  last: number,
  facts: ReturnType<typeof readFacts>,
  urls: Record<Herald, string>,
  env: Record<string, string>,
  fake: ReturnType<typeof startFakeMadara>,
  liveBlocks: RecordedBlock[],
) {
  fake.setHead(start);
  const bases = { ts: `http://127.0.0.1:${env.PORT_ts}`, rs: `http://127.0.0.1:${env.PORT_rs}` };
  const running = { ts: startHerald("ts", "live", env, urls.ts), rs: startHerald("rs", "live", env, urls.rs) };
  const routes: RouteResult[] = [];
  const confirmations: { head: number; ts: number; rs: number }[] = [];
  const streams = { ts: watchDirectory(), rs: watchDirectory() };
  const streamSteps: StreamStep[] = [];
  const subjects = streamSubjects(facts.games, facts.players, activeSenders(liveBlocks));
  const games = watchStreams(subjects, bases);
  const unheard: string[] = [];
  const databaseCut: string[] = [];
  try {
    const ready = await untilConfirmed(running, bases, start);
    streams.ts.open(bases.ts);
    streams.rs.open(bases.rs);
    games.openWatched();
    const unsnapshotted = await games.watchedSnapshotted();
    await untilSettled(() => fake.requests().starknet_call ?? 0);
    games.openResumers();
    const unresumed = await games.resumersSnapshotted();
    if (unsnapshotted + unresumed > 0) unheard.push(`${unsnapshotted + unresumed} game streams sent no snapshot`);
    streamSteps.push({ head: start, ...(await untilStreamed(streams, { ts: 0, rs: 0 })) });
    const shadowing = shadowRound(bases, SHADOW_WATCH_MS).then(shadowResult, (error: unknown) => ({
      round: undefined,
      differences: [`the shadow round failed: ${error}`],
    }));
    for (const [index, step] of [0, ...LIVE_STEPS].entries()) {
      const head = Math.min(start + step, last);
      if (step > 0) {
        const before = { ts: streams.ts.seen.messages, rs: streams.rs.seen.messages };
        if (step === DATABASE_CUT_STEP) {
          await shadowing;
          databaseCut.push(...(await withDatabaseCut(urls.rs, running.rs.log, bases.rs, () => fake.setHead(head))));
        } else fake.setHead(head);
        confirmations.push({ head, ...(await untilConfirmed(running, bases, head)) });
        streamSteps.push({ head, ...(await untilStreamed(streams, before)) });
        const missing = await games.heard(head);
        if (missing > 0) unheard.push(`${missing} game streams never heard head ${head}`);
      }
      games.step(index);
      routes.push(await compareRoutes(head, routePaths(facts, head === last), bases));
    }
    const shadow = await shadowing;
    const { unsnapshotted: refusedModels, ...query } = await compareQueries(facts, bases);
    const gameStreams = await games.compare();
    gameStreams.differences.unshift(...unheard);
    const stream = {
      header: { ts: streams.ts.seen.header, rs: streams.rs.seen.header },
      steps: streamSteps,
      differences: [
        ...streamSteps
          .filter((step, index) => step.ts !== step.rs || (index === 0 && !step.ts))
          .map((step) => `stream at ${step.head}: ts changed ${step.ts}, rs changed ${step.rs}`),
        ...(streams.ts.seen.header === streams.rs.seen.header
          ? []
          : [`stream header ts ${streams.ts.seen.header} rs ${streams.rs.seen.header}`]),
        ...[...streams.ts.seen.unexpected, ...streams.rs.seen.unexpected].map((message) => `stream sent ${message}`),
      ],
    };
    const peak = { ts: running.ts.peak(), rs: running.rs.peak() };
    await Promise.all([running.ts.stop("SIGTERM"), running.rs.stop("SIGTERM")]);
    const saved = { ts: await savedCheckpoint(urls.ts), rs: await savedCheckpoint(urls.rs) };
    const parse = (payload: Buffer) => JSON.parse(gunzipSync(payload).toString("utf8")) as Checkpoint;
    const tsCheckpoint = parse(saved.ts!.payload);
    const shutdown = compareCheckpoints(tsCheckpoint, parse(saved.rs!.payload));
    const history = await compareHistoryTables(urls);
    shutdown.differences.push(...history.differences);
    if (saved.ts!.block !== last || saved.rs!.block !== last)
      shutdown.differences.push(
        `shutdown checkpoint blocks ts ${saved.ts!.block} rs ${saved.rs!.block}, expected ${last}`,
      );
    query.differences.push(...checkpointDifferences(tsCheckpoint, saved.ts!.block, refusedModels));
    const checkpointed = refusedModels.map(({ game, model, rows }) => `${model} in game ${game} (${rows.length} rows)`);
    return {
      ready,
      confirmations,
      routes,
      query: { ...query, checkpointed },
      stream,
      gameStreams,
      shadow,
      peak,
      shutdown,
      databaseCut,
      history: history.rows,
    };
  } finally {
    games.stop();
    streams.ts.stop();
    streams.rs.stop();
    await Promise.all([running.ts.stop("SIGKILL"), running.rs.stop("SIGKILL")]);
  }
}

async function withDatabaseCut(databaseUrl: string, log: string, base: string, advance: () => void): Promise<string[]> {
  const database = new URL(databaseUrl).pathname.slice(1);
  const admin = new SQL(databaseUrl.replace(/\/[^/]+$/, "/postgres"));
  try {
    await admin.unsafe(`ALTER DATABASE ${database} ALLOW_CONNECTIONS false`);
    await admin`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${database}`;
    advance();
    const unlogged = await untilLogged(`${log}.err`, ["herald_database_lost", "herald_database_unreachable"]);
    const health = await fetch(`${base}/health`).then((response) => response.json());
    return [
      ...unlogged.map((event) => `the Rust Herald never logged ${event} while its Postgres connections were cut`),
      ...(health.success === false && health.database_failure
        ? []
        : [
            `the Rust Herald's /health did not report its unreachable Postgres: ${JSON.stringify(health).slice(0, 200)}`,
          ]),
    ];
  } finally {
    await admin.unsafe(`ALTER DATABASE ${database} ALLOW_CONNECTIONS true`);
    await admin.close();
  }
}

async function untilLogged(path: string, events: string[]): Promise<string[]> {
  const started = performance.now();
  const missing = () => {
    const text = existsSync(path) ? readFileSync(path, "utf8") : "";
    return events.filter((event) => !text.includes(`"event":"${event}"`));
  };
  while (missing().length > 0 && performance.now() - started < DATABASE_CUT_WAIT_MS) await Bun.sleep(100);
  return missing();
}

interface OverlaySet {
  checkpoint: string;
  block: number;
  blocks: string[];
}

const PRECONFIRMED_RECORDING = "preconfirmed.jsonl";
const NOTIFICATION_GAP_MS = 20;
const OVERLAY_RESUME_HEADS = [0, 2, 10, 40];

function recordingSets(files: string[]) {
  const checkpoint = files.find((file) => /^fold-\d+\.json\.gz$/.test(file));
  if (!checkpoint || !files.includes(PRECONFIRMED_RECORDING))
    throw new Error(`data.sha256 pins no fold-<block>.json.gz beside ${PRECONFIRMED_RECORDING}`);
  const block = Number(checkpoint.match(/\d+/)![0]);
  const blockFiles = files.filter((file) => /^txs-\d+.*\.jsonl$/.test(file));
  const firstBlock = (file: string) => Number(file.match(/^txs-(\d+)/)![1]);
  const overlay: OverlaySet = { checkpoint, block, blocks: blockFiles.filter((file) => firstBlock(file) >= block) };
  return { replay: blockFiles.filter((file) => firstBlock(file) < block), overlay };
}

async function replayRecording(
  recording: PreconfirmedRecording,
  fake: ReturnType<typeof startFakeMadara>,
  running: Record<Herald, ReturnType<typeof startHerald>>,
  bases: Record<Herald, string>,
  games: ReturnType<typeof watchStreams>,
) {
  const unheard: string[] = [];
  const pushed = new Map<string, number>();
  let heads = 0;
  let last: number | undefined;
  for (const step of recording.steps) {
    if ("notification" in step) {
      await Bun.sleep(Math.min(Math.max(step.at - (last ?? step.at), 0), NOTIFICATION_GAP_MS));
      last = step.at;
      fake.push(step.notification);
      const result = step.notification.params.result as { transaction_hash?: string };
      if (step.notification.method === "starknet_subscriptionNewTransactionReceipts" && result.transaction_hash)
        pushed.set(felt(result.transaction_hash), performance.now());
      continue;
    }
    fake.setPreconfirmed(step.preconfirmed);
    fake.setHead(step.head);
    await untilConfirmed(running, bases, step.head);
    const missing = await games.heard(step.head);
    if (missing > 0) unheard.push(`${missing} game streams never heard head ${step.head}`);
    heads++;
    const mark = OVERLAY_RESUME_HEADS.indexOf(heads);
    if (mark > 0) games.step(mark);
  }
  await untilSettled(() => games.received());
  return { heads, unheard, pushed };
}

async function overlayPhase(
  set: OverlaySet,
  chain: string,
  world: string,
  postgres: Awaited<ReturnType<typeof startPostgres>>,
) {
  const checkpoint = JSON.parse(gunzipSync(readFileSync(join(data, set.checkpoint))).toString("utf8"));
  const facts = readFacts(checkpoint);
  const recording = readPreconfirmed(join(data, PRECONFIRMED_RECORDING));
  const blocks = readRecording(set.blocks.map((file) => join(data, file)));
  const start = recording.firstHead - 1;
  const fake = startFakeMadara({
    blocks,
    chainId: chain,
    head: start,
    call: (calldata) => homeRingAnswer(facts.rules, calldata),
  });
  const stopFake = own(() => fake.stop());
  fake.setPreconfirmed(recording.initial);
  const urls = { ts: postgres.url("herald_ts_overlay"), rs: postgres.url("herald_rs_overlay") };
  await seed(urls.ts, chain, world, set.checkpoint, set.block);
  await seed(urls.rs, chain, world, set.checkpoint, set.block);
  const env = {
    HERALD_RPC_URL: fake.url,
    HERALD_PUBLIC_RPC_URL: fake.url,
    NATIVE_WORLD_MANIFEST: manifestPath,
    PORT_ts: String(freePort()),
    PORT_rs: String(freePort()),
  };
  const bases = { ts: `http://127.0.0.1:${env.PORT_ts}`, rs: `http://127.0.0.1:${env.PORT_rs}` };
  const running = { ts: startHerald("ts", "overlay", env, urls.ts), rs: startHerald("rs", "overlay", env, urls.rs) };
  const games = watchStreams(streamSubjects(facts.games, facts.players, recording.senders), bases, "by head");
  try {
    await untilConfirmed(running, bases, start);
    games.openWatched();
    const unsnapshotted = await games.watchedSnapshotted();
    await untilSettled(() => fake.requests().starknet_call ?? 0);
    games.openResumers();
    const unresumed = await games.resumersSnapshotted();
    games.step(0);
    const replayed = await replayRecording(recording, fake, running, bases, games);
    const gameStreams = await games.compare();
    if (unsnapshotted + unresumed > 0)
      replayed.unheard.push(`${unsnapshotted + unresumed} game streams sent no snapshot`);
    gameStreams.differences.unshift(...replayed.unheard);
    if (gameStreams.preconfirmedDiffs === 0 || gameStreams.statuses === 0)
      gameStreams.differences.push(
        `the overlay phase streamed ${gameStreams.preconfirmedDiffs} pre-confirmed diffs and ${gameStreams.statuses} transaction statuses; it proves nothing without both`,
      );
    const { acting, snapshots } = await streamHealth(bases.rs);
    if (snapshots.caught_up === 0)
      gameStreams.differences.push(
        "no stream client of the overlay phase was caught up with changes published while its snapshot was built, so that path went untested",
      );
    const seen = games.actingLatency(replayed.pushed, recording.senderOf);
    if (acting.receipt_to_socket_ms.samples === 0)
      gameStreams.differences.push("the overlay phase never reached an acting player's stream, so it measured nothing");
    const peak = { ts: running.ts.peak(), rs: running.rs.peak() };
    await Promise.all([running.ts.stop("SIGTERM"), running.rs.stop("SIGTERM")]);
    const saved = { ts: await savedCheckpoint(urls.ts), rs: await savedCheckpoint(urls.rs) };
    const parse = (payload: Buffer) => JSON.parse(gunzipSync(payload).toString("utf8")) as Checkpoint;
    const shutdown = compareCheckpoints(parse(saved.ts!.payload), parse(saved.rs!.payload));
    shutdown.differences.push(...(await compareHistoryTables(urls)).differences);
    if (saved.ts!.block !== recording.lastHead || saved.rs!.block !== recording.lastHead)
      shutdown.differences.push(
        `overlay shutdown checkpoint blocks ts ${saved.ts!.block} rs ${saved.rs!.block}, expected ${recording.lastHead}`,
      );
    return {
      recording,
      heads: replayed.heads,
      gameStreams,
      acting,
      snapshots,
      seen,
      shutdown,
      peak,
      rpc: fake.requests(),
    };
  } finally {
    games.stop();
    await Promise.all([running.ts.stop("SIGKILL"), running.rs.stop("SIGKILL")]);
    stopFake();
  }
}

interface ActingPath {
  receipts: number;
  sender_unknown: number;
  receipt_to_socket_ms: { samples: number; p50: number | null; p99: number | null };
}

async function streamHealth(base: string): Promise<{ acting: ActingPath; snapshots: { caught_up: number } }> {
  return (await (await fetch(`${base}/health`)).json()) as { acting: ActingPath; snapshots: { caught_up: number } };
}

function reportOverlay(overlay: Awaited<ReturnType<typeof overlayPhase>>) {
  const { recording, gameStreams: streams, acting, snapshots, seen, shutdown, peak } = overlay;
  const latency = acting.receipt_to_socket_ms;
  const client = (herald: Herald) =>
    `${herald} p50 ${seen[herald].p50} ms p99 ${seen[herald].p99} ms max ${seen[herald].max} ms over ${seen[herald].samples}`;
  console.log(
    `overlay heads ${recording.firstHead}-${recording.lastHead}: ${overlay.heads} heads, ${recording.notifications} pre-confirmed notifications (${recording.failedReads} recorded reads failed); ` +
      `game streams ${streams.subjects} subjects (${streams.resumed} killed and resumed), messages ts ${streams.messages.ts} rs ${streams.messages.rs} (both: ${streams.kinds}; ${streams.preconfirmedDiffs} pre-confirmed diffs and ${streams.statuses} statuses per Herald; clock heads ts ${streams.clockHeads.ts} rs ${streams.clockHeads.rs}, set aside), compared by state at each head and message set, rows that flickered ts ${streams.flickers.ts} rs ${streams.flickers.rs}, ${streams.differences.length} mismatches; ` +
      `acting player, node push to the sender's client (receipts paced at their recorded gaps up to ${NOTIFICATION_GAP_MS} ms): ${client("ts")}, ${client("rs")}; ` +
      `acting player (rs /health): ${acting.receipts} pre-confirmed receipts, ${acting.sender_unknown} before their transaction named the sender, receipt to socket p50 ${latency.p50} ms p99 ${latency.p99} ms over ${latency.samples} sends; ${snapshots.caught_up} new stream clients caught up after their snapshot; ` +
      `shutdown checkpoint ${shutdown.rows} rows ${shutdown.differences.length} mismatches; peak ts ${peak.ts} MiB rs ${peak.rs} MiB`,
  );
  return overlay;
}

const HALT_WAIT_MS = 60_000;
const UNKNOWN_MODEL = "0xdead";

function rejectedBlock(previous: RecordedBlock, world: string): RecordedBlock {
  const schema = JSON.parse(readFileSync(join(root, "contracts/l3/world-native/schema/schema.json"), "utf8"));
  const rowSet = schema.games.events.find((event: { name: string }) => event.name === "RowSet");
  const number = previous.header.block_number + 1;
  const transaction = `0x${number.toString(16).padStart(62, "a")}`;
  return {
    header: {
      ...previous.header,
      block_number: number,
      block_hash: `0x${number.toString(16).padStart(62, "b")}`,
      parent_hash: previous.header.block_hash,
      timestamp: Number(previous.header.timestamp) + 1,
      transactions: [transaction],
    },
    events: [
      {
        block_number: number,
        transaction_hash: transaction,
        transaction_index: 0,
        event_index: 0,
        from_address: world,
        keys: [...rowSet.prefix, "0x1", UNKNOWN_MODEL],
        data: ["0x0", "0x0"],
      },
    ],
    transactions: [{ transaction_hash: transaction, type: "INVOKE", sender_address: world, calldata: [] }],
  };
}

async function untilHalted(running: Record<Herald, ReturnType<typeof startHerald>>, bases: Record<Herald, string>) {
  const started = performance.now();
  const health = async (herald: Herald) => {
    if (running[herald].child.exitCode !== null)
      throw new Error(`${herald} exited ${running[herald].child.exitCode}; see ${running[herald].log}.err`);
    const response = await fetch(`${bases[herald]}/health`).catch(async (error) => {
      await Promise.race([running[herald].child.exited, Bun.sleep(5_000)]);
      throw new Error(
        `${herald} stopped answering (${error}), exit ${running[herald].child.exitCode}; see ${running[herald].log}.err`,
      );
    });
    return { status: response.status, body: canonical(sharedHealth(await response.json())) };
  };
  while (performance.now() - started < HALT_WAIT_MS) {
    const answers = { ts: await health("ts"), rs: await health("rs") };
    if (answers.ts.status === 503 && answers.rs.status === 503) return answers;
    await Bun.sleep(100);
  }
  return { ts: await health("ts"), rs: await health("rs") };
}

async function rejectionPhase(
  last: number,
  blocks: Map<number, RecordedBlock>,
  world: string,
  urls: Record<Herald, string>,
  env: Record<string, string>,
  fake: ReturnType<typeof startFakeMadara>,
) {
  fake.addBlock(rejectedBlock(blocks.get(last)!, world));
  fake.setHead(last);
  const bases = { ts: `http://127.0.0.1:${env.PORT_ts}`, rs: `http://127.0.0.1:${env.PORT_rs}` };
  const running = {
    ts: startHerald("ts", "rejection", env, urls.ts),
    rs: startHerald("rs", "rejection", env, urls.rs),
  };
  try {
    await untilConfirmed(running, bases, last);
    fake.setHead(last + 1);
    const health = await untilHalted(running, bases);
    await Promise.all([running.ts.stop("SIGTERM"), running.rs.stop("SIGTERM")]);
    const saved = { ts: await savedCheckpoint(urls.ts), rs: await savedCheckpoint(urls.rs) };
    const differences = [
      ...(["ts", "rs"] as const)
        .filter((herald) => health[herald].status !== 503)
        .map((herald) => `rejection: ${herald} health ${health[herald].status}, not halted`),
      ...(health.ts.body === health.rs.body ? [] : [`rejection: health ts ${health.ts.body} rs ${health.rs.body}`]),
      ...(["ts", "rs"] as const)
        .filter((herald) => saved[herald]?.block !== last)
        .map((herald) => `rejection: ${herald} saved its checkpoint at ${saved[herald]?.block}, not ${last}`),
    ];
    return { block: last + 1, health: health.ts.body, differences };
  } finally {
    await Promise.all([running.ts.stop("SIGKILL"), running.rs.stop("SIGKILL")]);
  }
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
  const history = await compareHistoryTables(urls);
  const differences = [...result.differences, ...history.differences];
  return {
    phase: name,
    target,
    models: result.models,
    rows: result.rows,
    history: history.rows,
    mismatches: differences.length,
    examples: differences.slice(0, 20),
    ts: { reachedMs: ts.ms, peakRssMiB: ts.peakRssMiB },
    rs: { reachedMs: rs.ms, peakRssMiB: rs.peakRssMiB },
  };
}

function freePort(): number {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const port = probe.port;
  probe.stop(true);
  return port;
}

async function rulesPhase(postgres: Awaited<ReturnType<typeof startPostgres>>, ports: Record<string, string>) {
  const chain = releaseRulesChain();
  const manifest = join(out, "release-rules-world.json");
  writeFileSync(manifest, JSON.stringify(chain.document));
  const fake = startFakeMadara({ blocks: chain.blocks, chainId: chain.chainId, head: 0 });
  const stopFake = own(() => fake.stop());
  try {
    const urls = { ts: postgres.url("herald_ts_rules"), rs: postgres.url("herald_rs_rules") };
    await createTables(urls.ts);
    await createTables(urls.rs);
    const env = {
      ...ports,
      HERALD_RPC_URL: fake.url,
      HERALD_PUBLIC_RPC_URL: fake.url,
      NATIVE_WORLD_MANIFEST: manifest,
    };
    return await phase("rules", chain.last, urls, env, fake);
  } finally {
    stopFake();
  }
}

async function frontierPhase(postgres: Awaited<ReturnType<typeof startPostgres>>, ports: Record<string, string>) {
  const chain = await frontierChain();
  const manifest = join(out, "frontier-world.json");
  writeFileSync(manifest, JSON.stringify(chain.document));
  const fake = startFakeMadara({ blocks: chain.blocks, chainId: chain.chainId, head: chain.replayedTo });
  const stopFake = own(() => fake.stop());
  const urls = { ts: postgres.url("herald_ts_frontier"), rs: postgres.url("herald_rs_frontier") };
  for (const url of Object.values(urls))
    await seedCheckpoint(url, chain.chainId, chain.world, chain.checkpoint.payload, chain.checkpoint.block);
  const env: Record<string, string> = {
    ...ports,
    HERALD_RPC_URL: fake.url,
    HERALD_PUBLIC_RPC_URL: fake.url,
    NATIVE_WORLD_MANIFEST: manifest,
  };
  const bases = { ts: `http://127.0.0.1:${env.PORT_ts}`, rs: `http://127.0.0.1:${env.PORT_rs}` };
  try {
    const live = await frontierHeads(chain, urls, env, bases, fake);
    const restarted = await frontierRestart(chain.last, urls, env, bases);
    const routes = [...live.routes, restarted];
    const differences = [...routes.flatMap((route) => route.mismatches), ...live.differences];
    return { heads: `${chain.replayedTo}-${chain.last}`, routes, history: live.history, differences };
  } finally {
    stopFake();
  }
}

async function frontierHeads(
  chain: Awaited<ReturnType<typeof frontierChain>>,
  urls: Record<Herald, string>,
  env: Record<string, string>,
  bases: Record<Herald, string>,
  fake: ReturnType<typeof startFakeMadara>,
) {
  const running = { ts: startHerald("ts", "frontier", env, urls.ts), rs: startHerald("rs", "frontier", env, urls.rs) };
  try {
    const routes: RouteResult[] = [];
    for (let head = chain.replayedTo; head <= chain.last; head++) {
      fake.setHead(head);
      await untilConfirmed(running, bases, head);
      routes.push(await compareRoutes(head, [...FRONTIER_PATHS], bases));
    }
    const frozen = await untilReviewsFrozen(bases);
    routes.push(await compareRoutes(chain.last, [...FRONTIER_REVIEW_PATHS], bases));
    const closes = { ts: await streamClose(bases.ts), rs: await streamClose(bases.rs) };
    await Promise.all([running.ts.stop("SIGTERM"), running.rs.stop("SIGTERM")]);
    const saved = { ts: await savedCheckpoint(urls.ts), rs: await savedCheckpoint(urls.rs) };
    const parse = (payload: Buffer) => JSON.parse(gunzipSync(payload).toString("utf8")) as Checkpoint;
    const shutdown = compareCheckpoints(parse(saved.ts!.payload), parse(saved.rs!.payload));
    const history = await compareHistoryTables(urls);
    const differences = [...shutdown.differences, ...history.differences, ...frozen];
    if (closes.ts !== closes.rs || !closes.ts.startsWith(`${HERALD_GAME_FINALIZED_CLOSE} `))
      differences.push(`finalized stream close: ts ${closes.ts} | rs ${closes.rs}`);
    if (history.rows.herald_frontier_day_ranks === 0 || history.rows.herald_game_review_snapshots === 0)
      differences.push(`the Frontier chain wrote no day ranks or no review snapshot: ${historyCounts(history.rows)}`);
    return { routes, history: history.rows, differences };
  } finally {
    await Promise.all([running.ts.stop("SIGKILL"), running.rs.stop("SIGKILL")]);
  }
}

async function frontierRestart(
  last: number,
  urls: Record<Herald, string>,
  env: Record<string, string>,
  bases: Record<Herald, string>,
) {
  const running = {
    ts: startHerald("ts", "frontier-restart", env, urls.ts),
    rs: startHerald("rs", "frontier-restart", env, urls.rs),
  };
  try {
    await untilConfirmed(running, bases, last);
    return await compareRoutes(last, [...FRONTIER_PATHS, ...FRONTIER_REVIEW_PATHS], bases);
  } finally {
    await Promise.all([running.ts.stop("SIGKILL"), running.rs.stop("SIGKILL")]);
  }
}

function reportFrontier(frontier: Awaited<ReturnType<typeof frontierPhase>>) {
  const reads = frontier.routes.reduce((sum, route) => sum + route.paths, 0);
  console.log(
    `frontier heads ${frontier.heads} and a restart: ${reads} route reads, history ${historyCounts(frontier.history)}, ${frontier.differences.length} mismatches`,
  );
  return frontier;
}

const loadDatabase = (scenario: number, herald: Herald) => `herald_${herald}_load_${scenario}`;

function loadDatabases(): string[] {
  return SCENARIOS.flatMap((scenario, index) => scenario.heralds.map((herald) => loadDatabase(index, herald)));
}

interface LoadInput {
  chain: string;
  world: string;
  checkpoint: Checkpoint;
  blocks: Map<number, RecordedBlock>;
  facts: ReturnType<typeof readFacts>;
  postgres: Awaited<ReturnType<typeof startPostgres>>;
}

function loadBlocks(input: LoadInput, games: bigint[]): Map<number, RecordedBlock> {
  const schema = JSON.parse(readFileSync(join(root, "contracts/l3/world-native/schema/schema.json"), "utf8")) as {
    models: { identity: string; keys: { name: string }[] }[];
  };
  const gameModels = new Set(
    schema.models.filter((model) => model.keys[0]?.name === "game_id").map((model) => BigInt(model.identity)),
  );
  const window = [...input.blocks].filter(
    ([number]) => number >= CHECKPOINT_BLOCK && number <= CHECKPOINT_BLOCK + LOAD_HEADS,
  );
  return copiedBlocks(new Map(window), games, gameModels);
}

async function loadRun(input: LoadInput, scenario: Scenario, index: number, herald: Herald, payload: Buffer) {
  const games = gameIds(scenario.games);
  const sourceRules = input.facts.rules.get(SOURCE_GAME.toString())!;
  const rules = new Map(games.map((game) => [game.toString(), sourceRules]));
  const fake = await startLoadNode(loadBlocks(input, games), input.chain, CHECKPOINT_BLOCK, rules);
  const stopFake = own(() => fake.stop());
  const url = input.postgres.url(loadDatabase(index, herald));
  await seedCheckpoint(url, input.chain, input.world, payload, CHECKPOINT_BLOCK);
  const port = String(freePort());
  const env = { HERALD_RPC_URL: fake.url, HERALD_PUBLIC_RPC_URL: fake.url, NATIVE_WORLD_MANIFEST: manifestPath };
  const running = startHerald(herald, `load-${index}`, { ...env, [`PORT_${herald}`]: port }, url);
  const base = `http://127.0.0.1:${port}`;
  const players = input.facts.players.get(SOURCE_GAME.toString()) ?? [];
  const sites = (input.facts.sites.get(SOURCE_GAME.toString()) ?? []).map((site) => BigInt(site).toString());
  try {
    const started = performance.now();
    while ((await confirmedBlock(base)) !== CHECKPOINT_BLOCK) {
      if (performance.now() - started > WAIT_MS) throw new Error(`load ${scenario.name} ${herald}: never ready`);
      await Bun.sleep(250);
    }
    const readyMs = Math.round(performance.now() - started);
    const clients = openClients(
      clientUrls(base, games, players, scenario.clients),
      CHECKPOINT_BLOCK + 1,
      scenario.connectsPerSecond,
    );
    const connectMs = await clients.untilSnapshotted();
    const routes = readRoutes(base, games, players, sites);
    const pushed = await advanceHeads(CHECKPOINT_BLOCK + 1, (block) => fake.setHead(block));
    await clients.untilHeard(CHECKPOINT_BLOCK + LOAD_HEADS);
    const read = await routes.stop();
    const heads = headLatencies(await clients.reports(), pushed);
    const rss = { peakMiB: running.peak(), endMiB: peakRssMiB(running.child.pid, "VmRSS") };
    await clients.close();
    return {
      scenario: scenario.name,
      budget: scenario.budget,
      herald,
      readyMs,
      connectMs,
      heads,
      routes: Object.fromEntries(Object.entries(read.latencies).map(([route, values]) => [route, quantiles(values)])),
      failures: read.failures,
      rss,
    };
  } finally {
    await running.stop("SIGKILL");
    await stopFake();
  }
}

async function loadPhase(input: LoadInput) {
  const runs = [];
  for (const [index, scenario] of SCENARIOS.entries()) {
    const payload = await copiedCheckpoint(input.checkpoint, gameIds(scenario.games));
    for (const herald of scenario.heralds)
      runs.push(reportLoad(await loadRun(input, scenario, index, herald, payload)));
  }
  return runs;
}

type LoadResult = Awaited<ReturnType<typeof loadRun>>;

function loadDifferences(run: LoadResult): string[] {
  const label = `load ${run.scenario} ${run.herald}`;
  const measured = {
    headP50Ms: run.heads.all.p50,
    headP999Ms: run.heads.all.p999,
    snapshotP99Ms: run.heads.snapshot.p99,
    routeP99Ms: Math.max(...Object.values(run.routes).map((route) => route.p99)),
    peakMiB: run.rss.peakMiB ?? Infinity,
  };
  return [
    ...(run.heads.missing > 0 ? [`${label}: ${run.heads.missing} heads never reached a client`] : []),
    ...(run.heads.closed > 0 ? [`${label}: ${run.heads.closed} clients closed`] : []),
    ...run.failures.slice(0, 5).map((failure) => `${label}: ${failure}`),
    ...(run.herald === "rs" ? budgetDifferences(run.budget, measured).map((over) => `${label}: ${over}`) : []),
  ];
}

function reportLoad(run: LoadResult): LoadResult {
  const { heads, routes, rss } = run;
  const spread = (q: ReturnType<typeof quantiles>) => `p50 ${q.p50} p99 ${q.p99} p99.9 ${q.p999} max ${q.max} ms`;
  console.log(
    `load ${run.scenario} ${run.herald}: ready ${run.readyMs} ms, ${heads.clients} clients snapshotted in ${run.connectMs} ms (${spread(heads.snapshot)}); ` +
      `head to client over ${heads.all.count}: ${spread(heads.all)} (scope changed for ${heads.changed}: ${spread(heads.changedClients)}), ` +
      `${heads.missing} missed, longest first publish ${heads.longestFirstPublishMs} ms; ` +
      `snapshot route ${spread(routes.snapshot!)}; site route ${spread(routes.site!)}; ` +
      `rss peak ${rss.peakMiB} MiB end ${rss.endMiB} MiB; harness lag ${heads.harnessLagMs} ms; ` +
      `snapshot KiB p50 ${heads.snapshotKiB.p50} max ${heads.snapshotKiB.max}, streamed after snapshots ${heads.streamedMiB} MiB; slowest heads ` +
      heads.slowest.map((head) => `#${head.head} first ${head.first} p50 ${head.p50} max ${head.max}`).join(", "),
  );
  writeFileSync(
    join(out, `load-${run.scenario.replaceAll(/\W+/g, "-")}-${run.herald}.json`),
    JSON.stringify(run) + "\n",
  );
  return run;
}

const liveBlocks = (blocks: Map<number, RecordedBlock>, start: number) =>
  [...blocks.values()].filter((block) => block.header.block_number > start);

type PhaseResult = Awaited<ReturnType<typeof phase>>;

function reportPhase<Result extends PhaseResult>(result: Result): Result {
  console.log(
    `${result.phase} block ${result.target}: ${result.models} models, ${result.rows} rows, history ${historyCounts(result.history)}, ${result.mismatches} mismatches; ` +
      `ts ${result.ts.reachedMs} ms ${result.ts.peakRssMiB} MiB, rs ${result.rs.reachedMs} ms ${result.rs.peakRssMiB} MiB`,
  );
  return result;
}

function historyCounts(rows: Record<string, number>): string {
  return Object.entries(rows)
    .map(([table, count]) => `${table.replace("herald_", "")} ${count}`)
    .join(" ");
}

function shadowResult(round: Awaited<ReturnType<typeof shadowRound>>) {
  const differences = [...round.routes.mismatches, ...round.streams.differences];
  if (round.streams.heads === 0)
    differences.push("the shadow round's streams reached no confirmed head on both Heralds");
  if (round.headsBehind.ts.count === 0)
    differences.push("the shadow round's head clocks timed no head on both Heralds");
  return { round, differences };
}

function shadowSummary(round: Awaited<ReturnType<typeof shadowRound>> | undefined) {
  if (!round) return "failed";
  return `${round.games} games, ${round.routes.paths} sampled route reads (${round.routes.unaligned} never at one head), ${round.streams.subjects} streams per Herald compared at ${round.streams.heads} common heads (${round.streams.setAside} rows set aside at their head: a later block's pre-confirmed diff had touched them), ${round.headsBehind.ts.count} head arrivals timed (behind the other Herald: ts p50 ${round.headsBehind.ts.p50} max ${round.headsBehind.ts.max} ms, rs p50 ${round.headsBehind.rs.p50} max ${round.headsBehind.rs.max} ms)`;
}

function reportLive(live: Awaited<ReturnType<typeof livePhase>>, liveStart: number, last: number) {
  const paths = live.routes.reduce((sum, route) => sum + route.paths, 0);
  const mismatches = live.routes.reduce((sum, route) => sum + route.mismatches.length, 0);
  const sweep = live.routes.at(-1)!;
  const streams = live.gameStreams;
  console.log(
    `live ${live.routes.length} heads ${liveStart}-${last}: ${paths} route reads, ${mismatches} mismatches; ` +
      `full sweep at ${sweep.head} (${sweep.paths} paths) ts ${sweep.ms.ts} ms rs ${sweep.ms.rs} ms; ` +
      `directory stream ${live.stream.steps.filter((step) => step.ts).length}/${live.stream.steps.length} heads changed, ${live.stream.differences.length} mismatches; ` +
      `game streams ${streams.subjects} subjects (${streams.resumed} killed and resumed), messages ts ${streams.messages.ts} rs ${streams.messages.rs} (both: ${streams.kinds}; clock heads ts ${streams.clockHeads.ts} rs ${streams.clockHeads.rs}, set aside: they race the head notification; epoch set aside: random per process), ${streams.differences.length} mismatches; ` +
      `query: ${live.query.checks} checks against the TypeScript routes it would replace (every queryable model paged to the end vs its snapshot, or vs the TypeScript checkpoint where the snapshot refuses it: ${live.query.checkpointed.join(", ") || "none"}; sites, gift seals) plus refusals and the budget (callers as the box's read RPC rule names them: one caller refused with retry-after, each forwarded client budgeted alone, forged prefixes and other peers' headers ignored), ${live.query.differences.length} mismatches, ${live.query.ms} ms; ` +
      `shutdown checkpoint ${live.shutdown.rows} rows, history ${historyCounts(live.history)}, ${live.shutdown.differences.length} mismatches; ` +
      `shadow round ${shadowSummary(live.shadow.round)}, ${live.shadow.differences.length} mismatches; ` +
      `rs Postgres cut at head ${liveStart + DATABASE_CUT_STEP}, ${live.databaseCut.length} mismatches; ` +
      `peak ts ${live.peak.ts} MiB rs ${live.peak.rs} MiB`,
  );
  return live;
}

function reportRejection(rejection: Awaited<ReturnType<typeof rejectionPhase>>) {
  console.log(
    `rejection block ${rejection.block}: ${rejection.differences.length} mismatches; health ${rejection.health.slice(0, 300)}`,
  );
  return rejection;
}

async function main() {
  mkdirSync(out, { recursive: true });
  const uncovered = uncoveredSources(root, out);
  if (uncovered.length > 0) {
    for (const source of uncovered)
      console.log(`flow.toml: the herald-rs kind's paths miss ${source}, which the harness loads`);
    process.exitCode = 1;
    return;
  }
  const misjudged = misjudgedFlickers();
  if (misjudged.length > 0) {
    for (const misjudgement of misjudged) console.log(misjudgement);
    process.exitCode = 1;
    return;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const chain = manifest.shard.chainId as string;
  const world = `0x${BigInt(manifest.world.address).toString(16)}`;
  const pinned = readFileSync(join(import.meta.dir, "data.sha256"), "utf8")
    .trim()
    .split("\n");
  const sets = recordingSets(pinned.map((line) => line.split(/\s+/)[1]!));
  const blocks = readRecording(sets.replay.map((file) => join(data, file)));
  const last = Math.max(...blocks.keys());
  let liveFacts: ReturnType<typeof readFacts> | undefined;
  const call = (calldata: string[]) => {
    if (!liveFacts) throw { code: 40, message: "Contract error: no home ring before the live phase" };
    return homeRingAnswer(liveFacts.rules, calldata);
  };
  const fake = startFakeMadara({ blocks, chainId: chain, head: CHECKPOINT_BLOCK + 1, call });
  own(() => fake.stop());
  try {
    const postgres = await startPostgres();
    const urls = { ts: postgres.url("herald_ts"), rs: postgres.url("herald_rs") };
    await seed(urls.ts, chain, world);
    await seed(urls.rs, chain, world);
    const env = {
      HERALD_RPC_URL: fake.url,
      HERALD_PUBLIC_RPC_URL: fake.url,
      NATIVE_WORLD_MANIFEST: manifestPath,
      PORT_ts: String(freePort()),
      PORT_rs: String(freePort()),
    };
    const liveStart = last - LIVE_BLOCKS;
    const results = [
      reportPhase(await rulesPhase(postgres, { PORT_ts: env.PORT_ts, PORT_rs: env.PORT_rs })),
      reportPhase(await phase("restore", CHECKPOINT_BLOCK + 1, urls, env, fake)),
      reportPhase(await phase("replay", liveStart, urls, env, fake)),
    ];
    const frontier = reportFrontier(await frontierPhase(postgres, { PORT_ts: env.PORT_ts, PORT_rs: env.PORT_rs }));
    const replayed = JSON.parse(gunzipSync((await savedCheckpoint(urls.ts))!.payload).toString("utf8"));
    liveFacts = readFacts(replayed);
    const live = reportLive(
      await livePhase(liveStart, last, liveFacts, urls, env, fake, liveBlocks(blocks, liveStart)),
      liveStart,
      last,
    );
    const rejection = reportRejection(await rejectionPhase(last, blocks, world, urls, env, fake));
    const overlay = reportOverlay(await overlayPhase(sets.overlay, chain, world, postgres));
    const checkpoint = JSON.parse(gunzipSync(readFileSync(join(data, "fold.json.gz"))).toString("utf8"));
    const load = await loadPhase({ chain, world, checkpoint, blocks, facts: readFacts(checkpoint), postgres });
    const report = {
      checkpointBlock: CHECKPOINT_BLOCK,
      replayedBlocks: liveStart - CHECKPOINT_BLOCK,
      results,
      frontier,
      live,
      rejection,
      overlay,
      load,
      rpc: fake.requests(),
    };
    writeFileSync(join(out, "fold.json"), JSON.stringify(report, null, 2) + "\n");
    const examples = [
      ...results.flatMap((result) => result.examples),
      ...frontier.differences,
      ...live.routes.flatMap((route) => route.mismatches),
      ...live.query.differences,
      ...live.stream.differences,
      ...live.gameStreams.differences,
      ...live.shadow.differences,
      ...live.shutdown.differences,
      ...live.databaseCut,
      ...rejection.differences,
      ...overlay.gameStreams.differences,
      ...overlay.shutdown.differences,
      ...load.flatMap(loadDifferences),
    ];
    for (const example of examples.slice(0, 40)) console.log(example);
    if (examples.length > 0) process.exitCode = 1;
  } finally {
    await releaseOwned();
  }
}

await main();
