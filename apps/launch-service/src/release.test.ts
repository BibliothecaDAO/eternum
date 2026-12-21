import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { applyReleases, type PublishedReleases, type ReleaseChain, type ReleaseIdentity } from "./release";
import { D1LaunchStore } from "./store";
import { createLaunchTestDatabase, testChain } from "./test-database";
import grownFrom from "../../../contracts/l3/world-native/schema/grown-from.json";
import { releaseLine } from "../../../packages/core/src/test-support/releases";

const SCHEMA = "2fbdecd09f961d7b387524eef591d8a0185c2dea59c7c334560c9789a444149e";
const LOGIC = { season: "0x55e0", troops: "0x77a2", movement: "0x4de0" };

/** Release `releaseId` as the deployed commit's box build baked it. */
const candidate = (releaseId: number, changes: Partial<ReleaseIdentity> = {}): ReleaseIdentity => ({
  releaseId,
  schema: SCHEMA,
  logic: { ...LOGIC },
  migration: "0x0",
  ...changes,
});

type Registered = { logic: string[]; migration: string };
const FRONTIER = 1;
const BLITZ = 2;

function shard(
  latest: number,
  pins: Record<number, number>,
  {
    settled = [] as number[],
    registered = { logic: Object.values(LOGIC), migration: "0x0" } as Registered,
    blitz = [] as number[],
    blitzGames = [] as number[],
  } = {},
) {
  const applied: [number, number][] = [];
  const opened: number[] = [];
  const familyOf = (releaseId: number) => (blitz.includes(releaseId) ? BLITZ : FRONTIER);
  const latestOf = (family: number, below = latest + 1) =>
    Math.max(0, ...Array.from({ length: below - 1 }, (_, index) => index + 1).filter((id) => familyOf(id) === family));
  const previousOf = (releaseId: number) => latestOf(familyOf(releaseId), releaseId);
  const open = { [FRONTIER]: latestOf(FRONTIER, 42), [BLITZ]: 0 } as Record<number, number>;
  const chain: ReleaseChain = {
    openReleaseOf: async (family) => open[family]!,
    latestReleaseOf: async (family) => latestOf(family),
    releaseRegistered: async (releaseId) => releaseId >= 1 && releaseId <= latest,
    openRelease: async (releaseId) => {
      if (previousOf(releaseId) !== open[familyOf(releaseId)]) throw new Error("release must follow the open release");
      open[familyOf(releaseId)] = releaseId;
      opened.push(releaseId);
      return `0x${releaseId}`;
    },
    registeredRelease: async (releaseId) => ({
      ...(releaseId === latest ? registered : { logic: Object.values(LOGIC), migration: "0x0" }),
      family: familyOf(releaseId),
      previous: previousOf(releaseId),
    }),
    gameId: async (name) => (pins[Number(name.replace("game-", ""))] === undefined ? 0 : Number(name.slice(5))),
    gameRelease: async (gameId) => pins[gameId]!,
    game: async (gameId) => ({
      settled: settled.includes(gameId),
      family: BigInt(blitzGames.includes(gameId) ? BLITZ : FRONTIER),
    }),
    applyRelease: async (gameId, releaseId) => {
      if (previousOf(releaseId) !== pins[gameId]) throw new Error("release must follow game pin");
      pins[gameId] = releaseId;
      applied.push([gameId, releaseId]);
      return `0x${gameId}${releaseId}`;
    },
  };
  return { chain, applied, pins, opened };
}

const advanceGames = async (
  chain: ReleaseChain,
  herald: PublishedReleases,
  release: ReleaseIdentity,
  names: readonly string[],
) => (await applyReleases(chain, herald, [release], names))[0]!.games;

const published = (...releases: number[]) => ({ releases: releaseLine(SCHEMA, releases) });

test("a running Frontier game on release 41 takes release 42 once it is registered and published, and new games start on 42", async () => {
  const { chain, applied, opened } = shard(42, { 1: 41 });
  expect(await advanceGames(chain, published(41, 42), candidate(42), ["game-1"])).toEqual([
    { gameId: 1, from: 41, to: 42, transactions: ["0x142"] },
  ]);
  expect(applied).toEqual([[1, 42]]);
  expect(await chain.openReleaseOf(FRONTIER)).toBe(42);
  expect(opened).toEqual([42]);
});

test("opening for new games walks every staged release in order, and a rerun sends nothing", async () => {
  const { chain, opened } = shard(43, {});
  const open = () => applyReleases(chain, published(41, 42, 43), [candidate(43)], []);
  expect(await open()).toEqual([{ releaseId: 43, games: [], opened: ["0x42", "0x43"] }]);
  expect(opened).toEqual([42, 43]);
  expect(await open()).toEqual([{ releaseId: 43, games: [], opened: [] }]);
  expect(await chain.openReleaseOf(FRONTIER)).toBe(43);
});

test("a Blitz release between two Frontier releases is neither opened nor applied for Frontier", async () => {
  const { chain, applied, opened } = shard(43, { 1: 41 }, { blitz: [42] });
  expect(await advanceGames(chain, published(41, 43), candidate(43), ["game-1"])).toEqual([
    { gameId: 1, from: 41, to: 43, transactions: ["0x143"] },
  ]);
  expect(applied).toEqual([[1, 43]]);
  expect(opened).toEqual([43]);
  expect(await chain.openReleaseOf(BLITZ)).toBe(0);
});

test("a Frontier release leaves every Blitz game on its own release", async () => {
  const { chain, applied, pins } = shard(43, { 1: 41, 2: 42 }, { blitz: [42], blitzGames: [2] });
  expect(await advanceGames(chain, published(41, 43), candidate(43), ["game-1", "game-2"])).toEqual([
    { gameId: 1, from: 41, to: 43, transactions: ["0x143"] },
  ]);
  expect(pins).toEqual({ 1: 43, 2: 42 });
  expect(applied).toEqual([[1, 43]]);
});

test("a Blitz match keeps the release it began on, and the next one takes the new release", async () => {
  const { chain, applied, opened, pins } = shard(43, { 1: 42 }, { blitz: [42, 43], blitzGames: [1] });
  expect(await applyReleases(chain, published(41, 43), [candidate(43)], ["game-1"])).toEqual([
    { releaseId: 43, games: [], opened: ["0x42", "0x43"] },
  ]);
  expect(applied).toEqual([]);
  expect(opened).toEqual([42, 43]);
  expect(pins).toEqual({ 1: 42 });
});

test("a game of another family keeps its release", async () => {
  const { chain, applied, pins } = shard(42, { 1: 41, 2: 41 });
  chain.game = async (gameId) => ({ settled: false, family: gameId === 1 ? 2n : 1n });
  expect(await advanceGames(chain, published(41, 42), candidate(42), ["game-1", "game-2"])).toEqual([
    { gameId: 2, from: 41, to: 42, transactions: ["0x242"] },
  ]);
  expect(pins).toEqual({ 1: 41, 2: 42 });
  expect(applied).toEqual([[2, 42]]);
});

test("a rerun on games already at the release sends nothing", async () => {
  const { chain, applied } = shard(42, { 1: 42 });
  expect(await advanceGames(chain, published(41, 42), candidate(42), ["game-1"])).toEqual([
    { gameId: 1, from: 42, to: 42, transactions: [] },
  ]);
  expect(applied).toEqual([]);
});

test("a game two releases behind advances one release at a time, in order", async () => {
  const { chain, applied } = shard(43, { 1: 41 });
  await advanceGames(chain, published(41, 42, 43), candidate(43), ["game-1"]);
  expect(applied).toEqual([
    [1, 42],
    [1, 43],
  ]);
});

test("a settled game keeps its pin, and a name never created on the chain is skipped", async () => {
  const { chain, applied } = shard(42, { 1: 41, 4: 41 }, { settled: [4] });
  const advanced = await advanceGames(chain, published(41, 42), candidate(42), ["game-1", "game-4", "game-9"]);
  expect(advanced.map(({ gameId }) => gameId)).toEqual([1]);
  expect(applied).toEqual([[1, 42]]);
});

test.each([
  ["before the box half registers the release", shard(41, { 1: 41 }), candidate(42), "release_not_registered"],
  ["an older commit, over a newer registered release", shard(43, { 1: 43 }), candidate(42), "release_older_than_shard"],
  [
    "the same release number registered with other logic",
    shard(42, { 1: 41 }, { registered: { logic: [LOGIC.season, LOGIC.troops, "0x456"], migration: "0x0" } }),
    candidate(42),
    "release_contents_differ",
  ],
  [
    "the same release number registered with another migration",
    shard(42, { 1: 41 }, { registered: { logic: Object.values(LOGIC), migration: "0x99" } }),
    candidate(42),
    "release_contents_differ",
  ],
  [
    "a registered release missing one of the commit's logic classes",
    shard(42, { 1: 41 }, { registered: { logic: [LOGIC.season, LOGIC.troops], migration: "0x0" } }),
    candidate(42),
    "release_contents_differ",
  ],
  [
    "a registered release with the commit's classes in other slots",
    shard(42, { 1: 41 }, { registered: { logic: [LOGIC.troops, LOGIC.season, LOGIC.movement], migration: "0x0" } }),
    candidate(42),
    "release_contents_differ",
  ],
])("%s: refused, nothing sent", async (_case, { chain, applied }, release, refusal) => {
  await expect(advanceGames(chain, published(41, 42, 43), release, ["game-1"])).rejects.toThrow(refusal);
  expect(applied).toEqual([]);
});

test.each([
  ["Herald still serves only release 41", { releases: releaseLine(SCHEMA, [41]) }],
  [
    "Herald maps the pin's release to another schema",
    {
      releases: {
        "41": { schema: "0".repeat(64), family: 1, previous: 40 },
        "42": { schema: SCHEMA, family: 1, previous: 41 },
      },
    },
  ],
  ["Herald maps every release, uniformly, to another schema", { releases: releaseLine("f".repeat(64), [41, 42]) }],
])("%s: refused, nothing sent", async (_case, herald) => {
  const { chain, applied } = shard(42, { 1: 41 });
  await expect(advanceGames(chain, herald, candidate(42), ["game-1"])).rejects.toThrow("release_unpublished");
  expect(applied).toEqual([]);
});

test("a game advances off a release of an older schema the commit's grew from", async () => {
  const { chain, applied } = shard(42, { 1: 41 });
  const herald = {
    releases: { ...releaseLine(grownFrom[0]!, [41]), "42": { schema: SCHEMA, family: 1, previous: 41 } },
  };
  await advanceGames(chain, herald, candidate(42), ["game-1"]);
  expect(applied).toEqual([[1, 42]]);
});

test("a game pinned past the release is refused, and no other game moves", async () => {
  const { chain, applied } = shard(42, { 1: 41, 2: 43 });
  await expect(advanceGames(chain, published(41, 42, 43), candidate(42), ["game-1", "game-2"])).rejects.toThrow(
    "release_downgrade",
  );
  expect(applied).toEqual([]);
});

test.each([
  ["a new game clock", shard(52, { 1: 50 }, { blitz: [45, 47, 49, 51] }), candidate(52)],
  ["new race terms", shard(30, { 1: 29 }), candidate(30)],
])(
  "a running Frontier game is never moved onto %s: refused, nothing sent",
  async (_case, { chain, applied, opened }, release) => {
    await expect(advanceGames(chain, published(29, 30, 50, 52), release, ["game-1"])).rejects.toThrow(
      "release_unfollowable",
    );
    expect([applied, opened]).toEqual([[], []]);
  },
);

test("a release with a new game clock opens for new games once no running Frontier game would cross it", async () => {
  const { chain, applied } = shard(52, { 1: 50 }, { blitz: [45, 47, 49, 51], settled: [1] });
  expect(await advanceGames(chain, published(50, 52), candidate(52), ["game-1"])).toEqual([]);
  expect(applied).toEqual([]);
  expect(await chain.openReleaseOf(FRONTIER)).toBe(52);
});

test.each([
  ["is not registered", shard(42, { 1: 41 }), candidate(43), "release_not_registered"],
  [
    "is registered with other classes",
    shard(43, { 1: 41 }, { blitz: [43] }),
    candidate(43, { migration: "0x99" }),
    "release_contents_differ",
  ],
  ["is older than one of its games", shard(43, { 1: 41, 2: 49 }, { blitz: [42] }), candidate(43), "release_downgrade"],
])("a second family's release that %s stops the first family's too", async (_case, held, second, refusal) => {
  await expect(
    applyReleases(held.chain, published(41, 42, 43), [candidate(42), second], ["game-1", "game-2"]),
  ).rejects.toThrow(refusal);
  expect([held.applied, held.opened]).toEqual([[], []]);
});

/** The launch store as the registrar reads it, after a restart, beside a chain holding what the launches created. */
describe("interrupted Frontier launches", () => {
  let database: Awaited<ReturnType<typeof createLaunchTestDatabase>>;
  beforeEach(async () => {
    database = await createLaunchTestDatabase();
  });
  afterEach(async () => {
    await database.close();
  });

  const created = (gameName: string, gameId: number) => ({
    environment: "madara.frontier" as const,
    gameType: "frontier" as const,
    gameName,
    gameId,
    startTime: 100,
    startTimeIso: "1970-01-01T00:01:40.000Z",
    rpcUrl: "https://rpc.test",
    configMode: "batched" as const,
    configSteps: [],
    dryRun: false,
  });

  function chainOf(games: Record<string, number>) {
    const pins = new Map(Object.values(games).map((gameId) => [gameId, 41]));
    const applied: [number, number][] = [];
    const chain: ReleaseChain = {
      openReleaseOf: async () => 41,
      latestReleaseOf: async () => 42,
      releaseRegistered: async (releaseId) => releaseId <= 42,
      openRelease: async () => "0x2",
      registeredRelease: async (releaseId) => ({
        logic: Object.values(LOGIC),
        migration: "0x0",
        family: 1,
        previous: releaseId - 1,
      }),
      gameId: async (name) => games[name] ?? 0,
      gameRelease: async (gameId) => pins.get(gameId)!,
      game: async () => ({ settled: false, family: 1n }),
      applyRelease: async (gameId, releaseId) => {
        pins.set(gameId, releaseId);
        applied.push([gameId, releaseId]);
        return "0x1";
      },
    };
    return { chain, applied };
  }

  test.each([
    ["before its summary was written", false],
    ["after its summary was written, before the run completed", true],
  ])("a Frontier game created by a launch interrupted %s is advanced", async (_case, summaryWritten) => {
    const store = new D1LaunchStore(database.db, testChain());
    const run = await store.enqueue({ environment: "madara.frontier", gameName: "frontier-interrupted" });
    await store.startNext(Date.now());
    if (summaryWritten) await store.saveGame(created(run.name, 7));
    const restarted = new D1LaunchStore(database.db, testChain());
    expect((await restarted.find("madara.frontier", run.name))?.status).toBe("running");
    const { chain, applied } = chainOf({ [run.name]: 7 });
    const advanced = await advanceGames(chain, published(41, 42), candidate(42), await restarted.gameNames());
    expect(advanced).toEqual([{ gameId: 7, from: 41, to: 42, transactions: ["0x1"] }]);
    expect(applied).toEqual([[7, 42]]);
  });

  test("a queued launch that created nothing, and a game of another family, stay out", async () => {
    const store = new D1LaunchStore(database.db, testChain());
    const blitz = await store.enqueue({ environment: "madara.blitz", gameName: "bltz-3" });
    const queued = await store.enqueue({ environment: "madara.frontier", gameName: "frontier-next" });
    const names = await store.gameNames();
    expect(names.sort()).toEqual([blitz.name, queued.name].sort());
    const { chain, applied } = chainOf({ [blitz.name]: 3 });
    chain.game = async () => ({ settled: false, family: 2n });
    expect(await advanceGames(chain, published(41, 42), candidate(42), names)).toEqual([]);
    expect(applied).toEqual([]);
  });
});
