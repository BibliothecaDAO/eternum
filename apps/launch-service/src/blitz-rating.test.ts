import { expect, it } from "vitest";
import { readBlitzRating } from "./blitz-rating";

const answering = (fields: string[]) => {
  const calls: unknown[] = [];
  return {
    calls,
    provider: {
      callContract: async (call: unknown) => {
        calls.push(call);
        return fields;
      },
    },
  };
};

it("reads a player's Blitz rating through the Blitz prizes slot's family view", async () => {
  const { provider, calls } = answering(["0x1", "0x5dc"]);
  expect(await readBlitzRating(provider, "0x77", "0xabc")).toBe(1_500);
  expect(calls).toEqual([{ contractAddress: "0x77", entrypoint: "family_view", calldata: ["2", "10", "1", "0xabc"] }]);
});

it("refuses an answer that is not one rating", async () => {
  const { provider } = answering(["0x0"]);
  await expect(readBlitzRating(provider, "0x77", "0xabc")).rejects.toThrow("did not answer one rating");
});
