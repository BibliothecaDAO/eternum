import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { readHerald } from "@bibliothecadao/eternum/shard";
import environments from "../../first/environments.json";
import { boxLoad, readLines } from "./box";
import type { Arrival, Job, Report, Request } from "./crowd";
import { figuresOf, type Played, playedOrFailed, playsAndSkips, type Window, windowsUntil } from "./figures";
import { pauseIn } from "./pause";
import type { Sample } from "./player";
import { reportOf } from "./report";
import { assertFrontierGame, openTarget, readOrCreateSeed, type Target } from "./target";
import { deepTickSeconds, watchChain, type Watched } from "./watch";

const FIRST_ORDERS = 3;
const ARRIVALS_A_SECOND = 2;

interface Setting {
  accounts: number;
  online: number;
  workers: number;
  runs: number;
  minutes: number;
}

interface Run extends Played {
  watched: Watched;
}

interface Recorded {
  scenario: string;
  setting: string;
  runs: Run[];
}

type Crowd = Awaited<ReturnType<typeof openCrowd>>;

interface Stage {
  crowd: Crowd;
  target: Target;
  setting: Setting;
}

const scenarios: Record<string, (stage: Stage, run: number) => Promise<Played>> = {
  play: steadyPlay,
  join: joinRush,
  "day-end": dayEnd,
  deep: deepCatchUp,
  fights: busyFights,
};

async function steadyPlay({ crowd, setting }: Stage) {
  const seats = await seatOnline(crowd, setting);
  const from = Date.now();
  const until = from + minutes(setting.minutes);
  console.error(`the first of ${setting.online} players plays at ${new Date(from).toISOString()}`);
  const { samples } = await crowd.play("play", until);
  const to = Date.now();
  console.error(`the last play ended at ${new Date(to).toISOString()}${to < until ? ", before its time" : ""}`);
  return thenPlayed(seats, [{ label: "steady play", from, to }], samples);
}

async function joinRush({ crowd, setting }: Stage, run: number) {
  const from = Date.now();
  const share = Math.ceil(setting.accounts / setting.runs);
  const players = numbers(run * share, Math.min(setting.accounts, (run + 1) * share));
  const spacing = minutes(setting.minutes) / players.length;
  const played = await crowd.enter(
    players.map((player, index) => ({
      player,
      at: from + index * spacing,
      firstOrders: FIRST_ORDERS,
      stays: player < setting.online,
    })),
  );
  return { windows: [{ label: "join rush", from, to: Date.now() }], ...played, called: players.length };
}

async function dayEnd({ crowd, target, setting }: Stage) {
  const seats = await seatOnline(crowd, setting);
  const day = minutes(setting.minutes);
  const endsAt = await nextDayEnd(target, day, crowd);
  await crowd.pause(endsAt - day - Date.now());
  const { samples } = await crowd.play("play", endsAt + day);
  const windows = [
    { label: "before the day ends", from: endsAt - day, to: endsAt },
    { label: "after the day ends", from: endsAt, to: endsAt + day },
  ];
  return thenPlayed(seats, windows, samples);
}

async function deepCatchUp({ crowd, setting }: Stage) {
  const seats = await seatOnline(crowd, setting);
  await crowd.pause(minutes(setting.minutes));
  const from = Date.now();
  const { samples } = await crowd.play("play", from + minutes(setting.minutes));
  return thenPlayed(seats, [{ label: "all act after a quiet spell", from, to: Date.now() }], samples);
}

async function busyFights({ crowd, setting }: Stage) {
  const seats = await seatOnline(crowd, setting);
  const gatherFrom = Date.now();
  const gathering = await crowd.play("gather", gatherFrom + minutes(setting.minutes));
  const from = Date.now();
  const fighting = await crowd.play("fight", from + minutes(1));
  const windows = [
    { label: "armies gather", from: gatherFrom, to: from },
    { label: "all fight at once", from, to: Date.now() },
  ];
  return thenPlayed(seats, windows, [...gathering.samples, ...fighting.samples]);
}

async function seatOnline(crowd: Crowd, { online }: Setting): Promise<Played> {
  const from = Date.now();
  const seats = await crowd.enter(
    numbers(0, online).map((player) => ({
      player,
      at: from + (player * 1_000) / ARRIVALS_A_SECOND,
      firstOrders: 0,
      stays: true,
    })),
  );
  const entering = { label: "players enter", from, to: Date.now() };
  return { windows: seats.samples.length > 0 ? [entering] : [], ...seats, called: online };
}

const thenPlayed = (seats: Played, windows: Window[], samples: Sample[]): Played => ({
  ...seats,
  windows: [...seats.windows, ...windows],
  samples: [...seats.samples, ...samples],
});

async function nextDayEnd(
  { heraldUrl, gameId }: Target,
  notBefore: number,
  { pause, stopping }: Crowd,
): Promise<number> {
  for (;;) {
    const { games } = await readHerald(heraldUrl, "directory", {});
    const endsAt = games.find((game) => game.game_id === gameId)?.day_ends_at;
    if (!endsAt) throw new Error(`Game ${gameId} has no day in play`);
    if (stopping.aborted || endsAt * 1_000 - Date.now() > notBefore) return endsAt * 1_000;
    await pause(5_000);
  }
}

async function openCrowd(target: Target, { workers: size, accounts, online }: Setting) {
  const workers = numbers(0, size).map(() => new Worker(new URL("./crowd.ts", import.meta.url)));
  const tell = (worker: Worker, request: Request) => worker.postMessage(request);
  const stop = new AbortController();
  stop.signal.addEventListener("abort", () => workers.forEach((worker) => tell(worker, { do: "stop" })));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => stop.abort());
  const ask = (worker: Worker, job: Job) =>
    new Promise<Extract<Report, { samples: Sample[] }>>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Report>) => {
        if ("failing" in data) stop.abort();
        else if ("failed" in data) reject(new Error(data.failed));
        else resolve(data);
      };
      worker.onerror = ({ message }) => reject(new Error(message));
      tell(worker, job);
    });
  const askAll = async (jobOf: (index: number) => Job) => {
    const reports = await Promise.all(workers.map((worker, index) => ask(worker, jobOf(index))));
    return {
      samples: reports.flatMap(({ samples }) => samples),
      entered: reports.reduce((total, { entered }) => total + entered, 0),
    };
  };
  await askAll(() => ({ do: "open", target, accounts: Math.max(accounts, online) }));
  return {
    stopping: stop.signal,
    pause: pauseIn(stop.signal),
    enter: (arrivals: Arrival[]) =>
      askAll((index) => ({ do: "enter", arrivals: arrivals.filter(({ player }) => player % size === index) })),
    play: (stance: Extract<Job, { do: "play" }>["stance"], until: number) =>
      askAll(() => ({ do: "play", stance, until })),
    close: () => workers.forEach((worker) => worker.terminate()),
  };
}

async function record(scenario: string, target: Target, setting: Setting): Promise<Recorded> {
  const shard = await openTarget(target.heraldUrl);
  const deepTick = scenario === "deep" ? await deepTickSeconds(shard, target.gameId) : undefined;
  const crowd = await openCrowd(target, setting);
  const runs: Run[] = [];
  let failed = false;
  try {
    for (let run = 0; run < setting.runs && !failed && !crowd.stopping.aborted; run++) {
      const stop = watchChain(shard, target.gameId, deepTick);
      const { failure, ...played } = await playedOrFailed(() => scenarios[scenario]!({ crowd, target, setting }, run));
      failed = failure !== undefined;
      const watched = await stop();
      runs.push({ ...played, windows: windowsUntil(watched.until, played.windows), watched });
      const { plays, skips } = playsAndSkips(played.samples);
      const ended = failure === undefined ? `done, ${plays.length} plays, ${skips} skipped` : `failed: ${failure}`;
      console.error(`${scenario}: run ${run + 1} of ${setting.runs} ${ended}`);
    }
  } finally {
    crowd.close();
  }
  if (failed) process.exitCode = 1;
  return { scenario, setting: describe(target, setting), runs };
}

const describe = ({ heraldUrl, gameId }: Target, { accounts, online, workers, minutes: length }: Setting) =>
  `game ${gameId} on ${heraldUrl}: ${accounts} accounts, ${online} online, ${workers} workers, ${length} minutes`;

function report({ scenario, setting, runs }: Recorded, boxFile?: string, namesFile?: Record<string, string>): string {
  const lines = boxFile ? readLines(boxFile) : [];
  const figures = runs.flatMap(({ windows, samples, watched, entered, called }) =>
    windows.map((window) => ({
      ...figuresOf(window, samples, watched),
      inGame: { entered, called },
      ...(boxFile ? { box: boxLoad(lines, window, namesFile ?? {}) } : {}),
    })),
  );
  return reportOf(scenario, setting, figures);
}

const numbers = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index);
const minutes = (count: number) => count * 60_000;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      herald: { type: "string", default: `https://herald.${environments.dev.zone}` },
      identity: { type: "string", default: `${environments.dev.origin}/api` },
      game: { type: "string" },
      accounts: { type: "string", default: "1200" },
      online: { type: "string", default: "300" },
      workers: { type: "string", default: "6" },
      runs: { type: "string", default: "3" },
      minutes: { type: "string", default: "5" },
      out: { type: "string", default: "output/load" },
      box: { type: "string" },
      names: { type: "string" },
    },
  });
  const [command, file] = positionals;
  const names = values.names ? ((await Bun.file(values.names).json()) as Record<string, string>) : undefined;
  if (command === "report" && file)
    return console.log(report((await Bun.file(file).json()) as Recorded, values.box, names));
  if (!command || !(command in scenarios) || !values.game)
    throw new Error(`Usage: load <${Object.keys(scenarios).join("|")}> --game ID, or load report FILE [--box FILE]`);
  const operatorToken = process.env.OPERATOR_TOKEN;
  if (!operatorToken) throw new Error("OPERATOR_TOKEN is needed to approve the players' devices");
  mkdirSync(values.out, { recursive: true });
  const target: Target = {
    heraldUrl: values.herald,
    identityUrl: values.identity,
    gameId: whole(values.game),
    seed: readOrCreateSeed(join(values.out, "seed")),
    operatorToken,
  };
  await assertFrontierGame(target);
  const recorded = await record(command, target, {
    accounts: whole(values.accounts),
    online: whole(values.online),
    workers: whole(values.workers),
    runs: whole(values.runs),
    minutes: Number(values.minutes),
  });
  const written = join(values.out, `${command}-${Date.now()}.json`);
  await Bun.write(written, JSON.stringify(recorded));
  console.log(report(recorded, values.box, names));
  console.log(written);
}

function whole(value: string): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error(`${value} is not a whole number above 0`);
  return number;
}

await main();
process.exit();
