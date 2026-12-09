import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Pool } from "pg";
import type { HeraldHistoryEvent } from "@bibliothecadao/eternum/game-sync";
import { HistoryStore } from "../src/history-store";
import { createHeraldRequestHandler } from "../src/http";
import { createNativeHistoryCodec } from "../src/native/history";
import { schema } from "../src/native/fixtures";
import type { GameSyncModelDefinition } from "@bibliothecadao/eternum/game-sync-models";
import type { DecodedWorldEvent } from "../src/types";

const { values: flags } = parseArgs({
  options: {
    database: { type: "string" },
    history: { type: "string" },
    walkers: { type: "string", default: "4" },
    rate: { type: "string", default: "3.5" },
    runs: { type: "string", default: "3" },
    "max-seconds": { type: "string", default: "300" },
  },
});
if (!flags.database || !flags.history)
  throw new Error("--database <postgres url> and --history <a game's /history items, a JSON array> are required");
const CHAIN = "measure";
const WORLD = "0x1";
const SEED_BATCH = 5_000;
const QUIET_SECONDS = 20;
const PLAYER_EVERY_MS = 500;
const PLAYER_OWNERS = 50;
const LOAD_CLIENTS = `
const base = "http://127.0.0.1:" + process.env.WALK_PORT + "/games/" + process.env.WALK_GAME + "/history";
const owners = process.env.WALK_OWNERS.split(",");
const walkers = Number(process.env.WALK_WALKERS);
const interval = 1000 / Number(process.env.WALK_RATE);
const deadline = performance.now() + Number(process.env.WALK_MAX_SECONDS) * 1000;
const timed = async (url) => {
  const started = performance.now();
  const response = await fetch(url);
  const body = await response.json();
  if (!response.ok) throw new Error(url + " answered " + response.status + " " + JSON.stringify(body));
  return { body, ms: performance.now() - started };
};
let nextSlot = performance.now();
const slot = async () => {
  const at = Math.max(nextSlot, performance.now());
  nextSlot = at + interval;
  await new Promise((resolve) => setTimeout(resolve, at - performance.now()));
};
const pageMs = [];
let walksDone = 0;
const walk = async () => {
  let before = null;
  do {
    await slot();
    const { body, ms } = await timed(base + "?limit=500" + (before ? "&before=" + before : ""));
    pageMs.push(ms);
    before = body.next_cursor;
  } while (before && performance.now() < deadline);
  if (!before) walksDone += 1;
};
const playerMs = [];
let walking = Number(process.env.WALK_WALKERS) > 0;
const player = async () => {
  for (let read = 0; walking || read * ${PLAYER_EVERY_MS} < ${QUIET_SECONDS * 1000}; read++) {
    const owner = owners[read % owners.length];
    playerMs.push((await timed(base + "?owner=" + owner + "&limit=100")).ms);
    await new Promise((resolve) => setTimeout(resolve, ${PLAYER_EVERY_MS}));
  }
};
const started = performance.now();
const reads = player();
await Promise.all(Array.from({ length: walkers }, walk));
walking = false;
await reads;
const spread = (values) => {
  const sorted = values.toSorted((left, right) => left - right);
  const at = (share) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0);
  return { n: sorted.length, p50: at(0.5), p90: at(0.9), max: Math.round(sorted.at(-1) ?? 0) };
};
console.log(JSON.stringify({
  seconds: Math.round((performance.now() - started) / 1000),
  walksDone,
  pages: spread(pageMs),
  player: spread(playerMs),
}));
`;

const history = JSON.parse(readFileSync(flags.history, "utf8")) as HeraldHistoryEvent[];
const gameId = history[0]!.game_id;
const owners = busiestOwners();
const store = new HistoryStore(flags.database, CHAIN, WORLD, createNativeHistoryCodec(schema));
await store.initialize();
await seedHistory(history);
const slow = recordSlowAnswers();
const server = Bun.serve({ port: 0, idleTimeout: 120, fetch: heraldServingHistory(store) });

const quiet = await runLoad(0);
console.log(JSON.stringify({ event: "history_walk_quiet", events: history.length, player: quiet.load.player }));
for (let run = 1; run <= Number(flags.runs); run++) {
  const { load, slowAnswers } = await runLoad(Number(flags.walkers));
  console.log(JSON.stringify({ event: "history_walk_run", run, walkers: Number(flags.walkers), ...load, slowAnswers }));
}
server.stop(true);
await store.close();
process.exit(0);

async function seedHistory(events: readonly HeraldHistoryEvent[]): Promise<void> {
  const head = Math.max(...events.map(({ block_number }) => block_number));
  for (let start = 0; start < events.length; start += SEED_BATCH) {
    await store.appendEvents(events.slice(start, start + SEED_BATCH).map(decodedEventOf));
  }
  await store.appendEvents([], head);
  const pool = new Pool({ connectionString: flags.database });
  await pool.query("ANALYZE herald_history_events");
  await pool.end();
}

function decodedEventOf(event: HeraldHistoryEvent): DecodedWorldEvent {
  return {
    kind: "event",
    model: { name: event.model } as GameSyncModelDefinition,
    entityId: "",
    key: { game_id: event.game_id },
    value: event.value,
    position: {
      blockNumber: event.block_number,
      transactionHash: event.transaction_hash,
      transactionIndex: event.transaction_index,
      eventIndex: event.event_index,
    },
  };
}

function heraldServingHistory(history: HistoryStore) {
  return createHeraldRequestHandler({
    chain: CHAIN,
    manifest: { chainId: CHAIN },
    schemas: {},
    worldAddress: WORLD,
    confirmedBlock: () => 0,
    chainTimestamp: () => 0,
    decodedModelCount: 0,
    history,
    undecodableEventCount: () => 0,
    nodeHealth: () => null,
  } as unknown as Parameters<typeof createHeraldRequestHandler>[0]);
}

function recordSlowAnswers() {
  const answers: { query: string; durationMs: number }[] = [];
  const info = console.info.bind(console);
  console.info = (line: unknown, ...rest: unknown[]) => {
    const parsed = typeof line === "string" && line.startsWith("{") ? JSON.parse(line) : undefined;
    if (parsed?.event === "herald_http_slow") answers.push(parsed);
    else info(line, ...rest);
  };
  return answers;
}

async function runLoad(walkers: number) {
  const before = slow.length;
  const clients = Bun.spawn(["bun", "-e", LOAD_CLIENTS], {
    env: {
      ...process.env,
      WALK_PORT: String(server.port),
      WALK_GAME: gameId,
      WALK_OWNERS: owners.join(","),
      WALK_WALKERS: String(walkers),
      WALK_RATE: flags.rate!,
      WALK_MAX_SECONDS: flags["max-seconds"]!,
    },
    stdout: "pipe",
    stderr: "inherit",
  });
  const output = await new Response(clients.stdout).text();
  if ((await clients.exited) !== 0) throw new Error(`load clients failed: ${output}`);
  const answers = slow.slice(before);
  const player = answers.filter(({ query }) => query.includes("owner="));
  return {
    load: JSON.parse(output.trim().split("\n").at(-1)!),
    slowAnswers: { unfiltered: answers.length - player.length, player: player.length },
  };
}

function busiestOwners(): string[] {
  const counts = new Map<string, number>();
  for (const { value } of history) {
    if (typeof value.owner === "string") counts.set(value.owner, (counts.get(value.owner) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, PLAYER_OWNERS)
    .map(([owner]) => owner);
}
