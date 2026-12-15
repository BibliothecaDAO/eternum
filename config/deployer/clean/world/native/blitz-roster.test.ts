import { expect, it } from "bun:test";
import type { RpcProvider } from "starknet";
import { openBlitzSeason, readRoster, recordBlitzRoster } from "./blitz-roster";

const PLAYERS = [0x11n, 0x22n];

function chain(...recorded: bigint[]) {
  const stored = [BigInt(recorded.length), ...recorded];
  const sent: unknown[] = [];
  const provider = {
    getStorageAt: async () => `0x${stored.shift()!.toString(16)}`,
    getTransactionStatus: async () => ({ finality_status: "ACCEPTED_ON_L2" }),
    getTransactionReceipt: async () => ({ block_number: 4, execution_status: "SUCCEEDED" }),
  } as unknown as RpcProvider;
  const owner = {
    execute: async (call: unknown) => {
      sent.push(call);
      return { transaction_hash: "0x5" };
    },
  } as never;
  return {
    sent,
    record: (players: bigint[]) => recordBlitzRoster(provider, owner, "0xabc", 9, players),
    openSeason: (seasonGameId: number) => openBlitzSeason(provider, owner, "0xabc", seasonGameId),
  };
}

it("records the roster through the Blitz settlement slot's authority call", async () => {
  const { sent, record } = chain();
  expect(await record(PLAYERS)).toBe("0x5");
  expect(sent).toEqual([
    { contractAddress: "0xabc", entrypoint: "authority_call", calldata: ["2", "7", "5", "0", "9", "2", "17", "34"] },
  ]);
});

it("names the current season through the same authority call, and the same order twice leaves the same season", async () => {
  const { sent, openSeason } = chain();
  expect(await openSeason(3)).toBe("0x5");
  expect(await openSeason(3)).toBe("0x5");
  const order = { contractAddress: "0xabc", entrypoint: "authority_call", calldata: ["2", "7", "2", "1", "3"] };
  expect(sent).toEqual([order, order]);
});

it("sends nothing for the list the game already holds, in whatever order the seating left it", async () => {
  const { sent, record } = chain(0x22n, 0x11n);
  expect(await record(PLAYERS)).toBeNull();
  expect(sent).toEqual([]);
});

it.each([
  ["one player fewer", [0x11n]],
  ["one player more", [0x11n, 0x22n, 0x33n]],
  ["another player", [0x11n, 0x33n]],
])("refuses a game whose recorded roster has %s", async (_case, roster) => {
  const { sent, record } = chain(...roster);
  await expect(record(PLAYERS)).rejects.toThrow("already holds another roster");
  expect(sent).toEqual([]);
});

it("reads a roster of distinct account addresses and refuses any other", () => {
  expect(readRoster(["0x11", "0x22"])).toEqual(PLAYERS);
  expect(() => readRoster([])).toThrow("at least one player");
  expect(() => readRoster(["0x11", "0x0011"])).toThrow("each player once");
  expect(() => readRoster(["name"])).toThrow("game account address");
});
