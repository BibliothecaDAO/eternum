import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readRecording, startFakeMadara, type RecordedBlock } from "./fake-madara";
import { releaseRulesChain } from "./release-rules";
import { FRONTIER_PATHS, FRONTIER_PLAYER_REVIEW, FRONTIER_REVIEW_PATHS, frontierChain, streamClose } from "./frontier";
import { canonical, goldenDifferences, readGolden, recordAnswers, writeGolden, type Answers } from "./golden";
import {
  actorOwnerDifferences,
  buyerDifferences,
  filterDifferences,
  historyFilterDifferences,
  parameterDifferences,
  queryFilterDifferences,
  readFiltered,
  readQueried,
} from "./filters";
import { checkpointDifferences, checkQueries } from "./query";
import { HERALD_GAME_FINALIZED_CLOSE } from "../../../packages/core/src/sync/herald-http-types";
import { felt, readPreconfirmed, type PreconfirmedRecording } from "./preconfirmed";
import { handoverDifferences } from "./handover";
import { movedHistoryDifferences, recordHistoryTables } from "./history";
import { seasonEndDifferences } from "./season-end";
import { stoppedGameDifferences } from "./stopped-game";
import { uncoveredSources } from "./sources";
import {
  cpuSeconds,
  data,
  openDatabase,
  out,
  own,
  readCheckpoint,
  releaseOwned,
  root,
  rssMiB,
  savedCheckpoint,
  seedCheckpoint,
  startHerald,
  startPostgres,
  WAIT_MS,
  type Checkpoint,
  type Herald,
  type Postgres,
  type SnapshotPath,
  type World,
} from "./processes";
import {
  advanceHeads,
  judgeScenario,
  checkExitCode,
  clientUrls,
  copiedBlocks,
  copiedCheckpoint,
  gameIds,
  headLatencies,
  LOAD_HEADS,
  openClients,
  overBudget,
  quantiles,
  readRoutes,
  startLoadNode,
  SCENARIOS,
  SOURCE_GAME,
  type LoadJudgement,
  type Scenario,
} from "./load";
import { streamRefusals, watchDashboards } from "./dashboards";
import { activeSenders, homeRingAnswer, streamSubjects, untilSettled, watchStreams } from "./streams";
import { readFacts, recordRoutes, routePaths, sharedHealth, watchDirectory, type Facts } from "./routes";
import { countBusyChecks, heraldSource, repeatedlyBusy } from "./busy-checks";
import { isBusy, measurePressure, pressureText } from "./pressure";

const manifestPath = join(data, "native-world.json");
const CHECKPOINT_BLOCK = 722_442;
const STREAM_WAIT_MS = 2_000;
const LIVE_BLOCKS = 600;
const LIVE_STEPS = [1, 2, 3, 10, 50, 150, 300, LIVE_BLOCKS];
const DATABASE_CUT_STEP = 50;
const DATABASE_CUT_WAIT_MS = 30_000;

type Node = ReturnType<typeof startFakeMadara>;

function recordCheckpoint(answers: Answers, phase: string, checkpoint: Checkpoint): number {
  const { models, native_schema_identity: _, ...header } = checkpoint;
  answers.record(`${phase} checkpoint`, "header", canonical(header));
  for (const { model, rows } of models.filter(({ rows }) => rows.length > 0))
    answers.record(
      `${phase} checkpoint`,
      model,
      rows
        .map((row) => canonical(row))
        .sort()
        .join("\n"),
    );
  return models.reduce((sum, { rows }) => sum + rows.length, 0);
}

async function recordStopped(answers: Answers, phase: string, herald: Herald, databaseUrl: string, block: number) {
  const peakMiB = herald.peak();
  await herald.stop("SIGTERM");
  const checkpoint = await savedCheckpoint(databaseUrl, block);
  const rows = recordCheckpoint(answers, phase, checkpoint);
  const history = await recordHistoryTables(answers, phase, databaseUrl);
  return { checkpoint, rows, history, peakMiB };
}

const stoppedLine = ({ rows, history, peakMiB }: Awaited<ReturnType<typeof recordStopped>>) =>
  `checkpoint ${rows} rows, history ${historyCounts(history)}, peak ${peakMiB} MiB`;

function historyCounts(rows: Record<string, number>): string {
  return Object.entries(rows)
    .map(([table, count]) => `${table.replace("herald_", "")} ${count}`)
    .join(" ");
}

async function rulesPhase(answers: Answers, postgres: Postgres): Promise<string[]> {
  const chain = releaseRulesChain();
  const manifest = join(out, "release-rules-world.json");
  writeFileSync(manifest, JSON.stringify(chain.document));
  const fake = startFakeMadara({ blocks: chain.blocks, chainId: chain.chainId, head: chain.last });
  const stopFake = own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_rules");
  const herald = startHerald("rules", { rpcUrl: fake.url, manifestPath: manifest, databaseUrl });
  try {
    await herald.untilConfirmed(chain.last);
    await herald.stop("SIGTERM");
    const checkpoint = await savedCheckpoint(databaseUrl, chain.last);
    const releaseOf = new Map(chain.games.map(({ gameId, release }) => [BigInt(gameId), release]));
    const derived = new Map(chain.games.map(({ release }) => [release, 0]));
    for (const { model, rows } of checkpoint.models)
      for (const row of rows) {
        const release = releaseOf.get(BigInt(String(row.key.game_id ?? 0)));
        if (release === undefined) continue;
        if (model === "SliceRules") derived.set(release, derived.get(release)! + 1);
        answers.record(`rules release ${release}`, `${model} ${row.entity_id}`, canonical(row));
      }
    console.log(`rules: ${chain.games.length} launches over ${derived.size} releases`);
    return [...derived].flatMap(([release, games]) =>
      games === 0 ? [`rules: no game of release ${release} got its SliceRules`] : [],
    );
  } finally {
    await herald.stop("SIGKILL");
    stopFake();
  }
}

async function replayPhase(answers: Answers, world: World, fake: Node, target: number): Promise<Checkpoint> {
  fake.setHead(target);
  const herald = startHerald("replay", world);
  try {
    const ms = await herald.untilConfirmed(target);
    const stopped = await recordStopped(answers, "replay", herald, world.databaseUrl, target);
    console.log(`replay to ${target} in ${ms} ms: ${stoppedLine(stopped)}`);
    return stopped.checkpoint;
  } finally {
    await herald.stop("SIGKILL");
  }
}

async function frontierPhase(answers: Answers, postgres: Postgres): Promise<string[]> {
  const chain = frontierChain();
  const manifest = join(out, "frontier-world.json");
  writeFileSync(manifest, JSON.stringify(chain.document));
  const fake = startFakeMadara({ blocks: chain.blocks, chainId: chain.chainId, head: chain.replayedTo });
  const stopFake = own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_frontier");
  const world = { rpcUrl: fake.url, manifestPath: manifest, databaseUrl };
  await seedCheckpoint(databaseUrl, chain.chainId, chain.world, chain.checkpoint.payload, chain.checkpoint.block);
  try {
    const differences = await frontierHeads(answers, chain, world, fake);
    await frontierRestart(answers, chain.last, world);
    differences.push(...(await movedHistoryDifferences(world, chain.last)));
    console.log(
      `frontier heads ${chain.replayedTo}-${chain.last}, a restart and a moved history: ${differences.length} differences`,
    );
    return differences;
  } finally {
    stopFake();
  }
}

async function frontierHeads(answers: Answers, chain: ReturnType<typeof frontierChain>, world: World, fake: Node) {
  const herald = startHerald("frontier", world);
  try {
    for (let head = chain.replayedTo; head <= chain.last; head++) {
      fake.setHead(head);
      await herald.untilConfirmed(head);
      await recordRoutes(answers, "frontier", String(head), [...FRONTIER_PATHS], herald.base);
    }
    const frozen = await untilReviewFrozen(herald.base);
    await recordRoutes(answers, "frontier", String(chain.last), [...FRONTIER_REVIEW_PATHS], herald.base);
    const close = await streamClose(herald.base);
    const { history } = await recordStopped(answers, "frontier", herald, world.databaseUrl, chain.last);
    return [
      ...frozen,
      ...(close.startsWith(`${HERALD_GAME_FINALIZED_CLOSE} `) ? [] : [`finalized stream close: ${close}`]),
      ...(history.herald_frontier_day_ranks === 0 || history.herald_game_review_snapshots === 0
        ? [`the Frontier chain wrote no day ranks or no review snapshot: ${historyCounts(history)}`]
        : []),
    ];
  } finally {
    await herald.stop("SIGKILL");
  }
}

async function frontierRestart(answers: Answers, last: number, world: World) {
  const herald = startHerald("frontier-restart", world);
  try {
    await herald.untilConfirmed(last);
    const paths = [...FRONTIER_PATHS, ...FRONTIER_REVIEW_PATHS];
    await recordRoutes(answers, "frontier restarted", String(last), paths, herald.base);
  } finally {
    await herald.stop("SIGKILL");
  }
}

async function untilReviewFrozen(base: string): Promise<string[]> {
  const started = performance.now();
  let status = 0;
  while (performance.now() - started < WAIT_MS) {
    status = (await fetch(`${base}${FRONTIER_PLAYER_REVIEW}`)).status;
    if (status === 200) return [];
    await Bun.sleep(50);
  }
  return [`the finished game's review was not served to a player: ${status}`];
}

async function untilStreamed(stream: ReturnType<typeof watchDirectory>, before: number): Promise<boolean> {
  const started = performance.now();
  while (performance.now() - started < STREAM_WAIT_MS && stream.seen.messages === before) await Bun.sleep(25);
  return stream.seen.messages > before;
}

async function livePhase(
  answers: Answers,
  heads: { start: number; last: number },
  facts: Facts,
  world: World,
  fake: Node,
  senders: string[],
): Promise<string[]> {
  const { start, last } = heads;
  fake.setHead(start);
  const herald = startHerald("live", world);
  const directory = watchDirectory();
  const games = watchStreams(streamSubjects(facts.games, facts.players, senders), herald.base, "in order");
  const differences: string[] = [];
  try {
    const readyMs = await herald.untilConfirmed(start);
    directory.open(herald.base);
    differences.push(...(await openStreams(games, fake)));
    const directoryChanged = async (head: number, before: number) =>
      answers.record("live directory stream", String(head), String(await untilStreamed(directory, before)));
    await directoryChanged(start, 0);
    let paths = 0;
    for (const [index, step] of [0, ...LIVE_STEPS].entries()) {
      const head = Math.min(start + step, last);
      if (step > 0) {
        const before = directory.seen.messages;
        if (step === DATABASE_CUT_STEP)
          differences.push(...(await withDatabaseCut(world.databaseUrl, herald, () => fake.setHead(head))));
        else fake.setHead(head);
        await herald.untilConfirmed(head);
        await directoryChanged(head, before);
        const missing = await games.heard(head);
        if (missing > 0) differences.push(`${missing} game streams never heard head ${head}`);
      }
      await games.step(index);
      paths += (await recordRoutes(answers, "live", String(head), routePaths(facts, head === last), herald.base)).paths;
    }
    const { unsnapshotted, ...query } = await checkQueries(facts, herald.base);
    const filtered = await readFiltered(facts, herald.base);
    const queried = await readQueried(facts, herald.base);
    const seenAndHeld = await actorOwnerDifferences(facts, herald.base);
    const buyers = await buyerDifferences(facts, herald.base);
    const history = await historyFilterDifferences(facts, herald.base);
    const parameters = await parameterDifferences(herald.base);
    const streams = await games.check(answers, "live");
    answers.record("live directory stream", "header", directory.seen.header);
    directory.stop();
    const stopped = await recordStopped(answers, "live", herald, world.databaseUrl, last);
    const snapshots = filterDifferences(filtered, stopped.checkpoint);
    differences.push(
      ...query.differences,
      ...snapshots.differences,
      ...queryFilterDifferences(queried, stopped.checkpoint),
      ...seenAndHeld,
      ...buyers,
      ...history.differences,
      ...parameters.differences,
      ...streams.differences,
      ...directory.seen.unexpected.map((message) => `the directory stream sent ${message}`),
      ...checkpointDifferences(stopped.checkpoint, last, unsnapshotted),
    );
    console.log(
      `live heads ${start}-${last}, ready in ${readyMs} ms: ${paths} route reads; ${streamLine(streams)}; ` +
        `query ${query.checks} checks in ${query.ms} ms; filters ${filtered.length} snapshot reads of ${snapshots.rows} rows, ${queried.length} query reads, ${history.filters} history reads, ${parameters.routes} routes' unknown and repeated parameters; Postgres cut at head ${start + DATABASE_CUT_STEP}; ${stoppedLine(stopped)}; ${differences.length} differences`,
    );
    return differences;
  } finally {
    games.stop();
    directory.stop();
    await herald.stop("SIGKILL");
  }
}

type Streams = ReturnType<typeof watchStreams>;

async function openStreams(games: Streams, fake: Node): Promise<string[]> {
  games.openWatched();
  const unsnapshotted = await games.watchedSnapshotted();
  await untilSettled(() => fake.requests().starknet_call ?? 0);
  games.openResumers();
  const missing = unsnapshotted + (await games.resumersSnapshotted());
  return missing > 0 ? [`${missing} game streams sent no snapshot`] : [];
}

const streamLine = (streams: Awaited<ReturnType<Streams["check"]>>) =>
  `game streams ${streams.subjects} subjects (${streams.resumed} killed and resumed), ${streams.messages} messages (${streams.kinds}; ${streams.clockHeads} clock heads set aside: they race the head notification); changes between each page and its stream ${streams.afterPages.join(", ")}`;

async function withDatabaseCut(databaseUrl: string, herald: Herald, advance: () => void): Promise<string[]> {
  const database = new URL(databaseUrl).pathname.slice(1);
  const admin = openDatabase(databaseUrl.replace(/\/[^/]+$/, "/postgres"));
  try {
    await admin.unsafe(`ALTER DATABASE ${database} ALLOW_CONNECTIONS false`);
    await admin`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${database}`;
    advance();
    const unlogged = await untilLogged(herald.errors, ["herald_database_lost", "herald_database_unreachable"]);
    const health = await fetch(`${herald.base}/health`).then((response) => response.json());
    return [
      ...unlogged.map((event) => `Herald never logged ${event} while its Postgres connections were cut`),
      ...(health.success === false && health.database_failure
        ? []
        : [`Herald's /health did not report its unreachable Postgres: ${JSON.stringify(health).slice(0, 200)}`]),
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

type Dashboards = ReturnType<typeof watchDashboards>;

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
  fake: Node,
  herald: Herald,
  games: Streams,
  dashboards: Dashboards,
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
    await herald.untilConfirmed(step.head);
    const missing = await games.heard(step.head);
    if (missing > 0) unheard.push(`${missing} game streams never heard head ${step.head}`);
    heads++;
    const mark = OVERLAY_RESUME_HEADS.indexOf(heads);
    if (mark > 0) await games.step(mark);
    if (mark === 1) dashboards.breakOff();
    if (mark === 2) dashboards.comeBack();
  }
  await untilSettled(() => games.received());
  return { heads, unheard, pushed };
}

async function overlayPhase(
  answers: Answers,
  set: OverlaySet,
  chain: string,
  worldAddress: string,
  postgres: Postgres,
): Promise<string[]> {
  const payload = readFileSync(join(data, set.checkpoint));
  const facts = readFacts(readCheckpoint(payload));
  const recording = readPreconfirmed(join(data, PRECONFIRMED_RECORDING));
  const blocks = readRecording(set.blocks.map((file) => join(data, file)));
  const fake = startFakeMadara({
    blocks,
    chainId: chain,
    head: recording.firstHead - 1,
    call: (calldata) => homeRingAnswer(facts.rules, calldata),
  });
  const stopFake = own(() => fake.stop());
  fake.setPreconfirmed(recording.initial);
  const databaseUrl = await postgres.database("herald_overlay");
  await seedCheckpoint(databaseUrl, chain, worldAddress, payload, set.block);
  const herald = startHerald("overlay", { rpcUrl: fake.url, manifestPath, databaseUrl });
  const games = watchStreams(streamSubjects(facts.games, facts.players, recording.senders), herald.base, "by head");
  const dashboards = watchDashboards(herald.base, SOURCE_GAME.toString());
  const secondsAt = (head: number) => Number(blocks.get(head)!.header.timestamp);
  try {
    await herald.untilConfirmed(recording.firstHead - 1);
    const differences = await streamRefusals(herald.base, SOURCE_GAME.toString());
    await dashboards.open();
    differences.push(...(await openStreams(games, fake)));
    await games.step(0);
    const replayed = await replayRecording(recording, fake, herald, games, dashboards);
    differences.push(...dashboards.check((secondsAt(recording.lastHead) - secondsAt(recording.firstHead)) / 60));
    const streams = await games.check(answers, "overlay");
    const { acting, snapshots } = await streamHealth(herald.base);
    differences.push(...replayed.unheard, ...streams.differences, ...untestedOverlay(streams, acting, snapshots));
    const seen = games.actingLatency(replayed.pushed, recording.senderOf);
    const stopped = await recordStopped(answers, "overlay", herald, databaseUrl, recording.lastHead);
    const sent = acting.receipt_to_socket_ms;
    console.log(
      `overlay heads ${recording.firstHead}-${recording.lastHead}: ${replayed.heads} heads, ${recording.notifications} pre-confirmed notifications (${recording.failedReads} recorded reads failed); ` +
        `${streamLine(streams)}, ${streams.preconfirmedDiffs} pre-confirmed diffs and ${streams.statuses} statuses; ` +
        `acting player, node push to the sender's client (receipts paced at their recorded gaps up to ${NOTIFICATION_GAP_MS} ms): p50 ${seen.p50} p99 ${seen.p99} max ${seen.max} ms over ${seen.count}; ` +
        `receipt to socket on /health: p50 ${sent.p50} p99 ${sent.p99} ms over ${sent.samples}; ${snapshots.caught_up} new clients caught up after their snapshot; ` +
        `${stoppedLine(stopped)}; ${differences.length} differences`,
    );
    return differences;
  } finally {
    games.stop();
    dashboards.stop();
    await herald.stop("SIGKILL");
    stopFake();
  }
}

async function handoverPhase(set: OverlaySet, chain: string, world: string, postgres: Postgres): Promise<string[]> {
  const payload = readFileSync(join(data, set.checkpoint));
  const facts = readFacts(readCheckpoint(payload));
  const recording = readPreconfirmed(join(data, PRECONFIRMED_RECORDING));
  const node = startFakeMadara({
    blocks: readRecording(set.blocks.map((file) => join(data, file))),
    chainId: chain,
    head: recording.firstHead - 1,
    call: (calldata) => homeRingAnswer(facts.rules, calldata),
  });
  const stopNode = own(() => node.stop());
  node.setPreconfirmed(recording.initial);
  const seeded = async (name: string): Promise<World> => {
    const databaseUrl = await postgres.database(name);
    await seedCheckpoint(databaseUrl, chain, world, payload, set.block);
    return { rpcUrl: node.url, manifestPath, databaseUrl };
  };
  const game = SOURCE_GAME.toString();
  const joined = new Set(facts.players.get(game) ?? []);
  const actors = [...new Set([...recording.senders.filter((sender) => joined.has(sender)), ...joined])];
  try {
    return await handoverDifferences({
      world: await seeded("herald_handover"),
      control: await seeded("herald_handover_control"),
      node,
      recording,
      game,
      actors,
    });
  } finally {
    stopNode();
  }
}

interface ActingPath {
  receipt_to_socket_ms: { samples: number; p50: number | null; p99: number | null };
}

async function streamHealth(base: string): Promise<{ acting: ActingPath; snapshots: SnapshotPath }> {
  return (await (await fetch(`${base}/health`)).json()) as { acting: ActingPath; snapshots: SnapshotPath };
}

function untestedOverlay(
  streams: Awaited<ReturnType<Streams["check"]>>,
  acting: ActingPath,
  snapshots: SnapshotPath,
): string[] {
  return [
    ...(streams.preconfirmedDiffs === 0 || streams.statuses === 0
      ? ["the overlay phase streamed no pre-confirmed diff or no transaction status, so it proves nothing"]
      : []),
    ...(snapshots.caught_up === 0
      ? ["no stream client of the overlay phase caught up with changes published while its snapshot was built"]
      : []),
    ...(acting.receipt_to_socket_ms.samples === 0
      ? ["the overlay phase never reached an acting player's stream, so it measured nothing"]
      : []),
  ];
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

async function untilHalted(base: string) {
  const started = performance.now();
  for (;;) {
    const response = await fetch(`${base}/health`);
    const health = { status: response.status, body: canonical(sharedHealth(await response.json())) };
    if (health.status === 503 || performance.now() - started > HALT_WAIT_MS) return health;
    await Bun.sleep(100);
  }
}

function grownWorld(): string {
  const document = JSON.parse(readFileSync(manifestPath, "utf8"));
  const schema = JSON.parse(readFileSync(join(root, "contracts/l3/world-native/schema/schema.json"), "utf8"));
  document.native.schemas[schema.identity] = schema;
  document.native.activeSchema = schema.identity;
  const path = join(out, "grown-world.json");
  writeFileSync(path, JSON.stringify(document));
  return path;
}

const heldRows = ({ models }: Checkpoint) =>
  new Map(models.filter(({ rows }) => rows.length > 0).map(({ model, rows }) => [model, rows.map(canonical).sort()]));

function loadedLine(herald: Herald): { checkpointBlock: number; decoded_events: number } {
  const line = readFileSync(herald.log, "utf8")
    .split("\n")
    .find((entry) => entry.includes('"herald_native_loaded"'));
  return JSON.parse(line!);
}

async function growthPhase(last: number, world: World, fake: Node): Promise<string[]> {
  fake.setHead(last);
  const before = await savedCheckpoint(world.databaseUrl, last);
  const herald = startHerald("growth", { ...world, manifestPath: grownWorld() });
  try {
    const readyMs = await herald.untilConfirmed(last);
    const { checkpointBlock, decoded_events: replayed } = loadedLine(herald);
    await herald.stop("SIGTERM");
    const after = await savedCheckpoint(world.databaseUrl, last);
    const added = after.models.length - before.models.length;
    const held = heldRows(before);
    const rows = [...held.values()].reduce((sum, kept) => sum + kept.length, 0);
    console.log(
      `growth: a checkpoint of schema ${before.native_schema_identity.slice(0, 8)} restarted on ${after.native_schema_identity.slice(0, 8)} with ${added} models added: ready in ${readyMs} ms, ${rows} rows, ${replayed} events replayed from block ${checkpointBlock}`,
    );
    return [
      ...(added > 0 ? [] : ["growth: the schema added no model, so the phase proves nothing"]),
      ...(Bun.deepEquals(heldRows(after), held) ? [] : ["growth: the rows changed across the restart"]),
      ...(checkpointBlock === last && replayed === 0
        ? []
        : [`growth: Herald replayed ${replayed} events from block ${checkpointBlock}, not none from ${last}`]),
    ];
  } finally {
    await herald.stop("SIGKILL");
  }
}

async function rejectionPhase(
  answers: Answers,
  previous: RecordedBlock,
  worldAddress: string,
  world: World,
  fake: Node,
): Promise<string[]> {
  const last = previous.header.block_number;
  fake.addBlock(rejectedBlock(previous, worldAddress));
  fake.setHead(last);
  const herald = startHerald("rejection", world);
  try {
    await herald.untilConfirmed(last);
    fake.setHead(last + 1);
    const health = await untilHalted(herald.base);
    answers.record("rejection health", String(last + 1), `${health.status} ${health.body}`);
    await herald.stop("SIGTERM");
    await savedCheckpoint(world.databaseUrl, last);
    console.log(`rejection block ${last + 1}: ${health.status} ${health.body.slice(0, 300)}`);
    return health.status === 503 ? [] : [`rejection: health ${health.status}, not halted`];
  } finally {
    await herald.stop("SIGKILL");
  }
}

interface LoadInput {
  chain: string;
  world: string;
  checkpoint: Checkpoint;
  blocks: Map<number, RecordedBlock>;
  facts: Facts;
  postgres: Postgres;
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

async function loadRun(input: LoadInput, scenario: Scenario, name: string, payload: Buffer) {
  const games = gameIds(scenario.games);
  const sourceRules = input.facts.rules.get(SOURCE_GAME.toString())!;
  const rules = new Map(games.map((game) => [game.toString(), sourceRules]));
  const fake = await startLoadNode(loadBlocks(input, games), input.chain, CHECKPOINT_BLOCK, rules);
  const stopFake = own(() => fake.stop());
  const databaseUrl = await input.postgres.database(`herald_load_${name}`);
  await seedCheckpoint(databaseUrl, input.chain, input.world, payload, CHECKPOINT_BLOCK);
  const herald = startHerald(`load-${name}`, { rpcUrl: fake.url, manifestPath, databaseUrl });
  const players = input.facts.players.get(SOURCE_GAME.toString()) ?? [];
  const sites = (input.facts.sites.get(SOURCE_GAME.toString()) ?? []).map((site) => BigInt(site).toString());
  try {
    const readyMs = await herald.untilConfirmed(CHECKPOINT_BLOCK);
    const stalled = measurePressure();
    const cpuBefore = cpuSeconds(herald.pid) ?? 0;
    const clients = openClients(
      clientUrls(herald.base, games, players, scenario.clients),
      CHECKPOINT_BLOCK + 1,
      scenario.connectsPerSecond,
    );
    const connectMs = await clients.untilSnapshotted();
    const routes = readRoutes(herald.base, games, players, sites);
    const pushed = await advanceHeads(CHECKPOINT_BLOCK + 1, (block) => fake.setHead(block));
    await clients.untilHeard(CHECKPOINT_BLOCK + LOAD_HEADS);
    const read = await routes.stop();
    const heads = headLatencies(await clients.reports(), pushed);
    const pressure = stalled();
    const cpu = Number(((cpuSeconds(herald.pid) ?? Infinity) - cpuBefore).toFixed(1));
    const rss = { peakMiB: herald.peak(), endMiB: rssMiB(herald.pid, "VmRSS") };
    await clients.close();
    return {
      scenario: scenario.name,
      timings: scenario.timings,
      appetite: scenario.appetite,
      readyMs,
      connectMs,
      heads,
      routes: Object.fromEntries(Object.entries(read.latencies).map(([route, values]) => [route, quantiles(values)])),
      failures: read.failures,
      rss,
      cpu,
      pressure,
    };
  } finally {
    await herald.stop("SIGKILL");
    await stopFake();
  }
}

async function loadPhase(input: LoadInput): Promise<LoadJudgement> {
  const judged: LoadJudgement = { differences: [], repeated: [], unjudged: [] };
  for (const [index, scenario] of SCENARIOS.entries()) {
    const payload = await copiedCheckpoint(input.checkpoint, gameIds(scenario.games));
    const { differences, repeated, unjudged } = await judgeScenario(scenario.name, async (attempt) => {
      const run = await loadRun(input, scenario, `${index}_${attempt}`, payload);
      reportLoad(run, attempt);
      return {
        faults: loadFaults(run),
        slow: overBudget(run.timings, measuredTimings(run)),
        busy: isBusy(run.pressure),
        waited: pressureText(run.pressure),
      };
    });
    judged.differences.push(...differences);
    judged.repeated.push(...repeated);
    judged.unjudged.push(...unjudged);
  }
  return judged;
}

type LoadResult = Awaited<ReturnType<typeof loadRun>>;

function measuredTimings(run: LoadResult) {
  return {
    headP50Ms: run.heads.all.p50,
    headP999Ms: run.heads.all.p999,
    snapshotP99Ms: run.heads.snapshot.p99,
    routeP99Ms: Math.max(...Object.values(run.routes).map((route) => route.p99)),
  };
}

function loadFaults(run: LoadResult): string[] {
  return [
    ...(run.heads.missing > 0 ? [`${run.heads.missing} heads never reached a client`] : []),
    ...(run.heads.closed > 0 ? [`${run.heads.closed} clients closed`] : []),
    ...run.failures.slice(0, 5),
    ...overBudget(run.appetite, { peakMiB: run.rss.peakMiB ?? Infinity, cpuSeconds: run.cpu }),
  ];
}

function reportLoad(run: LoadResult, attempt: number) {
  const { heads, routes, rss, cpu, pressure } = run;
  const spread = (q: ReturnType<typeof quantiles>) => `p50 ${q.p50} p99 ${q.p99} p99.9 ${q.p999} max ${q.max} ms`;
  console.log(
    `load ${run.scenario}, run ${attempt}: ready ${run.readyMs} ms, ${heads.clients} clients snapshotted in ${run.connectMs} ms (${spread(heads.snapshot)}); ` +
      `head to client over ${heads.all.count}: ${spread(heads.all)} (scope changed for ${heads.changed}: ${spread(heads.changedClients)}), ` +
      `${heads.missing} missed, longest first publish ${heads.longestFirstPublishMs} ms; ` +
      `snapshot route ${spread(routes.snapshot!)}; site route ${spread(routes.site!)}; ` +
      `rss peak ${rss.peakMiB} MiB end ${rss.endMiB} MiB; Herald ran ${cpu} CPU s; harness lag ${heads.harnessLagMs} ms; ` +
      `machine stalled, some or all tasks: ${pressureText(pressure)}; ` +
      `snapshot KiB p50 ${heads.snapshotKiB.p50} max ${heads.snapshotKiB.max}, streamed after snapshots ${heads.streamedMiB} MiB; slowest heads ` +
      heads.slowest.map((head) => `#${head.head} first ${head.first} p50 ${head.p50} max ${head.max}`).join(", "),
  );
  writeFileSync(join(out, `load-${run.scenario.replaceAll(/\W+/g, "-")}-${attempt}.json`), JSON.stringify(run) + "\n");
}

async function recordedPhases(answers: Answers, postgres: Postgres): Promise<string[]> {
  const { chain, world, blocks, overlay } = readRecordings();
  const last = Math.max(...blocks.keys());
  const start = last - LIVE_BLOCKS;
  let facts: Facts | undefined;
  const call = (calldata: string[]) => {
    if (!facts) throw { code: 40, message: "Contract error: no home ring before the live phase" };
    return homeRingAnswer(facts.rules, calldata);
  };
  const fake = startFakeMadara({ blocks, chainId: chain, head: CHECKPOINT_BLOCK + 1, call });
  own(() => fake.stop());
  const databaseUrl = await postgres.database("herald");
  await seedCheckpoint(databaseUrl, chain, world, readFileSync(join(data, "fold.json.gz")), CHECKPOINT_BLOCK);
  const served = { rpcUrl: fake.url, manifestPath, databaseUrl };
  facts = readFacts(await replayPhase(answers, served, fake, start));
  const senders = activeSenders([...blocks.values()].filter((block) => block.header.block_number > start));
  return [
    ...(await livePhase(answers, { start, last }, facts, served, fake, senders)),
    ...(await rejectionPhase(answers, blocks.get(last)!, world, served, fake)),
    ...(await growthPhase(last, served, fake)),
    ...(await overlayPhase(answers, overlay, chain, world, postgres)),
    ...(await handoverPhase(overlay, chain, world, postgres)),
  ];
}

function readRecordings() {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const pinned = readFileSync(join(import.meta.dir, "data.sha256"), "utf8")
    .trim()
    .split("\n");
  const sets = recordingSets(pinned.map((line) => line.split(/\s+/)[1]!));
  return {
    chain: manifest.shard.chainId as string,
    world: `0x${BigInt(manifest.world.address).toString(16)}`,
    blocks: readRecording(sets.replay.map((file) => join(data, file))),
    overlay: sets.overlay,
  };
}

async function judgeLoad(postgres: Postgres): Promise<LoadJudgement> {
  const { chain, world, blocks } = readRecordings();
  const checkpoint = readCheckpoint(readFileSync(join(data, "fold.json.gz")));
  return await loadPhase({ chain, world, checkpoint, blocks, facts: readFacts(checkpoint), postgres });
}

async function main() {
  const writing = process.argv.includes("--write");
  const whole = process.argv.indexOf("--whole");
  const answers = recordAnswers(whole < 0 ? undefined : process.argv[whole + 1]);
  const differences = uncoveredSources(root, out).map(
    (source) => `flow.toml: the herald-rs kind's paths miss ${source}, which the harness loads`,
  );
  let load: LoadJudgement = { differences: [], repeated: [], unjudged: [] };
  let busyInARow = 0;
  try {
    const postgres = await startPostgres();
    differences.push(
      ...(await rulesPhase(answers, postgres)),
      ...(await frontierPhase(answers, postgres)),
      ...(await seasonEndDifferences(postgres)),
      ...(await stoppedGameDifferences(postgres)),
      ...(await recordedPhases(answers, postgres)),
      ...answers.repeated,
    );
    const kept = join(out, "answers");
    answers.keep(kept);
    if (writing) writeGolden(answers.hashes());
    else {
      load = await judgeLoad(postgres);
      busyInARow = countBusyChecks(heraldSource(), load.unjudged.length > 0);
      differences.push(...goldenDifferences(readGolden(), answers.hashes(), kept), ...load.differences);
    }
  } finally {
    await releaseOwned();
  }
  for (const difference of differences.slice(0, 40)) console.log(difference);
  console.log(
    `herald-rs check: ${differences.length} differences${writing ? ", golden.json written" : ""}; the harness peaked at ${rssMiB(process.pid, "VmHWM")} MiB`,
  );
  for (const line of [...load.repeated, ...load.unjudged, ...repeatedlyBusy(busyInARow)])
    console.log(`herald-rs check: ${line}`);
  process.exitCode = checkExitCode(differences, load.unjudged);
}

await main();
