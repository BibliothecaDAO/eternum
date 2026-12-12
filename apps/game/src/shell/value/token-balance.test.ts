import { MAINNET_TOKENS, valuePlaneAddress } from "@realms-world/chain";
import { expect, it } from "vitest";

import { l2Provider, tokenBalanceOf } from "@/runtime/l2-rpc";

import { WALLET_TOKENS } from "./token-balance";

it("reads the environment's own LORDS beside every other token of mainnet", () => {
  expect(Object.fromEntries(WALLET_TOKENS.map(({ key, address }) => [key, address]))).toEqual({
    ...Object.fromEntries(Object.entries(MAINNET_TOKENS).map(([key, { address }]) => [key, address])),
    lords: valuePlaneAddress("lords", "staging"),
  });
});

it("reads a balance as the token's whole u256", async () => {
  const asked: unknown[] = [];
  const provider = {
    callContract: async (call: unknown) => {
      asked.push(call);
      return ["7", "1"];
    },
  } as unknown as ReturnType<typeof l2Provider>;
  await expect(tokenBalanceOf(provider, "0x57e1", "0x4a1")).resolves.toBe(7n + (1n << 128n));
  expect(asked).toEqual([{ contractAddress: "0x57e1", entrypoint: "balance_of", calldata: ["0x4a1"] }]);
});
