import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { readHerald } from "@bibliothecadao/eternum/shard";
import environments from "../../first/environments.json";
import { boxLoad, readLines } from "./box";
import type { Arrival, Job, Report, Request } from "./crowd";
import { figuresOf, type Window } from "./figures";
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

interface Run {
  windows: Window[];
  samples: Sample[];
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

const scenarios: Record<string, (stage: Stage, run: number) => Promise<{ windows: Window[]; samples: Sample[] }>> = {
  play: steadyPlay,
  join: joinRush,
  "day-end": dayEnd,
  deep: deepCatchUp,
  fights: busyFights,
};

async function steadyPlay({ crowd, setting }: Stage) {
  const arrivals = await seatOnline(crowd, setting);
  const refused = arrivals.find(({ outcome }) => outcome !== "applied");
  if (refused) throw new Error(`Player ${refused.player} did not enter, ${refused.kind}: ${refused.reason}`);
  const from = Date.now();
  const until = from + minutes(setting.minutes);
  console.error(`the first of ${setting.online} players plays at ${new Date(from).toISOString()}`);
  const samples = await crowd.play("play", until, { endsOnFailures: true });
  const to = Date.now();
  console.error(`the last play ended at ${new Date(to).toISOString()}${to < until ? ", before its time" : ""}`);
  return { windows: [{ label: "steady play", from, to }], samples };
}

async function joinRush({ crowd, setting }: Stage, run: number) {
  const from = Date.now();
  const share = Math.ceil(setting.accounts / setting.runs);
  const players = numbers(run * share, Math.min(setting.accounts, (run + 1) * share));
  const spacing = minutes(setting.minutes) / players.length;
  const samples = await crowd.enter(
    players.map((player, index) => ({
      player,
      at: from + index * spacing,
      firstOrders: FIRST_ORDERS,
      stays: player < setting.online,
    })),
  );
  return { windows: [{ label: "join rush", from, to: Date.now() }], samples };
}

async function dayEnd({ crowd, target, setting }: Stage) {
  await seatOnline(crowd, setting);
  const day = minutes(setting.minutes);
  const endsAt = await nextDayEnd(target, day);
  await Bun.sleep(Math.max(0, endsAt - day - Date.now()));
  const samples = await crowd.play("play", endsAt + day);
  return {
    windows: [
      { label: "before the day ends", from: endsAt - day, to: endsAt },
      { label: "after the day ends", from: endsAt, to: endsAt + day },
    ],
    samples,
  };
}

async function deepCatchUp({ crowd, setting }: Stage) {
  await seatOnline(crowd, setting);
  await Bun.sleep(minutes(setting.minutes));
  const from = Date.now();
  const samples = await crowd.play("play", from + minutes(setting.minutes));
  return { windows: [{ label: "all act after a quiet spell", from, to: Date.now() }], samples };
}

async function busyFights({ crowd, setting }: Stage) {
  await seatOnline(crowd, setting);
  const gathering = await crowd.play("gather", Date.now() + minutes(setting.minutes));
  const from = Date.now();
  const fighting = await crowd.play("fight", from + minutes(1));
  return { windows: [{ label: "all fight at once", from, to: Date.now() }], samples: [...gathering, ...fighting] };
}

function seatOnline(crowd: Crowd, { online }: Setting): Promise<Sample[]> {
  const from = Date.now();
  return crowd.enter(
    numbers(0, online).map((player) => ({
      player,
      at: from + (player * 1_000) / ARRIVALS_A_SECOND,
      firstOrders: 0,
      stays: true,
    })),
  );
}

async function nextDayEnd({ heraldUrl, gameId }: Target, notBefore: number): Promise<number> {
  for (;;) {
    const { games } = await readHerald(heraldUrl, "directory", {});
    const endsAt = games.find((game) => game.game_id === gameId)?.day_ends_at;
    if (!endsAt) throw new Error(`Game ${gameId} has no day in play`);
    if (endsAt * 1_000 - Date.now() > notBefore) return endsAt * 1_000;
    await Bun.sleep(5_000);
  }
}

async function openCrowd(target: Target, size: number) {
  const workers = numbers(0, size).map(() => new Worker(new URL("./crowd.ts", import.meta.url)));
  const tell = (worker: Worker, request: Request) => worker.postMessage(request);
  const ask = (worker: Worker, job: Job) =>
    new Promise<Sample[]>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Report>) =>
        "failed" in data ? reject(new Error(data.failed)) : resolve(data.samples);
      worker.onerror = ({ message }) => reject(new Error(message));
      tell(worker, job);
    });
  const askAll = async (jobOf: (index: number) => Job) =>
    (await Promise.all(workers.map((worker, index) => ask(worker, jobOf(index))))).flat();
  await askAll(() => ({ do: "open", target }));
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => workers.forEach((worker) => tell(worker, { do: "stop" })));
  return {
    enter: (arrivals: Arrival[]) =>
      askAll((index) => ({ do: "enter", arrivals: arrivals.filter(({ player }) => player % size === index) })),
    play: (stance: Extract<Job, { do: "play" }>["stance"], until: number, { endsOnFailures = false } = {}) =>
      askAll(() => ({ do: "play", stance, until, endsOnFailures })),
    close: () => workers.forEach((worker) => worker.terminate()),
  };
}

async function record(scenario: string, target: Target, setting: Setting): Promise<Recorded> {
  const shard = await openTarget(target.heraldUrl);
  const deepTick = scenario === "deep" ? await deepTickSeconds(shard, target.gameId) : undefined;
  const crowd = await openCrowd(target, setting.workers);
  const runs: Run[] = [];
  try {
    for (let run = 0; run < setting.runs; run++) {
      const stop = watchChain(shard, target.gameId, deepTick);
      const played = await scenarios[scenario]!({ crowd, target, setting }, run);
      runs.push({ ...played, watched: await stop() });
      console.error(`${scenario}: run ${run + 1} of ${setting.runs} done, ${played.samples.length} plays`);
    }
  } finally {
    crowd.close();
  }
  return { scenario, setting: describe(target, setting), runs };
}

const describe = ({ heraldUrl, gameId }: Target, { accounts, online, workers, minutes: length }: Setting) =>
  `game ${gameId} on ${heraldUrl}: ${accounts} accounts, ${online} online, ${workers} workers, ${length} minutes`;

function report({ scenario, setting, runs }: Recorded, boxFile?: string, namesFile?: Record<string, string>): string {
  const lines = boxFile ? readLines(boxFile) : [];
  const figures = runs.flatMap(({ windows, samples, watched }) =>
    windows.map((window) => ({
      ...figuresOf(window, samples, watched),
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
process.exit(0);
