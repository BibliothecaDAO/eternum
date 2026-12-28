import { hash, RpcProvider } from "starknet";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FRONTIER_SEASON } from "../../../config/source/frontier/season";
import { GAME_FAMILIES } from "../../../config/source/common/native-preset-modes";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { NATIVE_RELEASES } from "../../../deploy/release/native-release";
import { releaseLine } from "../../../packages/core/src/test-support/releases";
import { seasonOverOn } from "./season-game";
import { seasonWaitOn } from "./season-release";
import { TEST_CHAIN } from "./test-database";
import { day, frontierSeasonEnd } from "./test-dates";

vi.mock("../../../packages/value-ledger/src/rpc", async (original) => ({
  ...(await original<typeof import("../../../packages/value-ledger/src/rpc")>()),
  rpcAt: (nodeUrl: string) =>
    new RpcProvider({ nodeUrl, baseFetch: (...request: Parameters<typeof fetch>) => fetch(...request) }),
}));

const SHARD = { url: "https://shard.test", chainId: TEST_CHAIN };
const directory = { shard: async () => SHARD };
const NAME = "frontier-1796212800";
const ENDED_AT = 1_797_194_520;
const OURS = NATIVE_RELEASES.frontier.release;
const OPEN = hash.getSelectorFromName("open_release_of");
const LATEST = hash.getSelectorFromName("latest_release_of");

let held: Record<string, number>;
let games: unknown[];
let calls: { entry_point_selector: string; calldata: string[] }[];

beforeEach(() => {
  held = { [OPEN]: OURS, [LATEST]: OURS };
  games = [{ name: NAME, status: "Settled", clock: { end_at: ENDED_AT, scheduled_end_at: 1_799_092_800 } }];
  calls = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === `${SHARD.url}/manifest`)
      return Response.json({
        version: 1,
        chainId: TEST_CHAIN,
        rpcUrl: `${SHARD.url}/rpc`,
        accountClassHash: "0x2",
        guardianPublicKey: "0x9",
        contracts: { games: "0x77" },
        releases: releaseLine(bindings.schemaIdentity, [OURS]),
      });
    if (url === `${SHARD.url}/games`) return Response.json({ chain: TEST_CHAIN, confirmed_block: 1, games });
    const { id, method, params } = JSON.parse(String(init?.body));
    if (method === "starknet_specVersion") return Response.json({ jsonrpc: "2.0", id, result: "0.10.0" });
    if (method !== "starknet_call") throw new Error(`unexpected ${method}`);
    calls.push(params.request);
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: [`0x${held[params.request.entry_point_selector]!.toString(16)}`],
    });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const season = (number: number) => ({
  phase: "frontier" as const,
  season: number,
  startsAt: day(0).toISOString(),
  endsAt: frontierSeasonEnd(day(0)),
});

test("a season opens when the shard's open and latest releases are this code's", async () => {
  expect(await seasonWaitOn(directory)(season(FRONTIER_SEASON))).toBeNull();
  expect(calls.map(({ entry_point_selector }) => entry_point_selector).sort()).toEqual([OPEN, LATEST].sort());
  expect(calls.map(({ calldata }) => calldata.map(BigInt))).toEqual([
    [BigInt(GAME_FAMILIES.frontier)],
    [BigInt(GAME_FAMILIES.frontier)],
  ]);
});

test("the next season waits while this code still plays the season before", async () => {
  expect(await seasonWaitOn(directory)(season(FRONTIER_SEASON + 1))).toBe("season_rules_not_deployed");
});

test.each([
  ["registered the next release and nothing was published since", { open: OURS, latest: OURS + 2 }],
  ["opened the next release and this code was not published", { open: OURS + 2, latest: OURS + 2 }],
  ["still opens games on the release before this code's", { open: OURS - 2, latest: OURS }],
  ["opens games on no release", { open: 0, latest: 0 }],
])("a season waits while the shard %s", async (_case, { open, latest }) => {
  held = { [OPEN]: open, [LATEST]: latest };
  expect(await seasonWaitOn(directory)(season(FRONTIER_SEASON))).toBe("season_release_not_open");
});

test("a season is over from its game's real end, not its planned one", async () => {
  const isOver = seasonOverOn(directory);
  expect(await isOver({ chainId: TEST_CHAIN, name: NAME }, ENDED_AT * 1_000 - 1)).toBe(false);
  expect(await isOver({ chainId: TEST_CHAIN, name: NAME }, ENDED_AT * 1_000)).toBe(true);
});

test("a season whose game the shard does not list yet still runs; one on a retired chain is over", async () => {
  games = [];
  expect(await seasonOverOn(directory)({ chainId: TEST_CHAIN, name: NAME }, Date.now())).toBe(false);
  expect(await seasonOverOn(directory)({ chainId: "0xdead", name: NAME }, Date.now())).toBe(true);
});
