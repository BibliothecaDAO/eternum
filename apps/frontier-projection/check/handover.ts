import { createConnection, type Socket } from "node:net";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readHistoryTables } from "./history";
import { quantiles } from "./load";
import type { PreconfirmedRecording } from "./preconfirmed";
import {
  handoverSeat,
  savedCheckpoint,
  startHerald,
  WAIT_MS,
  type Herald,
  type Seat,
  type SnapshotPath,
  type World,
} from "./processes";
import { DASHBOARDS } from "./dashboards";
import {
  isClockHead,
  label,
  routeSnapshot,
  seqGap,
  StreamClient,
  streamUrl,
  unlikeSnapshot,
  type Subject,
} from "./streams";
import type { startFakeMadara } from "./fake-madara";

const HANDOVERS = 10;
const STREAMS = 100;
const ASKERS = 10;
const ASK_GAP_MS = 10;
const ANSWER_WAIT_MS = 5_000;
const RECONNECT_MS = [100, 200];
const NOTIFICATION_GAP_MS = 5;
const HEAD_GAP_MS = 60;
const HEARD_WAIT_MS = 10_000;
const FROZEN_MS = 250;
const SEATED_WAIT_MS = 60_000;

type Node = ReturnType<typeof startFakeMadara>;

const reconnectDelay = () => RECONNECT_MS[0]! + Math.random() * (RECONNECT_MS[1]! - RECONNECT_MS[0]!);

function ask(socket: Socket): Promise<{ status: number; closing: boolean }> {
  return new Promise((resolve, reject) => {
    let text = "";
    const done = (settle: () => void) => {
      clearTimeout(timer);
      socket.removeAllListeners("data").removeAllListeners("close").removeAllListeners("error");
      socket.on("error", () => undefined);
      settle();
    };
    const timer = setTimeout(() => done(() => reject(new Error("no answer in time"))), ANSWER_WAIT_MS);
    socket.on("error", (error) => done(() => reject(error)));
    socket.on("close", () => done(() => reject(new Error("closed before its answer"))));
    socket.on("data", (chunk) => {
      text += chunk.toString("latin1");
      const end = text.indexOf("\r\n\r\n");
      const length = Number(/^content-length: (\d+)/im.exec(text.slice(0, end))?.[1]);
      if (end < 0 || text.length < end + 4 + length) return;
      done(() =>
        resolve({ status: Number(text.slice(9, 12)), closing: /^connection: close/im.test(text.slice(0, end)) }),
      );
    });
    socket.write("GET /health HTTP/1.1\r\nHost: herald\r\n\r\n");
  });
}

function askWhile(port: number) {
  let running = true;
  const failures: string[] = [];
  const latencies: number[] = [];
  const asker = async (kept: boolean) => {
    let socket: Socket | undefined;
    while (running) {
      const started = performance.now();
      try {
        socket ??= createConnection({ host: "127.0.0.1", port, noDelay: true });
        const { status, closing } = await ask(socket);
        latencies.push(performance.now() - started);
        if (status !== 200) failures.push(`/health answered ${status}`);
        if (closing || !kept) socket = void socket.end();
      } catch (error) {
        failures.push(`${kept ? "a kept" : "a new"} connection: ${error}`);
        socket = void socket?.destroy();
      }
      await Bun.sleep(ASK_GAP_MS * ASKERS);
    }
    socket?.destroy();
  };
  const askers = Array.from({ length: ASKERS * 2 }, async (_, index) => {
    await Bun.sleep((index % ASKERS) * ASK_GAP_MS);
    await asker(index < ASKERS);
  });
  return async () => {
    running = false;
    await Promise.all(askers);
    return { failures, latencies: quantiles(latencies) };
  };
}

class Follower extends StreamClient {
  private stopped = false;

  constructor(
    base: string,
    readonly subject: Subject,
  ) {
    super(streamUrl(base, subject));
  }

  protected override lost() {
    if (this.stopped) return;
    const request = { epoch: this.epoch, seq: this.seq };
    setTimeout(() => !this.stopped && this.open(request), reconnectDelay());
  }

  snapshots = () => this.messages.filter((message) => message.type === "snapshot_end").length;

  stop() {
    this.stopped = true;
    this.kill();
  }
}

async function untilConfirmed(base: string, head: number) {
  const started = performance.now();
  while (performance.now() - started < WAIT_MS) {
    const health = await fetch(`${base}/health`).then(
      (response) => response.json() as Promise<{ confirmed_block: number }>,
      () => undefined,
    );
    if (health && health.confirmed_block >= head) return;
    await Bun.sleep(5);
  }
  throw new Error(`no Herald confirmed head ${head}`);
}

async function playWhile(recording: PreconfirmedRecording, node: Node, bases: string[], running: () => boolean) {
  const pushed = new Map<number, number>();
  for (const step of recording.steps) {
    if ("notification" in step) {
      node.push(step.notification);
      await Bun.sleep(NOTIFICATION_GAP_MS);
      continue;
    }
    node.setPreconfirmed(step.preconfirmed);
    pushed.set(step.head, performance.now());
    node.setHead(step.head);
    await Promise.all([Bun.sleep(HEAD_GAP_MS), ...bases.map((base) => untilConfirmed(base, step.head))]);
    const confirmedInFull = !step.preconfirmed?.transactions.length;
    if (!running() && confirmedInFull) break;
  }
  return pushed;
}

async function connected(path: string): Promise<Socket> {
  const started = performance.now();
  for (;;) {
    const socket = createConnection(path);
    const refused = await new Promise<Error | undefined>((resolve) =>
      socket.once("connect", () => resolve(undefined)).once("error", resolve),
    );
    if (!refused) return socket;
    if (performance.now() - started > ANSWER_WAIT_MS) throw refused;
    await Bun.sleep(5);
  }
}

async function abandonedHandover({ directory }: Seat, asks: boolean): Promise<void> {
  const socket = await connected(join(directory, "handover.sock"));
  const heard = () =>
    new Promise<void>((resolve, reject) => {
      const listen = (chunk: Buffer) => {
        if (!chunk.includes("\n")) return;
        socket.off("data", listen);
        resolve();
      };
      socket.on("data", listen).once("error", reject);
    });
  await heard();
  if (asks) {
    socket.write("take over\n");
    await heard();
  }
  socket.destroy();
}

async function handOver(serving: Herald, index: number, world: World, seat: Seat): Promise<Herald> {
  await abandonedHandover(seat, index % 2 === 0);
  const doomed = startHerald(`handover-${index}-killed`, world, seat);
  await Bun.sleep(index * 250);
  if (await tookOverBeforeFrozen(serving, doomed)) {
    doomed.signal("SIGCONT");
    await serving.left();
    return doomed;
  }
  await doomed.stop("SIGKILL");
  const next = startHerald(`handover-${index}`, world, seat);
  await serving.left();
  return next;
}

async function handOverToTheLaterOfTwo(serving: Herald, world: World, seat: Seat): Promise<Herald> {
  const next = startHerald("handover-crowd-first", world, seat);
  await waitFor(() => logged(next, "herald_took_over").length > 0, SEATED_WAIT_MS);
  const later = startHerald("handover-crowd-later", world, seat);
  await waitFor(() => pauses(next).length > 0, SEATED_WAIT_MS);
  if (pauses(next).length !== 1) throw new Error("a Herald started as another took over did not wait its turn");
  await serving.left();
  await next.left();
  return later;
}

const logged = <Event>(herald: Herald, event: string) =>
  readFileSync(herald.log, "utf8")
    .split("\n")
    .filter((line) => line.includes(`"event":"${event}"`))
    .map((line) => JSON.parse(line) as Event);

const pauses = (herald: Herald) =>
  logged<{ durationMs: number }>(herald, "herald_handed_over").map(({ durationMs }) => durationMs);

async function tookOverBeforeFrozen(serving: Herald, next: Herald): Promise<boolean> {
  next.signal("SIGSTOP");
  await Bun.sleep(FROZEN_MS);
  return pauses(serving).length > 0;
}

const rebuiltStreams = (herald: Herald) =>
  logged<{ rebuilt: number }>(herald, "herald_streams_adopted").reduce((sum, { rebuilt }) => sum + rebuilt, 0);

async function firstAnswers({ base }: Herald): Promise<SnapshotPath> {
  const health = (await (await fetch(`${base}/health`)).json()) as { snapshots: SnapshotPath };
  return health.snapshots;
}

function headDelays(followers: Follower[], pushed: Map<number, number>): number[] {
  return followers.flatMap((follower) =>
    [...pushed].flatMap(([block, at]) => {
      const arrived = follower.messages.findIndex(
        (message) => message.type === "head" && !isClockHead(message) && message.block === block,
      );
      return arrived < 0 ? [] : [follower.arrivals[arrived]! - at];
    }),
  );
}

async function followerDifferences(follower: Follower, control: string): Promise<string[]> {
  const gap = seqGap(follower.messages, follower.subject.models ? "narrowed" : "whole");
  const unlike = unlikeSnapshot(follower.state(), await routeSnapshot(control, follower.subject));
  return [
    ...(follower.snapshots() === 1 ? [] : [`took ${follower.snapshots()} snapshots, not 1`]),
    ...(gap ? [gap] : []),
    ...(unlike.length > 0 ? [`${unlike.length} rows differ from a Herald never replaced, e.g. ${unlike[0]}`] : []),
  ].map((difference) => `handover stream ${label(follower.subject)}: ${difference}`);
}

async function tableDifferences(databaseUrl: string, controlUrl: string): Promise<string[]> {
  const [handed, control] = [await readHistoryTables(databaseUrl), await readHistoryTables(controlUrl)];
  return Object.keys(control).flatMap((table) => {
    const [rows, expected] = [new Map(handed[table]), new Map(control[table])];
    const unlike = [...new Set([...rows.keys(), ...expected.keys()])].filter(
      (key) => rows.get(key) !== expected.get(key),
    );
    return unlike.length > 0 ? [`handover table ${table}: ${unlike.length} rows differ, e.g. ${unlike[0]}`] : [];
  });
}

export async function handoverDifferences(input: {
  world: World;
  control: World;
  node: Node;
  recording: PreconfirmedRecording;
  game: string;
  actors: string[];
}): Promise<string[]> {
  const { world, control, node, recording, game, actors } = input;
  const seat = handoverSeat();
  const unreplaced = startHerald("handover-control", control);
  let serving = startHerald("handover-first", world, seat);
  const subjects: Subject[] = [
    ...actors.slice(0, STREAMS).map((actor) => ({ game, actor })),
    { game, models: DASHBOARDS["the aspects' race"]! },
  ];
  const followers = subjects.map((subject) => new Follower(serving.base, subject));
  try {
    await serving.untilConfirmed(recording.firstHead - 1);
    await unreplaced.untilConfirmed(recording.firstHead - 1);
    followers.forEach((follower) => follower.open());
    await waitFor(() => followers.every((follower) => follower.snapshotEnded()));
    const stopAsking = askWhile(seat.port);
    let running = true;
    const playing = playWhile(recording, node, [serving.base, unreplaced.base], () => running);
    const durations: number[] = [];
    let rebuilt = 0;
    for (let index = 0; index < HANDOVERS; index++) {
      const before = serving;
      serving = await handOver(before, index, world, seat);
      durations.push(...pauses(before));
      rebuilt += rebuiltStreams(serving);
    }
    running = false;
    const pushed = await playing;
    const last = node.head();
    await waitFor(() => followers.every((follower) => follower.heard(last)));
    const { failures, latencies } = await stopAsking();
    const differences = (
      await Promise.all(followers.map((follower) => followerDifferences(follower, unreplaced.base)))
    ).flat();
    const delays = quantiles(headDelays(followers, pushed));
    const opened = followers.reduce((sum, follower) => sum + follower.opened, 0) - followers.length;
    const { built: snapshots, resumed } = await firstAnswers(serving);
    followers.forEach((follower) => follower.stop());
    serving = await handOverToTheLaterOfTwo(serving, world, seat);
    await serving.stop("SIGTERM");
    await unreplaced.stop("SIGTERM");
    const [handed, expected] = [
      await savedCheckpoint(world.databaseUrl, last),
      await savedCheckpoint(control.databaseUrl, last),
    ];
    console.log(
      `handover: ${durations.length} of ${HANDOVERS} while ${pushed.size} heads came, streams paused ${durations.join(", ")} ms; ` +
        `${latencies.count} requests, ${failures.length} unanswered, slowest ${latencies.max} ms; ` +
        `${followers.length} streams, ${opened} resumed, ${snapshots} snapshots built for the last to resume, ${rebuilt} rebuilt in the pause, head to client p50 ${delays.p50} p99 ${delays.p99} max ${delays.max} ms`,
    );
    return [
      ...(durations.length === HANDOVERS ? [] : [`handover: ${durations.length} of ${HANDOVERS} took over`]),
      ...(rebuilt === 0 ? [] : [`handover: ${rebuilt} streams were rebuilt while nothing streamed`]),
      ...(snapshots === 0 ? [] : [`handover: ${snapshots} snapshots were built for streams that resumed`]),
      ...(resumed >= followers.length
        ? []
        : [`handover: /health counts ${resumed} resumed streams of the ${followers.length} that came back`]),
      ...failures.map((failure) => `handover request: ${failure}`),
      ...differences,
      ...(Bun.deepEquals(handed, expected) ? [] : ["handover: the saved checkpoint is not the unreplaced Herald's"]),
      ...(await tableDifferences(world.databaseUrl, control.databaseUrl)),
    ];
  } finally {
    followers.forEach((follower) => follower.stop());
    await serving.stop("SIGKILL");
    await unreplaced.stop("SIGKILL");
  }
}

async function waitFor(done: () => boolean, limit = HEARD_WAIT_MS) {
  const started = performance.now();
  while (performance.now() - started < limit && !done()) await Bun.sleep(25);
}
