import { aspects, seasonGameName } from "@bibliothecadao/types";
import { CairoOption, CairoOptionVariant, shortString } from "starknet";
import { beforeEach, expect, it, vi } from "vitest";
import { createHeraldRequestHandler } from "./http";
import { LiveWorld } from "./live-world";
import type { MadaraRpc } from "./madara-rpc";
import { NativeDecoder } from "./native/decoder";
import {
  gameRegistryEvent,
  manifest,
  receipt,
  rowEvent,
  schema,
  shardManifest,
  structureValue,
} from "./native/fixtures";
import { NativeIngestion } from "./native/ingestion";
import { RELEASE_DEFINITIONS, releaseDefinition } from "./native/release-definition";
import { NATIVE_RELEASES } from "../../../deploy/release/native-release";
import type { DecodedRecord } from "./types";
import { WorldFold } from "./world-fold";
import { releaseLine } from "../../../packages/core/src/test-support/releases";
import { memoryFinalFacts } from "../../value-relay/src/final-facts";
import { settleEndedFrontierGames } from "../../value-relay/src/frontier-end";
import { settleFinishedRaces } from "../../value-relay/src/race-rewards";
import { runShardJobs } from "../../value-relay/src/shard-jobs";

const shardNode = vi.hoisted(() => ({ time: 0, settleGame: vi.fn() }));
vi.mock("../../../packages/value-ledger/src/rpc", async (original) => ({
  ...(await original<typeof import("../../../packages/value-ledger/src/rpc")>()),
  rpcAt: () => ({
    getChainId: async () => "0x1",
    getBlock: async (id: number | "latest") => ({
      block_number: id === "latest" ? 10 : id,
      block_hash: "0xa",
      parent_hash: "0x9",
      timestamp: shardNode.time,
      status: "ACCEPTED_ON_L2",
    }),
  }),
}));
vi.mock("@realms-world/value-ledger/shard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@realms-world/value-ledger/shard")>()),
  ShardOperator: class {
    settleGame = shardNode.settleGame;
  },
}));

const heraldUrl = "https://herald.test";
const target = {
  chainId: "0x1",
  rpcUrl: "https://shard.test",
  gamesAddress: "0x10",
  firstRelease: 1,
  accountAddress: "0x20",
  privateKey: "0x1",
};
const season = { start: 1_800_000_000, end: 1_800_000_000 + 4 * 14_400 };
const ledgerSettlesRace = vi.fn();

const release = NATIVE_RELEASES.frontier.release;
const definition = releaseDefinition(RELEASE_DEFINITIONS, release);

function seasonOneLaunch(settled = false) {
  return [
    gameRegistryEvent({
      name: shortString.encodeShortString(seasonGameName(season.start)),
      start_settling_at: String(season.start),
      start_main_at: String(season.start),
      scheduled_end_at: String(season.end),
      end_at: String(season.end),
      settled,
    }),
    rowEvent("GameOverrides", ["1"], {
      registration_start: season.start,
      biome_climate: (definition.rules as DecodedRecord).biome_climate_config,
      map: new CairoOption(CairoOptionVariant.None),
      map_center_offset: 0,
    }),
    rowEvent("GameRelease", ["1"], { release_id: release, created_release_id: release }),
  ];
}

const racer = { home: 7, owner: 0x77n, glory: 500n * 10n ** 9n };

function finishedRace() {
  return [
    ...aspects.map(({ id }) => rowEvent("AspectHyperstructure", ["1", String(id)], { height: id === 1 ? 10_000 : 0 })),
    rowEvent("RaceResult", ["1"], {
      winner: new CairoOption(CairoOptionVariant.Some, 1),
      ended_at: BigInt(season.end),
      scheduled_end_at: BigInt(season.end),
    }),
    rowEvent("HomeAspect", ["1", String(racer.home)], { aspect: 1 }),
    rowEvent("RaceMember", ["1", String(racer.home)], { glory: racer.glory, contribution: 0n }),
    rowEvent("Structure", ["1", String(racer.home)], { ...structureValue, owner: racer.owner }),
  ];
}

const today = { structures: 42_355, aspectHomes: 1_036, racers: 101 };

function finishedRaceAt(scale: number) {
  const homes = Array.from({ length: scale * today.aspectHomes - 1 }, (_, index) => racer.home + 1 + index);
  const plain = rowEvent("Structure", ["1", "0"], { ...structureValue, owner: 0x99n });
  const plainStructures = Array.from({ length: scale * today.structures - homes.length - 1 }, (_, index) => ({
    ...plain,
    data: [plain.data[0]!, "1", String(1_000_000 + index), ...plain.data.slice(3)],
  }));
  return [
    ...finishedRace(),
    ...homes.flatMap((home, index) => [
      rowEvent("HomeAspect", ["1", String(home)], { aspect: aspects[index % aspects.length]!.id }),
      rowEvent("Structure", ["1", String(home)], { ...structureValue, owner: BigInt(home) }),
      ...(index < scale * today.racers
        ? [rowEvent("RaceMember", ["1", String(home)], { glory: racer.glory, contribution: 0n })]
        : []),
    ]),
    ...plainStructures,
  ];
}

async function heraldServingSeasonOne(timestamp: number, settled = false, race = finishedRace()) {
  const decoder = new NativeDecoder({
    ...manifest,
    native: { ...manifest.native, releaseId: release, releases: releaseLine(schema.identity, [release]) },
  });
  const fold = new WorldFold(decoder.registry);
  const native = new NativeIngestion(decoder);
  native.applyReceipt(fold, receipt([...seasonOneLaunch(settled), ...(settled ? race : [])]), 9, 0);
  fold.evictFinalizedGames(fold.finalizedGameIds());
  const head = { block_number: 10, timestamp, transactions: [] };
  const live = new LiveWorld({
    native,
    registry: decoder.registry,
    chain: "madara",
    checkpointEveryBlocks: 100,
    checkpointStore: { save: async () => undefined },
    confirmedBlock: 9,
    confirmedFold: fold,
    rpc: {
      getBlockHeader: async () => head,
      getPreconfirmedHeader: async () => ({ ...head, block_number: 11 }),
      readBlock: async () => head,
    } as unknown as MadaraRpc,
  });
  await live.acceptSubscribedHead(head);
  const handler = createHeraldRequestHandler({
    chain: target.chainId,
    manifest: shardManifest,
    schemas: {},
    worldAddress: target.gamesAddress,
    confirmedBlock: () => live.confirmedBlock,
    chainTimestamp: () => live.chainTimestamp,
    decodedModelCount: 0,
    fold: {
      modelRows: (model) => live.modelRows(model),
      structurePosition: (game, entity) => live.structurePosition(game, entity),
      keyedRow: (model, keys) => live.keyedRow(model, keys),
      gameRowCount: (model, game, aspectMembers) => live.gameRowCount(model, game, aspectMembers),
      directoryRevision: () => live.directoryRevision(),
      snapshot: (gameId, _confirmedBlock, models, actor, narrowing) => live.snapshot(gameId, models, actor, narrowing),
    },
    undecodableEventCount: () => 0,
    nodeHealth: () => null,
  });
  return ((url: string | URL | Request) => handler(new Request(String(url)))) as typeof fetch;
}

async function servedRows(herald: typeof fetch, model: string) {
  const response = await herald(`${heraldUrl}/games/1/snapshot?models=${model}`);
  const snapshot = (await response.json()) as { models: { model: string; rows: unknown[] }[] };
  return snapshot.models.find((served) => served.model === model)!.rows;
}

const runTickJobs = () =>
  runShardJobs(
    {
      "settle ended games": () => settleEndedFrontierGames(target, heraldUrl),
      "pay race rewards": () => settleFinishedRaces(target, heraldUrl, memoryFinalFacts(), ledgerSettlesRace),
    },
    [],
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  ["live", season.start + 3_600, []],
  ["ended", season.end, [[1]]],
])(
  "runs both shard jobs without a failure on a %s Season 1 game whose rules Herald derived from the release",
  async (_, timestamp, settledGames) => {
    shardNode.time = timestamp;
    const herald = await heraldServingSeasonOne(timestamp);
    vi.stubGlobal("fetch", herald);
    expect(await servedRows(herald, "RaceRules")).toHaveLength(1);
    expect(await servedRows(herald, "ChestRules")).toEqual([]);

    expect(await runTickJobs()).toEqual([]);
    expect(shardNode.settleGame.mock.calls).toEqual(settledGames);
    expect(ledgerSettlesRace).not.toHaveBeenCalled();
  },
);

it("pays the race of a settled Season game from the rows Herald keeps once it evicts the game", async () => {
  shardNode.time = season.end;
  const herald = await heraldServingSeasonOne(season.end, true);
  vi.stubGlobal("fetch", herald);
  expect(await servedRows(herald, "HomeAspect")).toHaveLength(1);
  expect(await servedRows(herald, "RaceMember")).toHaveLength(1);
  await expect(herald(`${heraldUrl}/games/1/snapshot?models=ExplorerTroops`)).resolves.toHaveProperty("status", 409);

  expect(await runTickJobs()).toEqual([]);
  expect(ledgerSettlesRace).toHaveBeenCalledOnce();
  expect(ledgerSettlesRace).toHaveBeenCalledWith({
    chainId: target.chainId,
    gameId: 1,
    race: {
      total: expect.any(BigInt),
      rewards: [expect.objectContaining({ home: BigInt(racer.home), aspect: 1, owner: "0x77" })],
    },
  });
});

it("pays a race on a world three times today's size, reading only the homes that belong to an Aspect", async () => {
  shardNode.time = season.end;
  const herald = await heraldServingSeasonOne(season.end, true, finishedRaceAt(3));
  vi.stubGlobal("fetch", herald);
  await expect(herald(`${heraldUrl}/games/1/snapshot?models=Structure`)).resolves.toHaveProperty("status", 413);
  const raceRead = await herald(`${heraldUrl}/games/1/snapshot?models=Structure,RaceMember&aspect_members`);
  const served = (await raceRead.json()) as { models: { model: string; rows: unknown[] }[] };
  expect(Object.fromEntries(served.models.map(({ model, rows }) => [model, rows.length]))).toEqual({
    RaceMember: 3 * today.racers + 1,
    Structure: 3 * today.aspectHomes,
  });

  expect(await runTickJobs()).toEqual([]);
  expect(ledgerSettlesRace).toHaveBeenCalledOnce();
  const { rewards } = ledgerSettlesRace.mock.calls[0]![0].race as { rewards: { home: bigint; owner: string }[] };
  expect(rewards.length).toBeGreaterThan(today.racers / aspects.length);
  expect(rewards).toContainEqual(expect.objectContaining({ home: BigInt(racer.home), owner: "0x77" }));
  for (const { home, owner } of rewards.filter(({ home }) => home !== BigInt(racer.home)))
    expect(owner).toBe(`0x${home.toString(16)}`);
}, 60_000);
