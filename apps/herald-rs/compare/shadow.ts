import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { quantiles } from "./load";
import { compareRoutes, confirmedBlock, factsFromRoutes, routePaths } from "./routes";
import { compareLiveStreams, streamSubjects, streamUrl, type Subject } from "./streams";

const ROUTE_SAMPLE = 50;
const ROUND_MS = 5 * 60_000;
const STREAM_WATCH_MS = 60_000;
const KEPT_DIFFERENCES = 20;
const UNMATCHED_AFTER_MS = 10 * 60_000;

interface Bases {
  ts: string;
  rs: string;
}

function sampled<T>(items: T[], count: number): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other]!, shuffled[index]!];
  }
  return shuffled.slice(0, count);
}

function followHeads(url: string) {
  const arrivals = new Map<number, number>();
  const socket = new WebSocket(url);
  let open = true;
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as { type: string; block?: unknown; preconfirmed?: boolean };
    if (message.type === "hello") socket.send(JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
    const isConfirmedHead = message.type === "head" && !message.preconfirmed && typeof message.block === "number";
    if (isConfirmedHead && !arrivals.has(message.block as number))
      arrivals.set(message.block as number, performance.now());
  };
  socket.onclose = () => {
    open = false;
  };
  return {
    arrivals,
    isOpen: () => open,
    close: () => socket.close(),
  };
}

function followPair(bases: Bases, subject: Subject) {
  return { ts: followHeads(streamUrl(bases.ts, subject)), rs: followHeads(streamUrl(bases.rs, subject)) };
}

export function headClocks(bases: Bases) {
  let followed = "";
  let pairs: { ts: ReturnType<typeof followHeads>; rs: ReturnType<typeof followHeads> }[] = [];
  const close = () => pairs.forEach(({ ts, rs }) => [ts, rs].forEach((follower) => follower.close()));
  return {
    follow(subjects: Subject[]) {
      if (JSON.stringify(subjects) !== followed) {
        close();
        followed = JSON.stringify(subjects);
        pairs = subjects.map((subject) => followPair(bases, subject));
        return;
      }
      pairs = pairs.map((pair, index) => {
        if (pair.ts.isOpen() && pair.rs.isOpen()) return pair;
        pair.ts.close();
        pair.rs.close();
        return followPair(bases, subjects[index]!);
      });
    },
    lagSinceLastRead() {
      const behind = { ts: [] as number[], rs: [] as number[] };
      const worst = { ts: { ms: 0, block: 0 }, rs: { ms: 0, block: 0 } };
      const unmatched = { ts: 0, rs: 0 };
      for (const pair of pairs) {
        for (const [block, tsAt] of pair.ts.arrivals) {
          const rsAt = pair.rs.arrivals.get(block);
          if (rsAt === undefined) continue;
          for (const [herald, at] of [
            ["ts", tsAt],
            ["rs", rsAt],
          ] as const) {
            const lag = at - Math.min(tsAt, rsAt);
            behind[herald].push(lag);
            if (lag > worst[herald].ms) worst[herald] = { ms: Math.round(lag), block };
          }
          pair.ts.arrivals.delete(block);
          pair.rs.arrivals.delete(block);
        }
        for (const herald of ["ts", "rs"] as const)
          for (const [block, at] of pair[herald].arrivals)
            if (performance.now() - at > UNMATCHED_AFTER_MS) {
              unmatched[herald]++;
              pair[herald].arrivals.delete(block);
            }
      }
      const summary = (herald: "ts" | "rs") => ({
        ...quantiles(behind[herald]),
        worst: worst[herald],
        unmatched: unmatched[herald],
      });
      return { ts: summary("ts"), rs: summary("rs") };
    },
    close,
  };
}

const newestGame = (games: string[]) =>
  games.reduce<string | undefined>(
    (newest, game) => (newest && BigInt(newest) > BigInt(game) ? newest : game),
    undefined,
  );

export async function shadowRound(bases: Bases, clocks: ReturnType<typeof headClocks>, watchMs = STREAM_WATCH_MS) {
  const facts = await factsFromRoutes(bases.ts);
  const head = (await confirmedBlock(bases.ts)) ?? 0;
  const game = newestGame(facts.openGames);
  const subjects = game ? streamSubjects([game], facts.players, []) : [];
  clocks.follow(subjects);
  const [routes, streams] = await Promise.all([
    compareRoutes(head, sampled(routePaths(facts, false), ROUTE_SAMPLE), bases),
    compareLiveStreams(subjects, bases, watchMs),
  ]);
  return { head, games: facts.games.length, routes, streams, headsBehind: clocks.lagSinceLastRead() };
}

function roundLine(round: Awaited<ReturnType<typeof shadowRound>>) {
  const { routes, streams } = round;
  return {
    ...round,
    routes: {
      ...routes,
      mismatches: routes.mismatches.length,
      differences: routes.mismatches.slice(0, KEPT_DIFFERENCES),
    },
    streams: {
      ...streams,
      mismatches: streams.differences.length,
      differences: streams.differences.slice(0, KEPT_DIFFERENCES),
    },
  };
}

async function watchShadow(bases: Bases, out: string) {
  mkdirSync(out, { recursive: true });
  const rounds = join(out, "rounds.jsonl");
  const clocks = headClocks(bases);
  for (;;) {
    const started = Date.now();
    const line = await shadowRound(bases, clocks).then(roundLine, (error: unknown) => ({ error: String(error) }));
    appendFileSync(rounds, `${JSON.stringify({ at: new Date(started).toISOString(), ...line })}\n`);
    await Bun.sleep(Math.max(0, started + ROUND_MS - Date.now()));
  }
}

if (import.meta.main)
  await watchShadow({ ts: process.env.HERALD_TS_URL!, rs: process.env.HERALD_RS_URL! }, process.env.HERALD_SHADOW_OUT!);
