import { quantiles } from "./load";
import { compareRoutes, confirmedBlock, factsFromRoutes, routePaths } from "./routes";
import { compareLiveStreams, streamSubjects, streamUrl, type Subject } from "./streams";

const ROUTE_SAMPLE = 50;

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
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as { type: string; block?: unknown; preconfirmed?: boolean };
    if (message.type === "hello") socket.send(JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
    const isConfirmedHead = message.type === "head" && !message.preconfirmed && typeof message.block === "number";
    if (isConfirmedHead && !arrivals.has(message.block as number))
      arrivals.set(message.block as number, performance.now());
  };
  return { arrivals, close: () => socket.close() };
}

type HeadClock = { ts: ReturnType<typeof followHeads>; rs: ReturnType<typeof followHeads> };

function followPair(bases: Bases, subject: Subject): HeadClock {
  return { ts: followHeads(streamUrl(bases.ts, subject)), rs: followHeads(streamUrl(bases.rs, subject)) };
}

function headsBehind(clocks: HeadClock[]) {
  const behind = { ts: [] as number[], rs: [] as number[] };
  const worst = { ts: { ms: 0, block: 0 }, rs: { ms: 0, block: 0 } };
  for (const clock of clocks)
    for (const [block, tsAt] of clock.ts.arrivals) {
      const rsAt = clock.rs.arrivals.get(block);
      if (rsAt === undefined) continue;
      for (const [herald, at] of [
        ["ts", tsAt],
        ["rs", rsAt],
      ] as const) {
        const lag = at - Math.min(tsAt, rsAt);
        behind[herald].push(lag);
        if (lag > worst[herald].ms) worst[herald] = { ms: Math.round(lag), block };
      }
    }
  const summary = (herald: "ts" | "rs") => ({ ...quantiles(behind[herald]), worst: worst[herald] });
  return { ts: summary("ts"), rs: summary("rs") };
}

const newestGame = (games: string[]) =>
  games.reduce<string | undefined>(
    (newest, game) => (newest && BigInt(newest) > BigInt(game) ? newest : game),
    undefined,
  );

export async function shadowRound(bases: Bases, watchMs: number) {
  const facts = await factsFromRoutes(bases.ts);
  const head = (await confirmedBlock(bases.ts)) ?? 0;
  const game = newestGame(facts.openGames);
  const subjects = game ? streamSubjects([game], facts.players, []) : [];
  const clocks = subjects.map((subject) => followPair(bases, subject));
  try {
    const [routes, streams] = await Promise.all([
      compareRoutes(head, sampled(routePaths(facts, false), ROUTE_SAMPLE), bases),
      compareLiveStreams(subjects, bases, watchMs),
    ]);
    return { head, games: facts.games.length, routes, streams, headsBehind: headsBehind(clocks) };
  } finally {
    clocks.forEach(({ ts, rs }) => [ts, rs].forEach((follower) => follower.close()));
  }
}
