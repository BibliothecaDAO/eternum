import { CONTRACT_REASON_WORDS, sharedWords } from "@bibliothecadao/types";
import type { Shard } from "@bibliothecadao/eternum/game-client";
import { knowsEveryOwner } from "./fair-play";
import { failsTooOften } from "./figures";
import { pauseIn } from "./pause";
import { nextOrder, orderKey, type Stance } from "./orders";
import { enterGame, reasonOf, sendOrder, type Player, type Sample } from "./player";
import { loadPlayersOn, openTarget, type Target } from "./target";

export interface Arrival {
  player: number;
  at: number;
  firstOrders: number;
  stays: boolean;
}

export type Job =
  | { do: "open"; target: Target; accounts: number }
  | { do: "enter"; arrivals: Arrival[] }
  | { do: "play"; stance: Stance; until: number };

export type Request = Job | { do: "stop" };

export type Report = { samples: Sample[]; entered: number } | { failed: string } | { failing: true };

const REFUSED_FOR_MS = 60_000;
const IDLE_MS = 3_000;
const CATCHING_UP_RETRY_MS = 1_000;

const seated = new Map<number, Player & { loadPlayers: ReadonlySet<bigint>; refused: Set<string> }>();
let target: Target;
let shard: Shard;
let loadPlayers: ReadonlySet<bigint>;
const stopping = new AbortController();
const pause = pauseIn(stopping.signal);

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  if (data.do === "stop") return stopping.abort();
  const samples: Sample[] = [];
  const report: Report = await run(data, (sample) => samples.push(sample)).then(
    (entered) => ({ samples, entered }),
    (error: unknown) => ({ failed: reasonOf(error) }),
  );
  self.postMessage(report);
};

async function run(job: Job, record: (sample: Sample) => void): Promise<number> {
  if (job.do === "open") {
    target = job.target;
    shard = await openTarget(target.heraldUrl);
    loadPlayers = loadPlayersOn(shard, job.accounts);
    return 0;
  }
  const latest: Sample[] = [];
  const keep = (sample: Sample) => {
    record(sample);
    if (sample.outcome !== "skipped" && !isCatchingUp(sample)) latest.push(sample);
    if (failsTooOften(latest)) self.postMessage({ failing: true } satisfies Report);
  };
  if (job.do === "enter")
    return (await Promise.all(job.arrivals.map((arrival) => arrive(arrival, keep)))).filter(Boolean).length;
  await Promise.all([...seated.keys()].map((player) => playUntil(player, job.stance, job.until, keep)));
  return seated.size;
}

async function arrive({ player, at, firstOrders, stays }: Arrival, record: (sample: Sample) => void): Promise<boolean> {
  if (seated.has(player)) return true;
  await pause(at - Date.now());
  if (stopping.signal.aborted) return false;
  const entered = await enterGame(shard, target, player, record).catch(() => undefined);
  if (!entered) return false;
  seated.set(player, { ...entered, loadPlayers, refused: new Set() });
  for (let order = 0; order < firstOrders && !stopping.signal.aborted; order++) await playOnce(player, "play", record);
  if (stays) return true;
  entered.client.dispose();
  seated.delete(player);
  return true;
}

async function playUntil(
  player: number,
  stance: Stance,
  until: number,
  record: (sample: Sample) => void,
): Promise<void> {
  while (!stopping.signal.aborted && Date.now() < until) await playOnce(player, stance, record);
}

async function playOnce(player: number, stance: Stance, record: (sample: Sample) => void): Promise<void> {
  const seat = seated.get(player)!;
  const order = plan(player, stance, record);
  if (!order) return pause(IDLE_MS);
  const sample = await sendOrder(player, seat.client, order);
  record(sample);
  if (isCatchingUp(sample)) return pause(CATCHING_UP_RETRY_MS);
  if (sample.outcome !== "applied") holdBack(seat.refused, orderKey(order));
  if (stance !== "fight") await pause(thinkingMs());
}

function plan(player: number, stance: Stance, record: (sample: Sample) => void) {
  const seat = seated.get(player)!;
  try {
    if (knowsEveryOwner(seat.client)) return nextOrder(seat, stance);
    record({ player, kind: "Plan", at: Date.now(), outcome: "skipped" });
    return undefined;
  } catch (error) {
    record({ player, kind: "Plan", at: Date.now(), outcome: "unsent", reason: reasonOf(error) });
    return undefined;
  }
}

export const isCatchingUp = ({ reason }: Pick<Sample, "reason">): boolean =>
  Object.entries(CONTRACT_REASON_WORDS).some(
    ([said, words]) => words === sharedWords.revert.deepSettling && reason?.includes(said),
  );

function holdBack(refused: Set<string>, key: string): void {
  refused.add(key);
  setTimeout(() => refused.delete(key), REFUSED_FOR_MS).unref();
}

const thinkingMs = () => 2_000 + Math.random() * 4_000;
