import { hash } from "starknet";
import { describe, expect, it } from "vitest";

import { creditIdOf } from "./account";
import { isAccountOpeningMoment, OPENING_MOMENT_KEY_PATTERN } from "./client";
import { giftLine, sealGiftLine } from "./gift-lines";

describe("a gift's seen line", () => {
  it("hashes a sender's id to the credit id the relay writes on chain", () => {
    for (const senderId of ["stripe:pi_1", "friend:0xf00", "season-1-thanks:pack:0xa11ce"])
      expect(creditIdOf(senderId)).toBe(BigInt(hash.starknetKeccak(senderId)));
  });

  it("is a line the account's service keeps for the account, for the largest game id and credit id", () => {
    const widest = [giftLine(4_294_967_295, 2n ** 252n - 1n), sealGiftLine(4_294_967_295)];
    expect(widest.map((line) => [OPENING_MOMENT_KEY_PATTERN.test(line), isAccountOpeningMoment(line)])).toEqual([
      [true, true],
      [true, true],
    ]);
  });

  it("tells one game's credit from another's and from the Seal", () => {
    const id = creditIdOf("stripe:pi_1");
    expect(
      new Set([giftLine(1, id), giftLine(2, id), giftLine(1, creditIdOf("stripe:pi_2")), sealGiftLine(1)]).size,
    ).toBe(4);
  });
});
