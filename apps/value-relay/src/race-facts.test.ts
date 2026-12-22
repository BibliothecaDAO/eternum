import { beforeEach, expect, it, vi } from "vitest";
import { owedRace, readRaceHoldings } from "./race-facts";

const header = vi.hoisted(() => vi.fn());
vi.mock("./shard-rpc", async (original) => ({
  ...(await original<typeof import("./shard-rpc")>()),
  ShardReader: class {
    header = header;
  },
}));

const connection = { chainId: "0x2", rpcUrl: "http://127.0.0.1:8080", gamesAddress: "0x20", firstRelease: 1 };
const LORDS = 10n ** 18n;
const GLORY = 10n ** 9n;
const rows = (model: string, values: Record<string, unknown>[]) => ({
  model,
  rows: values.map((value) => ({ key: "", value: { game_id: 7, ...value } })),
});
const finished = (overrides: Record<string, Record<string, unknown>[]> = {}) => {
  const models: Record<string, Record<string, unknown>[]> = {
    RaceResult: [{ winner: 2, ended_at: "900", scheduled_end_at: "5000" }],
    GameRelease: [{ release_id: 52, created_release_id: 51 }],
    HomeAspect: [
      { home: "5", aspect: 1 },
      { home: "9", aspect: 2 },
      { home: "11", aspect: 2 },
      { home: "12", aspect: 3 },
    ],
    RaceMember: [
      { entity_id: "5", glory: String(100n * GLORY), contribution: "0" },
      { entity_id: "9", glory: String(300n * GLORY), contribution: "0" },
      { entity_id: "11", glory: String(GLORY - 1n), contribution: "0" },
    ],
    GlorySpent: [{ entity_id: "9", spent: String(200n * GLORY) }],
    Structure: [
      { entity_id: "5", owner: "0x0456" },
      { entity_id: "9", owner: "0x789" },
      { entity_id: "11", owner: "0xabc" },
      { entity_id: "12", owner: "0xdef" },
      { entity_id: "40", owner: "0x0" },
    ],
    ...overrides,
  };
  return {
    confirmed_block: 10,
    game_id: "7",
    models: Object.entries(models).map(([name, values]) => rows(name, values)),
  };
};
const network = vi.fn<typeof fetch>();
const serving = (world = finished(), blocks: Record<string, number> = {}) =>
  network.mockImplementation(async (url) => {
    const asked = new URL(String(url)).searchParams.get("models")!;
    const models = world.models.filter(({ model }) => asked.split(",").includes(model));
    return Response.json({ ...world, confirmed_block: blocks[asked] ?? world.confirmed_block, models });
  });
const MEMBERS = "HomeAspect,RaceMember,GlorySpent,Structure";
const read = () => readRaceHoldings(connection, "http://127.0.0.1:8081", 7, network);
beforeEach(() => {
  vi.resetAllMocks();
  header.mockResolvedValue({ block_number: 10, timestamp: 900 });
  serving();
});

it("shares a Season 1 race's whole funding by the Glory each home still holds, won less spent, from 1 Glory", async () => {
  const holdings = await read();
  expect(holdings!.pools).toEqual([
    {
      lords: "funded",
      holdings: [
        { home: 5n, held: 100n * GLORY },
        { home: 9n, held: 100n * GLORY },
      ],
    },
  ]);
  expect(network.mock.calls.map(([url]) => String(url))).toEqual([
    "http://127.0.0.1:8081/games/7/snapshot?models=RaceResult%2CGameRelease",
    "http://127.0.0.1:8081/games/7/snapshot?models=HomeAspect%2CRaceMember%2CGlorySpent%2CStructure&aspect_members=true",
  ]);
});
it("owes each home its share of the funded pool by held Glory, to the account that owns it", async () => {
  expect(owedRace((await read())!, 1_000n * LORDS)).toEqual({
    total: 1_000n * LORDS,
    rewards: [
      { home: 5n, amount: 500n * LORDS, owner: "0x456" },
      { home: 9n, amount: 500n * LORDS, owner: "0x789" },
    ],
  });
});
it("owes nothing to read while the race has no result", async () => {
  serving(finished({ RaceResult: [] }));
  expect(await read()).toBeNull();
  expect(network).toHaveBeenCalledTimes(1);
});
it("refuses a rewarded home without an owner", async () => {
  serving(finished({ Structure: [{ entity_id: "5", owner: "0x456" }] }));
  await expect(read().then((holdings) => owedRace(holdings!, 1_000n * LORDS))).rejects.toThrow("race_home_unowned");
});
it("refuses an unsafe Glory value", async () => {
  serving(finished({ RaceMember: [{ entity_id: "5", glory: 1e30, contribution: "0" }] }));
  await expect(read()).rejects.toThrow("unsafe_snapshot_integer");
});
it("owes nothing from members read at a block older than the one the result was read at", async () => {
  serving(finished(), { [MEMBERS]: 9 });
  expect(await read()).toBeNull();
  serving(finished(), { [MEMBERS]: 11 });
  expect((await read())!.pools).toHaveLength(1);
});
it("reads nothing from an unavailable Herald", async () => {
  network.mockResolvedValue(new Response(null, { status: 503 }));
  await expect(read()).rejects.toThrow("confirmed_herald_read_unavailable");
});

const PROGRESS = 10n ** 9n;
const threePools = (winner: number | null, overrides: Record<string, Record<string, unknown>[]> = {}) =>
  finished({
    RaceResult: [{ winner, ended_at: "900", scheduled_end_at: "5000" }],
    GameRelease: [{ release_id: 52, created_release_id: 52 }],
    HomeAspect: [
      { home: "5", aspect: 1 },
      { home: "9", aspect: 2 },
      { home: "11", aspect: 2 },
      { home: "12", aspect: 3 },
    ],
    RaceMember: [
      { entity_id: "5", glory: String(300n * GLORY), contribution: String(50n * PROGRESS) },
      { entity_id: "9", glory: String(100n * GLORY), contribution: String(30n * PROGRESS) },
      { entity_id: "11", glory: "0", contribution: String(20n * PROGRESS) },
      { entity_id: "12", glory: String(10_000n * GLORY), contribution: "0" },
    ],
    Achievement: [
      { entity_id: "5", achievement: 11, count: "1" },
      { entity_id: "9", achievement: 11, count: "3" },
      { entity_id: "12", achievement: 10, count: "9000" },
    ],
    ...overrides,
  });
const owedBy = async (world: ReturnType<typeof finished>, funded = 0n) => {
  serving(world);
  const { total, rewards } = owedRace((await read())!, funded);
  return { total, amounts: Object.fromEntries(rewards.map(({ home, amount }) => [String(home), amount])) };
};

it("adds a home's Glory pool, Progress pool and winners' bonus into one exact amount", async () => {
  expect(await owedBy(threePools(2))).toEqual({
    total: 250_000n * LORDS,
    amounts: {
      5: 125_000n * LORDS,
      9: (25_000n + 30_000n + 30_000n) * LORDS,
      11: (20_000n + 20_000n) * LORDS,
    },
  });
  expect(network.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("models"))).toEqual([
    "RaceResult,GameRelease",
    "HomeAspect,RaceMember,Achievement,Structure",
  ]);
});
it("pays the Glory and Progress pools in full and no bonus when the Mist wins", async () => {
  expect(await owedBy(threePools(null))).toEqual({
    total: 200_000n * LORDS,
    amounts: { 5: 125_000n * LORDS, 9: 55_000n * LORDS, 11: 20_000n * LORDS },
  });
});
it("shares the Glory pool among the homes that beat a Veil boss, whatever Glory the others hold", async () => {
  const boss = { entity_id: "12", achievement: 11, count: "1" };
  const homes = threePools(null)
    .models.find(({ model }) => model === "Achievement")!
    .rows.map(({ value }) => value);
  expect((await owedBy(threePools(null))).amounts["12"]).toBeUndefined();
  const withBoss = await owedBy(threePools(null, { Achievement: [...homes, boss] }));
  expect(withBoss.amounts["12"]).toBe((100_000n * LORDS * 10_000n) / 10_400n);
});
it("owes the same three pools whatever amount was funded", async () => {
  expect(await owedBy(threePools(2), LORDS)).toEqual(await owedBy(threePools(2), 9_000_000n * LORDS));
});
it("leaves a pool nobody qualifies for unpaid, and the other pools as they are", async () => {
  expect(await owedBy(threePools(null, { Achievement: [] }))).toEqual({
    total: 100_000n * LORDS,
    amounts: { 5: 50_000n * LORDS, 9: 30_000n * LORDS, 11: 20_000n * LORDS },
  });
  const noProgress = [{ entity_id: "5", glory: String(300n * GLORY), contribution: "0" }];
  expect(await owedBy(threePools(null, { RaceMember: noProgress }))).toEqual({
    total: 100_000n * LORDS,
    amounts: { 5: 100_000n * LORDS },
  });
});
