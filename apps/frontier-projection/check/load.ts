import { createGzip } from "node:zlib";
import type { RecordedBlock } from "./fake-madara";
import type { Checkpoint } from "./processes";

type Row = Checkpoint["models"][number]["rows"][number];
type ClientReport = {
  heard: Float64Array[];
  acting: Uint8Array;
  snapshotMs: number[];
  snapshotBytes: number[];
  streamedBytes: number;
  closed: number;
  lagMs: number;
};

export interface Scenario {
  name: string;
  games: number;
  clients: number;
  connectsPerSecond: number;
  timings: Timings;
  appetite: Appetite;
}

interface Timings {
  headP50Ms: number;
  headP999Ms: number;
  snapshotP99Ms: number;
  routeP99Ms: number;
}

interface Appetite {
  peakMiB: number;
  cpuSeconds: number;
}

const ROUTE_P99_MS = 500;
const HEAD_P50_MS = 50;
const HEAD_P999_MS = 1_000;

export const SCENARIOS: Scenario[] = [
  {
    name: "1 game, 1k clients at once",
    games: 1,
    clients: 1_000,
    connectsPerSecond: Infinity,
    timings: {
      headP50Ms: HEAD_P50_MS,
      headP999Ms: HEAD_P999_MS,
      snapshotP99Ms: 10_000,
      routeP99Ms: ROUTE_P99_MS,
    },
    appetite: { peakMiB: 4_000, cpuSeconds: 60 },
  },
  {
    name: "1 game, 10k clients",
    games: 1,
    clients: 10_000,
    connectsPerSecond: 200,
    timings: {
      headP50Ms: HEAD_P50_MS,
      headP999Ms: HEAD_P999_MS,
      snapshotP99Ms: 2_000,
      routeP99Ms: ROUTE_P99_MS,
    },
    appetite: { peakMiB: 5_000, cpuSeconds: 250 },
  },
  {
    name: "10 games, 1k clients",
    games: 10,
    clients: 1_000,
    connectsPerSecond: 200,
    timings: {
      headP50Ms: HEAD_P50_MS,
      headP999Ms: HEAD_P999_MS,
      snapshotP99Ms: 3_000,
      routeP99Ms: ROUTE_P99_MS,
    },
    appetite: { peakMiB: 10_000, cpuSeconds: 100 },
  },
];

export function overBudget<Name extends string>(
  budget: Record<Name, number>,
  measured: Record<Name, number>,
): string[] {
  return (Object.keys(budget) as Name[]).flatMap((name) =>
    measured[name] > budget[name] ? [`${name} ${measured[name]} over its budget ${budget[name]}`] : [],
  );
}

const ATTEMPTS = 3;

export interface LoadJudgement {
  differences: string[];
  repeated: string[];
  unjudged: string[];
}

export interface LoadAttempt {
  faults: string[];
  slow: string[];
  busy: boolean;
  waited: string;
}

export async function judgeScenario(
  name: string,
  run: (attempt: number) => Promise<LoadAttempt>,
): Promise<LoadJudgement> {
  const judged: LoadJudgement = { differences: [], repeated: [], unjudged: [] };
  const over: string[] = [];
  let sawBusy = false;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const { faults, slow, busy, waited } = await run(attempt);
    if (slow.length > 0)
      over.push(`run ${attempt} ${slow.join(", ")} on a ${busy ? "busy" : "calm"} machine (waits: ${waited})`);
    if (faults.length > 0)
      return { ...judged, differences: [...faults, ...over].map((fault) => `load ${name}: ${fault}`) };
    if (slow.length === 0)
      return {
        ...judged,
        repeated: over.length > 0 ? [`load ${name} passed on run ${attempt}: ${over.join("; ")}`] : [],
      };
    sawBusy ||= busy;
  }
  if (sawBusy) return { ...judged, unjudged: [`load ${name}: machine too busy to judge: ${over.join("; ")}`] };
  return { ...judged, differences: [`load ${name}: over budget in each of ${ATTEMPTS} runs: ${over.join("; ")}`] };
}

const COULD_NOT_RUN = 137;

export function checkExitCode(differences: string[], unjudged: string[]): number {
  if (differences.length > 0) return 1;
  return unjudged.length > 0 ? COULD_NOT_RUN : 0;
}

export const LOAD_HEADS = 120;
const HEAD_GAP_MS = 1_000;
const CLIENT_WORKERS = 4;
const CONNECT_TICKS_PER_SECOND = 10;
const SNAPSHOT_READERS = 8;
const SITE_BURST_EVERY = 5;
const SITE_BURST = [15, 50];
const HEARD_WAIT_MS = 30_000;
const SNAPSHOT_WAIT_MS = 5 * 60_000;
export const SOURCE_GAME = 1n;

const hex = (value: bigint) => `0x${value.toString(16)}`;
const clock = () => performance.timeOrigin + performance.now();

export function gameIds(count: number): bigint[] {
  return Array.from({ length: count }, (_, index) => SOURCE_GAME + BigInt(index));
}

function isSourceRow(row: Row): boolean {
  const game = row.key.game_id;
  return typeof game === "string" && BigInt(game) === SOURCE_GAME;
}

function copiedRow(row: Row, game: bigint): Row {
  return {
    entity_id: hex(game) + row.entity_id.slice(row.entity_id.indexOf(":")),
    key: { ...row.key, game_id: hex(game) },
    value: row.value,
  };
}

export async function copiedCheckpoint(checkpoint: Checkpoint, games: bigint[]): Promise<Buffer> {
  const gzip = createGzip();
  const chunks: Buffer[] = [];
  gzip.on("data", (chunk: Buffer) => chunks.push(chunk));
  const ended = new Promise((resolve) => gzip.on("end", resolve));
  const { models, ...header } = checkpoint;
  gzip.write(`${JSON.stringify(header).slice(0, -1)},"models":[`);
  models.forEach(({ model, rows }, index) => {
    gzip.write(`${index > 0 ? "," : ""}{"model":${JSON.stringify(model)},"rows":[`);
    let written = 0;
    for (const row of rows) {
      const copies = isSourceRow(row) ? games.map((game) => copiedRow(row, game)) : [row];
      for (const copy of copies) gzip.write(`${written++ > 0 ? "," : ""}${JSON.stringify(copy)}`);
    }
    gzip.write("]}");
  });
  gzip.end("]}");
  await ended;
  return Buffer.concat(chunks);
}

export function copiedBlocks(
  blocks: Map<number, RecordedBlock>,
  games: bigint[],
  gameModels: Set<bigint>,
): Map<number, RecordedBlock> {
  const copies = games.filter((game) => game !== SOURCE_GAME);
  const isGameRow = (event: RecordedBlock["events"][number]) =>
    event.keys.length === 4 &&
    gameModels.has(BigInt(event.keys[3]!)) &&
    event.data.length > 1 &&
    BigInt(event.data[1]!) === SOURCE_GAME;
  return new Map(
    [...blocks].map(([number, block]) => {
      const events = block.events.flatMap((event) =>
        isGameRow(event)
          ? [event, ...copies.map((game) => ({ ...event, data: [event.data[0]!, hex(game), ...event.data.slice(2)] }))]
          : [event],
      );
      const positions = new Map<string, number>();
      const renumbered = events.map((event) => {
        const position = positions.get(event.transaction_hash) ?? 0;
        positions.set(event.transaction_hash, position + 1);
        return { ...event, event_index: position };
      });
      return [number, { ...block, events: renumbered }];
    }),
  );
}

type Progress = { snapshotted: number; heard: number };

function ask<Answer = ClientReport>(worker: Worker, message: unknown): Promise<Answer> {
  return new Promise((resolve) => {
    worker.onmessage = (event) => resolve(event.data);
    worker.postMessage(message);
  });
}

export function clientUrls(base: string, games: bigint[], players: string[], clients: number): string[] {
  const socket = base.replace("http", "ws");
  return Array.from(
    { length: clients },
    (_, index) => `${socket}/games/${games[index % games.length]}?actor=${players[index % players.length]}`,
  );
}

export function openClients(urls: string[], first: number, connectsPerSecond: number) {
  const workers = Array.from(
    { length: CLIENT_WORKERS },
    () => new Worker(new URL("./load-client.ts", import.meta.url).href),
  );
  const share = Math.ceil(urls.length / CLIENT_WORKERS);
  const perTick = Number.isFinite(connectsPerSecond)
    ? Math.ceil(connectsPerSecond / CONNECT_TICKS_PER_SECOND / CLIENT_WORKERS)
    : share;
  workers.forEach((worker, index) =>
    worker.postMessage({
      type: "open",
      urls: urls.slice(index * share, (index + 1) * share),
      first,
      count: LOAD_HEADS,
      perTick,
    }),
  );
  const reports = () => Promise.all(workers.map((worker) => ask(worker, { type: "report" })));
  const progress = async (index = 0) =>
    (await Promise.all(workers.map((worker) => ask<Progress>(worker, { type: "progress", index })))).reduce(
      (sum, part) => ({ snapshotted: sum.snapshotted + part.snapshotted, heard: sum.heard + part.heard }),
      { snapshotted: 0, heard: 0 },
    );
  return {
    reports,
    async untilSnapshotted(): Promise<number> {
      const started = performance.now();
      while (performance.now() - started < SNAPSHOT_WAIT_MS) {
        if ((await progress()).snapshotted >= urls.length) break;
        await Bun.sleep(250);
      }
      return Math.round(performance.now() - started);
    },
    async untilHeard(last: number) {
      const started = performance.now();
      while (performance.now() - started < HEARD_WAIT_MS) {
        if ((await progress(last - first)).heard >= urls.length) break;
        await Bun.sleep(250);
      }
    },
    async close() {
      await Promise.all(workers.map((worker) => ask<unknown>(worker, { type: "close" })));
      for (const worker of workers) worker.terminate();
    },
  };
}

export async function startLoadNode(
  blocks: Map<number, RecordedBlock>,
  chainId: string,
  head: number,
  rules: Map<string, Record<string, Record<string, unknown>>>,
) {
  const worker = new Worker(new URL("./load-node.ts", import.meta.url).href);
  const { url } = await ask<{ url: string }>(worker, { type: "start", blocks, chainId, head, rules });
  return {
    url,
    setHead: (block: number) => worker.postMessage({ type: "head", block }),
    async stop() {
      await ask<unknown>(worker, { type: "stop" });
      worker.terminate();
    },
  };
}

export async function advanceHeads(first: number, setHead: (block: number) => void): Promise<number[]> {
  const pushed: number[] = [];
  const started = clock();
  for (let index = 0; index < LOAD_HEADS; index++) {
    await Bun.sleep(Math.max(0, started + index * HEAD_GAP_MS - clock()));
    pushed.push(clock());
    setHead(first + index);
  }
  return pushed;
}

export function readRoutes(base: string, games: bigint[], players: string[], sites: string[]) {
  const latencies: Record<string, number[]> = { snapshot: [], site: [] };
  const failures: string[] = [];
  let running = true;
  const timed = async (route: string, path: string) => {
    const started = performance.now();
    try {
      const response = await fetch(base + path);
      await response.arrayBuffer();
      latencies[route]!.push(performance.now() - started);
      if (response.status !== 200 && response.status !== 404) failures.push(`${route} ${path}: ${response.status}`);
    } catch (error) {
      failures.push(`${route} ${path}: ${String(error).slice(0, 120)}`);
    }
  };
  const reading = (async () => {
    for (let second = 0; running; second++) {
      const game = games[second % games.length]!;
      const reads = [timed("snapshot", `/games/${game}/snapshot?actor=${players[second % SNAPSHOT_READERS]}`)];
      if (second % SITE_BURST_EVERY === 0) {
        const size = SITE_BURST[0]! + ((second * 7) % (SITE_BURST[1]! - SITE_BURST[0]! + 1));
        for (let index = 0; index < size; index++)
          reads.push(timed("site", `/games/${game}/sites/${sites[(second + index) % sites.length]}`));
      }
      await Promise.all([...reads, Bun.sleep(HEAD_GAP_MS)]);
    }
  })();
  return {
    async stop() {
      running = false;
      await reading;
      return { latencies, failures };
    },
  };
}

export function quantiles(values: number[]) {
  const sorted = Float64Array.from(values).sort();
  const at = (quantile: number) =>
    sorted.length === 0
      ? 0
      : Number(sorted[Math.min(sorted.length - 1, Math.floor(quantile * sorted.length))]!.toFixed(1));
  return { count: sorted.length, p50: at(0.5), p99: at(0.99), p999: at(0.999), max: at(1) };
}

export function headLatencies(reports: ClientReport[], pushed: number[]) {
  const scoped: number[] = [];
  const idle: number[] = [];
  const firstHeard = pushed.map(() => Infinity);
  const perHead: number[][] = pushed.map(() => []);
  let missing = 0;
  let clients = 0;
  let changed = 0;
  for (const report of reports)
    report.heard.forEach((times, client) => {
      clients++;
      const into = report.acting[client] ? scoped : idle;
      if (report.acting[client]) changed++;
      times.forEach((time, index) => {
        if (time === 0) return void missing++;
        into.push(time - pushed[index]!);
        perHead[index]!.push(time - pushed[index]!);
        firstHeard[index] = Math.min(firstHeard[index]!, time);
      });
    });
  const gaps = firstHeard.map((time, index) => time - pushed[index]!).filter(Number.isFinite);
  const slowest = perHead
    .map((latencies, index) => ({ head: index + 1, ...quantiles(latencies), first: Number(gaps[index]?.toFixed(1)) }))
    .sort((left, right) => right.max - left.max)
    .slice(0, 5);
  const streamedBytes = reports.reduce((sum, report) => sum + report.streamedBytes, 0);
  const snapshotBytes = reports.flatMap((report) => report.snapshotBytes);
  return {
    clients,
    changed,
    missing,
    all: quantiles([...scoped, ...idle]),
    changedClients: quantiles(scoped),
    idleClients: quantiles(idle),
    longestFirstPublishMs: Number(Math.max(0, ...gaps).toFixed(1)),
    snapshot: quantiles(reports.flatMap((report) => report.snapshotMs)),
    snapshotKiB: quantiles(snapshotBytes.map((bytes) => bytes / 1024)),
    streamedMiB: Math.round((streamedBytes - snapshotBytes.reduce((sum, bytes) => sum + bytes, 0)) / 2 ** 20),
    slowest,
    closed: reports.reduce((sum, report) => sum + report.closed, 0),
    harnessLagMs: Number(Math.max(...reports.map((report) => report.lagMs)).toFixed(1)),
  };
}
