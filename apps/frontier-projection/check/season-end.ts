import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { CairoOption, CairoOptionVariant, CairoCustomEnum } from "starknet";
import {
  checkpointOf,
  gameRegistryEvent,
  manifest,
  rowEvent,
  rulesEvent,
  structureValue,
} from "../../../contracts/l3/world-native/codec/fixtures";
import setFixture from "../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { isScopedGameSyncModel } from "../../../packages/core/src/sync/model-manifest";
import { aspects } from "../../../packages/types/src/constants/aspects";
import { StructureType } from "../../../packages/types/src/constants/structures";
import { stranger } from "./callers";
import { startFakeMadara } from "./fake-madara";
import { canonical } from "./golden";
import { out, own, seedCheckpoint, startHerald, type Postgres } from "./processes";
import { CHAIN_ID, CHAIN_WORLD, chainBlock, chainDocument } from "./release-rules";
import { homeRingAnswer, stateAfter, StreamClient, streamUrl, type Subject } from "./streams";

const GAME = "1";
const START = 1_800_000_000;
const DAY_UNIT = 14_400;
const SCHEDULED_END = START + 80 * DAY_UNIT;
const WON_AT = START + 600;
const PLAYER = "0x111";
const RIVAL = "0x222";
const COLD_STREAM = "0x333";
const SLOW_CHAIN = "0x444";
const SLOW_NEIGHBOUR = "0x555";
const RUSH = Array.from({ length: 16 }, (_, index) => `0x${(0x600 + index).toString(16)}`);
const SPACING = 100;
const CHECKPOINT = manifest.native.deploymentBlock + 10;

const WON = CHECKPOINT + 2;
const STREAM_WAIT_MS = 10_000;
const RING_READ_MS = 200;
const SLOW_RING_READ_MS = 4_000;
const LONGEST_ENTRY_MS = 3_000;

const registry = (endAt: number) =>
  gameRegistryEvent({
    game_id: 1,
    name: "0x46726f6e74696572",
    seed: "42",
    start_settling_at: String(START - DAY_UNIT),
    start_main_at: String(START),
    scheduled_end_at: String(SCHEDULED_END),
    end_at: String(endAt),
  });

const realm = (home: number, owner: string) => {
  const site = { col: (home - 1) * SPACING + SPACING / 2, row: SPACING / 2 };
  const army = home + 100;
  const camp = home + 200;
  return [
    rowEvent("Structure", [GAME, String(home)], {
      ...structureValue,
      owner: BigInt(owner),
      base: { ...structureValue.base, category: StructureType.Realm, level: 2 },
      metadata: { ...structureValue.metadata, realm_id: home, order: home },
    }),
    rowEvent("HomeAspect", [GAME, String(home)], { aspect: aspects[home % aspects.length]!.id }),
    ...[0, 1, 2].map((step) =>
      rowEvent("TileOpt", [GAME, "0", String(site.col + step), String(site.row + 1)], { data: 11n }),
    ),
    rowEvent("ExplorerTroops", [GAME, String(army)], {
      ...setFixtureTroops(),
      owner: BigInt(home),
    }),
    rowEvent("ArmyDay", [GAME, String(army)], { day: 0 }),
    rowEvent("TileOccupancy", [GAME, "0", String(site.col + 1), String(site.row + 1)], {
      entity_id: BigInt(army),
      category: 15,
      is_structure: false,
    }),
    rowEvent("ExpeditionSite", [GAME, String(camp)], {
      category: StructureType.Camp,
      initial_guard_count: 1n,
      alt: false,
      col: site.col + 2,
      row: site.row + 1,
      clear: new CairoOption(CairoOptionVariant.None),
    }),
    rowEvent("ExpeditionSpire", [GAME, String(home), "0", "0"], {
      reveals: 3,
      location: new CairoOption(CairoOptionVariant.Some, { alt: false, x: site.col - 2, y: site.row + 1 }),
    }),
  ];
};

function setFixtureTroops() {
  const { troops } = setFixture.expected.value;
  return {
    troops: {
      ...troops,
      category: new CairoCustomEnum({ Knight: {} }),
      tier: new CairoCustomEnum({ T1: {} }),
      count: 4_000_000_000n,
      stamina: new CairoCustomEnum({ Inline: { amount: 0n, settled_at: 0n, remainder: 0n } }),
    },
  };
}

const checkpoint = () =>
  checkpointOf([
    registry(SCHEDULED_END),
    rulesEvent(GAME, String(DAY_UNIT)),
    rowEvent("SettlementRules", [GAME], {
      registration_start: 0,
      registration_limit: 0,
      mode: new CairoCustomEnum({ Single: {} }),
      spacing: SPACING,
    }),
    ...realm(1, PLAYER),
    ...realm(2, RIVAL),
    ...realm(3, COLD_STREAM),
    ...realm(4, SLOW_CHAIN),
    ...realm(5, SLOW_NEIGHBOUR),
    ...RUSH.flatMap((player, index) => realm(6 + index, player)),
  ]);

const finish = [
  registry(WON_AT),
  rowEvent("AspectHyperstructure", [GAME, "3"], { height: 10_000 }),
  rowEvent("RaceMember", [GAME, "1"], { glory: 7n, contribution: 5n }),
  rowEvent("RaceResult", [GAME], {
    winner: new CairoOption(CairoOptionVariant.Some, 3),
    ended_at: WON_AT,
    scheduled_end_at: SCHEDULED_END,
  }),
];

const blocks = new Map([
  [CHECKPOINT, chainBlock(CHECKPOINT, START + 500, [])],
  [CHECKPOINT + 1, chainBlock(CHECKPOINT + 1, START + 590, [])],
  [WON, chainBlock(WON, WON_AT, finish)],
  [WON + 1, chainBlock(WON + 1, WON_AT + 5, [])],
]);

const ON_THE_MAP = ["TileOpt", "ExplorerTroops", "ArmyDay", "TileOccupancy", "ExpeditionSite", "ExpeditionSpire"];
const HOME_RING_TILES = 7;

const ringRules = new Map([
  [
    GAME,
    {
      GameRegistry: { seed: "42", start_main_at: START, end_at: WON_AT, scheduled_end_at: SCHEDULED_END },
      SliceRules: { day_unit_seconds: DAY_UNIT },
      SettlementRules: { spacing: SPACING },
    },
  ],
]);

type MapRows = Record<string, string[]>;

const mapOf = (client: StreamClient): MapRows => mapRows(client.state());

const mapRows = (state: Map<string, string>): MapRows => {
  const rows = [...state];
  return Object.fromEntries(
    ON_THE_MAP.map((name) => [
      name,
      rows.flatMap(([key, value]) => (key.startsWith(`${name}:`) ? [`${key} ${value}`] : [])).sort(),
    ]),
  );
};

const hasItsHomeRing = (client: StreamClient) => mapOf(client).TileOpt!.length >= HOME_RING_TILES;

async function until(met: () => boolean) {
  for (const deadline = performance.now() + STREAM_WAIT_MS; !met() && performance.now() < deadline; )
    await Bun.sleep(20);
}

function openMap(base: string, player: string, address?: string): StreamClient {
  const client = new StreamClient(streamUrl(base, { game: GAME, actor: player }), false, address);
  own(() => client.kill());
  client.open();
  return client;
}

async function firstOpened(base: string, player: string): Promise<MapRows> {
  const client = openMap(base, player);
  await until(() => client.snapshotEnded() && hasItsHomeRing(client));
  client.kill();
  return mapOf(client);
}

const firstSnapshot = (client: StreamClient): MapRows => {
  const ended = client.messages.findIndex((message) => message.type === "snapshot_end");
  return mapRows(stateAfter(client.messages.slice(0, ended + 1)));
};

async function openedCold(
  base: string,
  player: string,
  address?: string,
): Promise<{ client: StreamClient; ms: number }> {
  const asked = performance.now();
  const client = openMap(base, player, address);
  await until(() => client.snapshotEnded());
  return { client, ms: performance.now() - asked };
}

async function coldEntryDifferences(base: string, slowChain: () => void): Promise<string[]> {
  const cold = await openedCold(base, COLD_STREAM);
  const first = firstSnapshot(cold.client);
  const beside = await firstOpened(base, COLD_STREAM);
  slowChain();
  const household = stranger();
  const [slow, neighbour] = await Promise.all([
    openedCold(base, SLOW_CHAIN, household),
    openedCold(base, SLOW_NEIGHBOUR, household),
  ]);
  const slowest = Math.max(slow.ms, neighbour.ms);
  const early = firstSnapshot(slow.client);
  await until(() => hasItsHomeRing(slow.client));
  const followed = hasItsHomeRing(slow.client);
  [cold, slow, neighbour].forEach(({ client }) => client.kill());
  console.log(
    `cold entry: a stream in ${cold.ms.toFixed(0)} ms with the chain answering in ${RING_READ_MS} ms, ${slowest.toFixed(0)} ms for two behind one address with it answering in ${SLOW_RING_READ_MS} ms`,
  );
  return [
    ...(canonical(first) === canonical(beside)
      ? []
      : [`cold entry: the first snapshot holds ${countsOf(first)}, a later stream ${countsOf(beside)}`]),
    ...(slowest < LONGEST_ENTRY_MS ? [] : [`cold entry: a slow chain held a stream ${slowest.toFixed(0)} ms`]),
    ...(early.TileOpt!.length < HOME_RING_TILES && followed
      ? []
      : [`cold entry: past a slow chain the snapshot held ${countsOf(early)}, then ${countsOf(mapOf(slow.client))}`]),
  ];
}

async function rushDifferences(base: string): Promise<string[]> {
  const entered = await Promise.all(RUSH.map((player) => openedCold(base, player, stranger())));
  entered.forEach(({ client }) => client.kill());
  const without = entered.filter(({ client }) => firstSnapshot(client).TileOpt!.length < HOME_RING_TILES);
  const slowest = Math.max(...entered.map(({ ms }) => ms));
  console.log(`rush: ${RUSH.length} players entered at once, the last in ${slowest.toFixed(0)} ms`);
  return without.length === 0
    ? []
    : [`rush: ${without.length} of ${RUSH.length} players entered at once without their home ring`];
}

interface Reselection {
  name: string;
  from: { actor?: string };
  visit?: string;
}

const RESELECTIONS: Reselection[] = [
  { name: "a signed-out visit", from: {}, visit: PLAYER },
  { name: "a sign-out", from: { actor: PLAYER } },
];

async function openedSubject(base: string, subject: Omit<Subject, "game">): Promise<StreamClient> {
  const client = new StreamClient(streamUrl(base, { game: GAME, ...subject }));
  own(() => client.kill());
  client.open();
  await until(() => client.snapshotEnded());
  return client;
}

async function reselectionDifferences(base: string, { name, from, visit }: Reselection): Promise<string[]> {
  const direct = await openedSubject(base, { visit });
  const moved = await openedSubject(base, from);
  moved.select(null, visit);
  const scope = () => moved.messages.find((message) => message.type === "scope");
  await until(() => moved.closes.length > 0 || scope() !== undefined);
  [direct, moved].forEach((client) => client.kill());
  const answer = scope();
  if (!answer) return [`${name}: no scope came, closed ${moved.closes[0] ?? "never"}`];
  const rows = answer.set as { model: string; key: string; value: unknown }[];
  const shown = new Map(rows.map(({ model, key, value }) => [`${model}:${key}`, canonical(value)]));
  const expected = new Map(
    [...direct.state()].filter(([key]) => isScopedGameSyncModel(key.split(":")[0]!, answer.expedition === true)),
  );
  const unlike = [...new Set([...shown.keys(), ...expected.keys()])].filter(
    (key) => shown.get(key) !== expected.get(key),
  );
  console.log(`${name}: ${shown.size} rows, opened directly ${expected.size}`);
  return [
    ...(answer.actor === undefined && answer.visit === visit
      ? []
      : [`${name}: answered for ${answer.actor} visiting ${answer.visit}`]),
    ...(expected.size > 0 && unlike.length === 0
      ? []
      : [`${name}: ${unlike.length} of ${expected.size} rows unlike a stream opened there, e.g. ${unlike[0]}`]),
  ];
}

const countsOf = (map: MapRows) => canonical(Object.fromEntries(ON_THE_MAP.map((name) => [name, map[name]!.length])));

export async function seasonEndDifferences(postgres: Postgres): Promise<string[]> {
  const manifestPath = join(out, "season-end-world.json");
  writeFileSync(manifestPath, JSON.stringify(chainDocument()));
  let ringReadMs = RING_READ_MS;
  const fake = startFakeMadara({
    blocks,
    chainId: CHAIN_ID,
    head: CHECKPOINT + 1,
    call: async (calldata) => {
      await Bun.sleep(ringReadMs);
      return homeRingAnswer(ringRules, calldata);
    },
  });
  const stopFake = own(() => fake.stop());
  const databaseUrl = await postgres.database("herald_season_end");
  await seedCheckpoint(
    databaseUrl,
    CHAIN_ID,
    CHAIN_WORLD,
    gzipSync(JSON.stringify(checkpoint())),
    CHECKPOINT,
    manifestPath,
  );
  const herald = startHerald("season-end", { rpcUrl: fake.url, manifestPath, databaseUrl });
  try {
    await herald.untilConfirmed(CHECKPOINT + 1);
    const rush = await rushDifferences(herald.base);
    const cold = await coldEntryDifferences(herald.base, () => (ringReadMs = SLOW_RING_READ_MS));
    ringReadMs = RING_READ_MS;
    const player = openMap(herald.base, PLAYER);
    await until(() => player.snapshotEnded() && hasItsHomeRing(player));
    const played = mapOf(player);
    const reselected = [];
    for (const reselection of RESELECTIONS)
      reselected.push(...(await reselectionDifferences(herald.base, reselection)));
    fake.setHead(WON + 1);
    await herald.untilConfirmed(WON + 1);
    await until(() => player.heard(WON + 1));
    const kept = mapOf(player);
    player.kill();
    const reopened = await firstOpened(herald.base, PLAYER);
    const rival = await firstOpened(herald.base, RIVAL);
    const differences = [
      ...rush,
      ...cold,
      ...reselected,
      ...(played.TileOpt!.length >= HOME_RING_TILES
        ? []
        : [`season end: the player's map holds ${countsOf(played)}, without its home ring`]),
      ...ON_THE_MAP.filter((name) => played[name]!.length === 0).map((name) => `season end: no ${name} to keep`),
      ...Object.entries({ "kept through the finish": kept, "opened again after it": reopened }).flatMap(
        ([when, map]) =>
          canonical(map) === canonical(played)
            ? []
            : [`season end: the player's last day, ${when}, went from ${countsOf(played)} to ${countsOf(map)}`],
      ),
      ...(countsOf(rival) === countsOf(played)
        ? []
        : [`season end: a map first opened after the finish holds ${countsOf(rival)}, not ${countsOf(played)}`]),
    ];
    console.log(`season end: the last day's map, kept and first opened after it: ${differences.length} differences`);
    return differences;
  } finally {
    await herald.stop("SIGKILL");
    stopFake();
  }
}
