import { setTimeout as sleep } from "node:timers/promises";
import type { Shard } from "@bibliothecadao/eternum/game-client";
import { failsTooOften } from "./figures";
import { nextOrder, orderKey, type Stance } from "./orders";
import { enterGame, reasonOf, sendOrder, type Player, type Sample } from "./player";
import { openTarget, type Target } from "./target";

export interface Arrival {
  player: number;
  at: number;
  firstOrders: number;
  stays: boolean;
}

export type Job =
  | { do: "open"; target: Target }
  | { do: "enter"; arrivals: Arrival[] }
  | { do: "play"; stance: Stance; until: number; endsOnFailures: boolean };

export type Request = Job | { do: "stop" };

export type Report = { samples: Sample[] } | { failed: string };

const REFUSED_FOR_MS = 60_000;
const IDLE_MS = 3_000;
const CATCHING_UP_RETRY_MS = 1_000;

const seated = new Map<number, Player & { refused: Set<string> }>();
let target: Target;
let shard: Shard;
let stopped = false;

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.do === "stop") return void (stopped = true);
  const samples: Sample[] = [];
  const report: Report = await run(data, (sample) => samples.push(sample)).then(
    () => ({ samples }),
    (error: unknown) => ({ failed: reasonOf(error) }),
  );
  self.postMessage(report);
};

async function run(job: Job, record: (sample: Sample) => void): Promise<void> {
  if (job.do === "open") {
    target = job.target;
    shard = await openTarget(target.heraldUrl);
  } else if (job.do === "enter") {
    await Promise.all(job.arrivals.map((arrival) => arrive(arrival, record)));
  } else {
    const latest: Sample[] = [];
    const keep = (sample: Sample) => {
      record(sample);
      latest.push(sample);
      if (job.endsOnFailures && failsTooOften(latest)) stopped = true;
    };
    await Promise.all([...seated.keys()].map((player) => playUntil(player, job.stance, job.until, keep)));
  }
}

async function arrive({ player, at, firstOrders, stays }: Arrival, record: (sample: Sample) => void): Promise<void> {
  if (seated.has(player)) return;
  await sleep(Math.max(0, at - Date.now()));
  const entered = await enterGame(shard, target, player, record).catch(() => undefined);
  if (!entered) return;
  seated.set(player, { ...entered, refused: new Set() });
  for (let order = 0; order < firstOrders; order++) await playOnce(player, "play", record);
  if (stays) return;
  entered.client.dispose();
  seated.delete(player);
}

async function playUntil(
  player: number,
  stance: Stance,
  until: number,
  record: (sample: Sample) => void,
): Promise<void> {
  while (!stopped && Date.now() < until) await playOnce(player, stance, record);
}

async function playOnce(player: number, stance: Stance, record: (sample: Sample) => void): Promise<void> {
  const seat = seated.get(player)!;
  const order = plan(player, stance, record);
  if (!order) return void (await sleep(IDLE_MS));
  const sample = await sendOrder(player, seat.client, order);
  record(sample);
  if (isCatchingUp(sample)) return void (await sleep(CATCHING_UP_RETRY_MS));
  if (sample.outcome !== "applied") holdBack(seat.refused, orderKey(order));
  if (stance !== "fight") await sleep(thinkingMs());
}

function plan(player: number, stance: Stance, record: (sample: Sample) => void) {
  try {
    return nextOrder(seated.get(player)!, stance);
  } catch (error) {
    record({ player, kind: "Plan", at: Date.now(), outcome: "unsent", reason: reasonOf(error) });
    return undefined;
  }
}

export const isCatchingUp = ({ reason }: Pick<Sample, "reason">): boolean => reason?.includes("catching up") ?? false;

function holdBack(refused: Set<string>, key: string): void {
  refused.add(key);
  setTimeout(() => refused.delete(key), REFUSED_FOR_MS).unref();
}

const thinkingMs = () => 2_000 + Math.random() * 4_000;
