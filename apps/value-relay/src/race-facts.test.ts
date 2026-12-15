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

it("reads the Glory each home still holds, won less spent, once the race has a result", async () => {
  const holdings = await read();
  expect(holdings!.members).toEqual([
    { home: 5n, held: 100n * GLORY },
    { home: 9n, held: 100n * GLORY },
    { home: 11n, held: GLORY - 1n },
    { home: 12n, held: 0n },
  ]);
  expect(network.mock.calls.map(([url]) => String(url))).toEqual([
    "http://127.0.0.1:8081/games/7/snapshot?models=RaceResult",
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
  expect((await read())!.members).toHaveLength(4);
});
it("reads nothing from an unavailable Herald", async () => {
  network.mockResolvedValue(new Response(null, { status: 503 }));
  await expect(read()).rejects.toThrow("confirmed_herald_read_unavailable");
});
