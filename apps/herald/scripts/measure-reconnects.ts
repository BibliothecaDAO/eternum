import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { LiveWorld } from "../src/live-world";
import { setup } from "../src/native/fixtures";
import { createStreamSocketHandlers } from "../src/request-guards";
import type { FoldCheckpoint, RpcBlockWithReceipts } from "../src/types";
import { WorldFold } from "../src/world-fold";

const { values: flags } = parseArgs({
  options: {
    checkpoint: { type: "string" },
    reconnects: { type: "string", default: "51" },
    spectators: { type: "string", default: "0" },
  },
});
if (!flags.checkpoint) throw new Error("--checkpoint <a Herald fold save, .json.gz> is required");
const RECONNECTS = Number(flags.reconnects);
const SPECTATORS = Number(flags.spectators);
const BEAT_MS = 10;
const CONFIRMED_BLOCK = 1;
const STORM_CLIENTS = `
const actors = process.env.STORM_ACTORS.split(",");
const started = performance.now();
const snapshots = await Promise.all(actors.map((actor) => new Promise((resolve, reject) => {
  const socket = new WebSocket("ws://127.0.0.1:" + process.env.STORM_PORT + "/?actor=" + actor);
  let bytes = 0;
  socket.onopen = () => socket.send(JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
  socket.onmessage = ({ data }) => {
    bytes += data.length;
    if (!data.includes('"type":"snapshot_end"')) return;
    socket.close();
    resolve({ bytes, ms: performance.now() - started });
  };
  socket.onerror = reject;
})));
const sorted = (values) => values.sort((left, right) => left - right);
const ms = sorted(snapshots.map(({ ms }) => ms));
const kb = sorted(snapshots.map(({ bytes }) => Math.round(bytes / 1024)));
console.log(JSON.stringify({
  sockets: snapshots.length,
  firstSnapshotMs: Math.round(ms[0]),
  lastSnapshotMs: Math.round(ms.at(-1)),
  snapshotKb: { min: kb[0], median: kb[kb.length >> 1], max: kb.at(-1) },
}));
`;

const { native, decoder } = setup();
const fold = restoreSavedFold(flags.checkpoint);
const gameId = busiestGame(fold);
const timestamp = Math.floor(Date.now() / 1000);
const live = await liveWorldAt(fold, timestamp);
const actors = largestScopesFirst([...fold.gameplayAccounts(gameId)]);
console.log(
  JSON.stringify({
    event: "reconnect_storm",
    gameId,
    foldRows: fold.retainedRowCount(),
    players: actors.length,
    largestSnapshotKb: Math.round(snapshotBytes(actors[0]) / 1024),
    spectatorSnapshotKb: Math.round(snapshotBytes(undefined) / 1024),
    ...(await reconnectStorm([
      ...Array.from({ length: RECONNECTS - SPECTATORS }, (_, index) => actors[index % actors.length]!),
      ...Array.from({ length: SPECTATORS }, () => ""),
    ])),
  }),
);
process.exit(0);

function restoreSavedFold(path: string): WorldFold {
  const saved = JSON.parse(gunzipSync(readFileSync(path)).toString()) as FoldCheckpoint;
  return WorldFold.restore(decoder.registry, { ...saved, world_address: decoder.registry.worldAddress });
}

function busiestGame(world: WorldFold): string {
  const finalized = new Set(world.finalizedGameIds());
  const open = world
    .modelRows("GameRegistry")
    .map(({ value }) => String(value.game_id))
    .filter((id) => !finalized.has(id));
  return open.toSorted((left, right) => world.gameplayAccounts(right).size - world.gameplayAccounts(left).size)[0]!;
}

function snapshotBytes(actor: string | undefined): number {
  const scope = fold.subscriptionScope(gameId, actor, timestamp);
  return JSON.stringify(fold.subscriptionSnapshot(gameId, CONFIRMED_BLOCK, scope)).length;
}

function largestScopesFirst(accounts: string[]): string[] {
  const sized = accounts.map((actor) => ({ actor, bytes: snapshotBytes(actor) }));
  return sized.toSorted((left, right) => right.bytes - left.bytes).map(({ actor }) => actor);
}

async function liveWorldAt(world: WorldFold, timestamp: number): Promise<LiveWorld> {
  const block = (number: number): RpcBlockWithReceipts => ({ block_number: number, timestamp, transactions: [] });
  const serving = new LiveWorld({
    native,
    registry: decoder.registry,
    chain: "madara",
    checkpointEveryBlocks: 1_000_000,
    checkpointStore: { save: async () => {} },
    confirmedBlock: CONFIRMED_BLOCK,
    confirmedFold: world,
    homeRingView: async () => [],
    rpc: {
      readBlock: async (number: number | "pre_confirmed") =>
        block(number === "pre_confirmed" ? CONFIRMED_BLOCK + 2 : number),
      getBlockHeader: async (number: number) => block(number),
      getPreconfirmedHeader: async () => ({ block_number: CONFIRMED_BLOCK + 2, timestamp }),
    } as never,
  });
  await serving.acceptSubscribedHead({ block_number: CONFIRMED_BLOCK + 1, timestamp });
  return serving;
}

async function reconnectStorm(reconnecting: string[]) {
  const server = Bun.serve({
    port: 0,
    fetch: (request, bunServer) =>
      bunServer.upgrade(request, {
        data: { gameId, actor: new URL(request.url).searchParams.get("actor") || undefined },
      })
        ? undefined
        : new Response(null, { status: 400 }),
    websocket: createStreamSocketHandlers(live),
  });
  const stalls: number[] = [];
  let beatAt = performance.now();
  const beat = setInterval(() => {
    const at = performance.now();
    stalls.push(at - beatAt - BEAT_MS);
    beatAt = at;
  }, BEAT_MS);
  const heapBefore = process.memoryUsage().heapUsed;
  const clients = Bun.spawn(["bun", "-e", STORM_CLIENTS], {
    env: { ...process.env, STORM_PORT: String(server.port), STORM_ACTORS: reconnecting.join(",") },
    stdout: "pipe",
  });
  const report = JSON.parse(await new Response(clients.stdout).text());
  clearInterval(beat);
  server.stop(true);
  const worst = stalls.toSorted((left, right) => right - left);
  return {
    ...report,
    worstStallMs: Math.round(worst[0] ?? 0),
    stallsOver50Ms: worst.filter((ms) => ms > 50).length,
    stalledMs: Math.round(worst.filter((ms) => ms > 50).reduce((sum, ms) => sum + ms, 0)),
    heapGrowthMb: Math.round((process.memoryUsage().heapUsed - heapBefore) / 1_048_576),
  };
}
