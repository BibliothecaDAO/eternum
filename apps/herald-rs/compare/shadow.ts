import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { compareRoutes, confirmedBlock, factsFromRoutes, routePaths } from "./routes";
import { compareLiveStreams, streamSubjects } from "./streams";

const ROUTE_SAMPLE = 50;
const ROUND_MS = 5 * 60_000;
const STREAM_WATCH_MS = 60_000;
const KEPT_DIFFERENCES = 20;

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

const newestGame = (games: string[]) => games.reduce((newest, game) => (BigInt(game) > BigInt(newest) ? game : newest));

export async function shadowRound(bases: Bases, watchMs = STREAM_WATCH_MS) {
  const facts = await factsFromRoutes(bases.ts);
  const head = (await confirmedBlock(bases.ts)) ?? 0;
  const subjects = streamSubjects([newestGame(facts.games)], facts.players, []);
  const [routes, streams] = await Promise.all([
    compareRoutes(head, sampled(routePaths(facts, false), ROUTE_SAMPLE), bases),
    compareLiveStreams(subjects, bases, watchMs),
  ]);
  return { head, games: facts.games.length, routes, streams };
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
  for (;;) {
    const started = Date.now();
    const line = await shadowRound(bases).then(roundLine, (error: unknown) => ({ error: String(error) }));
    appendFileSync(rounds, `${JSON.stringify({ at: new Date(started).toISOString(), ...line })}\n`);
    await Bun.sleep(Math.max(0, started + ROUND_MS - Date.now()));
  }
}

if (import.meta.main)
  await watchShadow({ ts: process.env.HERALD_TS_URL!, rs: process.env.HERALD_RS_URL! }, process.env.HERALD_SHADOW_OUT!);
