import { expect, it } from "bun:test";
import type { RpcProvider } from "starknet";
import { openBlitzSeason } from "./blitz-season";

it("names the current season through the Blitz settlement slot's authority call, and the same order twice leaves the same season", async () => {
  const sent: unknown[] = [];
  const provider = {
    getTransactionStatus: async () => ({ finality_status: "ACCEPTED_ON_L2" }),
    getTransactionReceipt: async () => ({ block_number: 4, execution_status: "SUCCEEDED" }),
  } as unknown as RpcProvider;
  const owner = {
    execute: async (call: unknown) => {
      sent.push(call);
      return { transaction_hash: "0x5" };
    },
  } as never;
  expect(await openBlitzSeason(provider, owner, "0xabc", 3)).toBe("0x5");
  expect(await openBlitzSeason(provider, owner, "0xabc", 3)).toBe("0x5");
  const order = { contractAddress: "0xabc", entrypoint: "authority_call", calldata: ["2", "7", "1", "3"] };
  expect(sent).toEqual([order, order]);
});
