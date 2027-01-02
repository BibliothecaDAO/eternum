import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CairoCustomEnum } from "starknet";
import {
  battleEvent,
  checkpointOf,
  gameRegistryEvent,
  manifest,
  rowEvent,
  rulesEvent,
} from "../../../contracts/l3/world-native/codec/fixtures";
import { nativeIdentifiers } from "../../../contracts/l3/world-native/schema/client.gen";
import { startFakeMadara } from "./fake-madara";
import { handoverSeat, out, own, seedCheckpoint, startHerald, type Herald, type Postgres } from "./processes";
import { CHAIN_ID, CHAIN_WORLD, chainBlock, chainDocument } from "./release-rules";
import { StreamClient, streamUrl, until } from "./streams";

const FRONTIER = "1";
const BLITZ = "2";
const PLAYERS = ["0x111", "0x222", "0x333"];
const START = 1_800_000_000;
const END = START + 864_000;
const CHECKPOINT = manifest.native.deploymentBlock + 10;
const READ = CHECKPOINT + 1;
const BROKEN = CHECKPOINT + 2;
const AFTER = CHECKPOINT + 3;
const LAST = CHECKPOINT + 4;
const UNSAVED = CHECKPOINT + 5;

type Event = ReturnType<typeof rowEvent>;

const registry = (game: string, family: number) =>
  gameRegistryEvent({
    game_id: Number(game),
    family,
    start_settling_at: String(START - 100),
    start_main_at: String(START),
    scheduled_end_at: String(END),
    end_at: String(END),
  });

const rules = (game: string) => [
  rulesEvent(game, "14400"),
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
    ...rules(FRONTIER),
    ...rules(BLITZ),
  ]);

const glory = (amount: bigint) => rowEvent("RaceMember", [FRONTIER, "1"], { glory: amount, contribution: 0n });
const points = (player: number, amount: bigint) =>
  rowEvent("BlitzPoints", [BLITZ, PLAYERS[player]!], { points: amount });

const cutShort = (event: Event): Event => ({ ...event, data: event.data.slice(0, -1) });

const battle = () => battleEvent("7", "8", String(START), BLITZ);

const brokenBlocks = (sent: (event: Event) => Event) => [
  chainBlock(BROKEN, START + 2, [points(0, 20n), glory(2n), sent(points(1, 5n)), sent(battle()), glory(3n)]),
  chainBlock(UNSAVED, END, [sent(battle()), glory(6n)]),
];

const chain = () =>
  new Map([
    [CHECKPOINT, chainBlock(CHECKPOINT, START, [])],
    [READ, chainBlock(READ, START + 1, [glory(1n), points(0, 10n)])],
    [AFTER, chainBlock(AFTER, START + 3, [points(2, 7n), glory(4n)])],
    [LAST, chainBlock(LAST, START + 4, [glory(5n)])],
    ...brokenBlocks(cutShort).map((block) => [block.header.block_number, block] as const),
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

async function battlesIn(base: string): Promise<string> {
  const response = await fetch(`${base}/games/${BLITZ}/history?model=BattleEvent`);
  const { items } = (await response.json()) as { items: { block_number: number }[] };
  return items
    .map((item) => Number(item.block_number))
    .sort((left, right) => left - right)
    .join(" ");
}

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

async function storyProgress(base: string) {
  const response = await fetch(`${base}/history/story-events?after=${READ}:0:0`);
  const page = await response.json();
  return [
    response.status,
    page.complete_through_block,
    page.next_cursor.block,
    page.items.map((item: { block_number: number }) => item.block_number).join(","),
  ].join("/");
}

const stillStopped = async (base: string): Promise<Expected[]> => [
  ["global story cursor before recovery", await storyProgress(base), `200/${READ}/${READ}/`],
  ["health after a restart that still cannot read it", await stoppedGames(base), `200 game ${BLITZ} at ${BROKEN}`],
  ["the Frontier game's glory after that restart", await gloryIn(base), "5"],
];

async function recoveredRanks(base: string) {
  const response = await fetch(`${base}/games/${BLITZ}/days/0/ranks`);
  const ranks = await response.json();
  return [response.status, ranks.game_id, ranks.day_index, ranks.confirmed_block, JSON.stringify(ranks.entries)].join(
    " ",
  );
}

const caughtUp = async (base: string): Promise<Expected[]> => [
  ["global stories after recovery", await storyProgress(base), `200/${UNSAVED}/${UNSAVED}/${BROKEN},${UNSAVED}`],
  ["health after a handover to one that can read it", await stoppedGames(base), "200 none"],
  ["the Frontier game's glory after the recovery", await gloryIn(base), "6"],
  ["day closed during stopped-game replay", await recoveredRanks(base), `200 ${BLITZ} 0 ${LAST} []`],
  ["the Blitz game's points after the recovery", await pointsIn(base), "5 7 20"],
  ["the blocks of the Blitz game's battles in its history", await battlesIn(base), `${BROKEN} ${UNSAVED}`],
];

export async function stoppedGameDifferences(postgres: Postgres): Promise<string[]> {
  const manifestPath = join(out, "stopped-game-world.json");
  writeFileSync(manifestPath, JSON.stringify(chainDocument()));
  const fake = startFakeMadara({ blocks: chain(), chainId: CHAIN_ID, head: READ });
  const stopFake = own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_stopped_game");
  const world = { rpcUrl: fake.url, manifestPath, databaseUrl };
  await seedCheckpoint(
    databaseUrl,
    CHAIN_ID,
    CHAIN_WORLD,
    gzipSync(JSON.stringify(checkpoint())),
    CHECKPOINT,
    manifestPath,
  );
  const herald = startHerald("stopped-game", world);
  try {
    const differences = await servedOnPastTheFault(herald, fake.setHead);
    await herald.stop("SIGTERM");
    const seat = handoverSeat();
    const again = startHerald("stopped-game-again", world, seat);
    await again.untilConfirmed(LAST);
    differences.push(...differing(await stillStopped(again.base)));
    fake.setHead(UNSAVED);
    await again.untilConfirmed(UNSAVED);
    for (const block of brokenBlocks((event) => event)) fake.addBlock(block);
    const follower = watch(again.base, FRONTIER);
    await until([follower], (client) => client.snapshotEnded());
    const read = startHerald("stopped-game-read", world, seat);
    await again.left();
    await read.untilConfirmed(UNSAVED);
    differences.push(...differing([["retiring writer close", follower.closes.join(", "), "1012 herald_replaced"]]));
    follower.kill();
    differences.push(...differing(await caughtUp(read.base)));
    await read.stop("SIGTERM");
    console.log(
      `stopped game: a Blitz row Herald cannot read at block ${BROKEN}, Frontier served to ${LAST}, then a restart and a handover to one that can: ${differences.length} differences`,
    );
    return differences;
  } finally {
    await herald.stop("SIGKILL");
    stopFake();
  }
}
