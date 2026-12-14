import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CairoCustomEnum } from "starknet";
import {
  checkpointOf,
  gameRegistryEvent,
  manifest,
  rowEvent,
  rulesEvent,
} from "../../../contracts/l3/world-native/codec/fixtures";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";
import { startFakeMadara } from "./fake-madara";
import { out, own, seedCheckpoint, startHerald, type Herald, type Postgres, type World } from "./processes";
import { CHAIN_ID, CHAIN_WORLD, chainBlock, chainDocument } from "./release-rules";
import { StreamClient, streamUrl, until } from "./streams";

const FRONTIER = "1";
const BLITZ = "2";
const PLAYERS = ["0x111", "0x222", "0x333"];
const START = 1_800_000_000;
const CHECKPOINT = manifest.native.deploymentBlock + 10;
const READ = CHECKPOINT + 1;
const BROKEN = CHECKPOINT + 2;
const AFTER = CHECKPOINT + 3;
const LAST = CHECKPOINT + 4;

type Event = ReturnType<typeof rowEvent>;

const registry = (game: string, family: number) =>
  gameRegistryEvent({
    game_id: Number(game),
    family,
    start_settling_at: String(START - 100),
    start_main_at: String(START),
    scheduled_end_at: String(START + 864_000),
    end_at: String(START + 864_000),
  });

const rules = (game: string, dayUnit?: string) => [
  rulesEvent(game, dayUnit),
  rowEvent("SettlementRules", [game], {
    registration_start: 0,
    registration_limit: 0,
    mode: new CairoCustomEnum({ Single: {} }),
    spacing: 4,
  }),
];

const checkpoint = () =>
  checkpointOf([
    registry(FRONTIER, nativeIdentifiers.family.FRONTIER),
    registry(BLITZ, nativeIdentifiers.family.BLITZ),
    ...rules(FRONTIER, "14400"),
    ...rules(BLITZ),
  ]);

const glory = (amount: bigint) => rowEvent("RaceMember", [FRONTIER, "1"], { glory: amount, contribution: 0n });
const points = (player: number, amount: bigint) =>
  rowEvent("BlitzPoints", [BLITZ, PLAYERS[player]!], { points: amount });

const cutShort = (event: Event): Event => ({ ...event, data: event.data.slice(0, -1) });

const brokenBlock = (blitz: Event) => chainBlock(BROKEN, START + 2, [points(0, 20n), glory(2n), blitz, glory(3n)]);

const chain = () =>
  new Map([
    [CHECKPOINT, chainBlock(CHECKPOINT, START, [])],
    [READ, chainBlock(READ, START + 1, [glory(1n), points(0, 10n)])],
    [BROKEN, brokenBlock(cutShort(points(1, 5n)))],
    [AFTER, chainBlock(AFTER, START + 3, [points(2, 7n), glory(4n)])],
    [LAST, chainBlock(LAST, START + 4, [glory(5n)])],
  ]);

async function amountsOf(base: string, game: string, model: string, member: string): Promise<string> {
  const response = await fetch(`${base}/games/${game}/snapshot?models=${model}`);
  const body = await response.json();
  if (response.status !== 200) return `${response.status} ${body.error}`;
  return (body.models[0].rows as { value: Record<string, string> }[])
    .map(({ value }) => Number(value[member]))
    .sort((left, right) => left - right)
    .join(" ");
}

const gloryIn = (base: string) => amountsOf(base, FRONTIER, "RaceMember", "glory");
const pointsIn = (base: string) => amountsOf(base, BLITZ, "BlitzPoints", "points");

async function stoppedGames(base: string): Promise<string> {
  const response = await fetch(`${base}/health`);
  const { stopped_games: stopped = {} } = (await response.json()) as {
    stopped_games?: Record<string, { block: number }>;
  };
  const named = Object.entries(stopped).map(([game, { block }]) => `game ${game} at ${block}`);
  return `${response.status} ${named.join(", ") || "none"}`;
}

function watch(base: string, game: string): StreamClient {
  const client = new StreamClient(streamUrl(base, { game }));
  own(() => client.kill());
  client.open();
  return client;
}

type Expected = [what: string, found: string, wanted: string];

const differing = (expected: Expected[]) =>
  expected.flatMap(([what, found, wanted]) =>
    found === wanted ? [] : [`stopped game: ${what} is ${found}, not ${wanted}`],
  );

async function servedOnPastTheFault(herald: Herald, setHead: (block: number) => void): Promise<string[]> {
  await herald.untilConfirmed(READ);
  const before = await pointsIn(herald.base);
  const frontier = watch(herald.base, FRONTIER);
  const blitz = watch(herald.base, BLITZ);
  await until([frontier, blitz], (client) => client.snapshotEnded());
  for (const head of [BROKEN, AFTER, LAST]) {
    setHead(head);
    await herald.untilConfirmed(head);
  }
  await until([frontier, blitz], (client) => client.heard(LAST));
  const differences = differing([
    ["the Blitz game's rows before the fault", before, "10"],
    ["the Frontier game's glory after it", await gloryIn(herald.base), "5"],
    ["the Frontier stream's closes", frontier.closes.join(", "), ""],
    ["the Frontier stream's last head", String(frontier.heard(LAST)), "true"],
    ["the Blitz stream's closes", String(blitz.closes.length), "1"],
    ["the Blitz game's route", await pointsIn(herald.base), "503 game_stopped"],
    ["health", await stoppedGames(herald.base), `200 game ${BLITZ} at ${BROKEN}`],
  ]);
  frontier.kill();
  blitz.kill();
  return differences;
}

async function restarted(phase: string, world: World, expected: (base: string) => Promise<Expected[]>) {
  const herald = startHerald(phase, world);
  try {
    await herald.untilConfirmed(LAST);
    const differences = differing(await expected(herald.base));
    await herald.stop("SIGTERM");
    return differences;
  } finally {
    await herald.stop("SIGKILL");
  }
}

const stillStopped = async (base: string): Promise<Expected[]> => [
  ["health after a restart that still cannot read it", await stoppedGames(base), `200 game ${BLITZ} at ${BROKEN}`],
  ["the Frontier game's glory after that restart", await gloryIn(base), "5"],
];

const caughtUp = async (base: string): Promise<Expected[]> => [
  ["health after a restart that can read it", await stoppedGames(base), "200 none"],
  ["the Frontier game's glory after the recovery", await gloryIn(base), "5"],
  ["the Blitz game's points after the recovery", await pointsIn(base), "5 7 20"],
];

export async function stoppedGameDifferences(postgres: Postgres): Promise<string[]> {
  const manifestPath = join(out, "stopped-game-world.json");
  writeFileSync(manifestPath, JSON.stringify(chainDocument()));
  const fake = startFakeMadara({ blocks: chain(), chainId: CHAIN_ID, head: READ });
  const stopFake = own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_stopped_game");
  const world = { rpcUrl: fake.url, manifestPath, databaseUrl };
  await seedCheckpoint(databaseUrl, CHAIN_ID, CHAIN_WORLD, gzipSync(JSON.stringify(checkpoint())), CHECKPOINT);
  const herald = startHerald("stopped-game", world);
  try {
    const differences = await servedOnPastTheFault(herald, fake.setHead);
    await herald.stop("SIGTERM");
    differences.push(...(await restarted("stopped-game-again", world, stillStopped)));
    fake.addBlock(brokenBlock(points(1, 5n)));
    differences.push(...(await restarted("stopped-game-read", world, caughtUp)));
    console.log(
      `stopped game: a Blitz row Herald cannot read at block ${BROKEN}, Frontier served to ${LAST}, then two restarts: ${differences.length} differences`,
    );
    return differences;
  } finally {
    await herald.stop("SIGKILL");
    stopFake();
  }
}
